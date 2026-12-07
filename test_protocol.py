"""Run python test_protocol.py. All checks are offline; no Bluetooth access."""
import asyncio
import base64
import io
from pathlib import Path
import struct
import sys
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parent / ".runtime"))

from PIL import Image, ImageDraw
from protocol import CRC_SEED, FrameReader, command, frame, unframe, sync_time, print_packets, prepare_image, status_update
from server import Printer, guard
from aiohttp import web
from aiohttp.test_utils import make_mocked_request


def check_protocol():
    assert zlib.crc32(b"", CRC_SEED) == CRC_SEED
    payload = bytes.fromhex("11011e010001")
    packet = frame(payload)
    # AES ciphertext cross-checked with Windows .NET AES, independent of our encoder.
    assert packet.hex() == "a3201000daa6330c11e09af3f87878cde69f888976e2ffb6"
    assert unframe(packet)[:6] == payload
    assert unframe(sync_time(0))[:9].hex() == "110119040080700000"
    bad = packet[:-1] + bytes([packet[-1] ^ 1])
    try:
        unframe(bad)
        assert False, "corrupt CRC accepted"
    except ValueError:
        pass
    reader = FrameReader()
    assert reader.feed(packet[:7]) == []
    assert reader.feed(packet[7:] + bad + packet) == [unframe(packet), unframe(packet)]
    plain = bytearray(28)
    plain[:5] = bytes.fromhex("10011f1700")
    struct.pack_into("<I", plain, 8, 12345)
    plain[15] = 0x82
    struct.pack_into(">H", plain, 21, 850)
    raw = b"\xa3\x00" + struct.pack("<H", len(plain)) + plain + struct.pack("<I", zlib.crc32(plain, CRC_SEED))
    assert unframe(raw) == plain
    update = status_update(plain)
    assert update["buffer_free"] == 12345 and update["battery"] == 85
    assert update["flags"]["lack_paper"] and update["flags"]["printing"]
    # Public notification fixture uses total-length semantics, unlike command bodies.
    short = status_update(bytes.fromhex("10011f1700000000003930000000008200000000000352"))
    assert short["battery"] == 85 and short["flags"]["printing"]
    packets = list(print_packets(bytes(320 * 12), 320))
    assert unframe(packets[0])[:12].hex() == "11050b070060004001010000"
    assert unframe(packets[-1])[:14].hex() == "11050c0900010200000002010000"
    parts = [unframe(p) for p in packets[1:-1]]
    assert len(parts) == 3 and [struct.unpack_from("<H", p, 5)[0] for p in parts] == [1, 2, 3]
    assert all(struct.unpack_from("<H", p, 7)[0] == 3 for p in parts)
    assert [struct.unpack_from("<H", p, 3)[0] - 11 for p in parts] == [1800, 1800, 240]


def image_url(image):
    output = io.BytesIO()
    image.save(output, format="PNG")
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode()


def check_image():
    image = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
    image.putpixel((0, 0), (0, 0, 0, 255))
    data = {"image": image_url(image)}
    preview, raster, height, copies = prepare_image(data)
    assert (height, copies) == (80, 1) and len(raster) == 960
    assert raster[0] == 0x80 and not any(raster[1:])
    _, shifted, _, _ = prepare_image(data | {"offset_x": 1, "offset_y": 1})
    assert shifted[12] == 0x40 and sum(shifted) == 0x40
    assert prepare_image({"image": preview})[1] == raster
    for invalid in ({"copies": 0}, {"threshold": True}, {"offset_x": 17}, {"dither": "false"}, {"image": "bad"}, {"image": image_url(Image.new("L", (97, 80)))}):
        try:
            prepare_image(data | invalid)
            assert False, f"invalid image input accepted: {invalid.keys()}"
        except ValueError:
            pass


async def check_preview_transmission():
    """Preview pixels must survive raster packing, encrypted packets and BLE chunks."""
    # Asymmetric edges, rounded corners and long white bands catch lost feed rows,
    # mirrored bits and packet boundaries; the 321st row makes a partial last packet.
    source = Image.new("RGBA", (96, 321), "white")
    draw = ImageDraw.Draw(source)
    draw.rounded_rectangle((9, 12, 82, 85), radius=4, outline="black", width=2)
    draw.text((23, 32), "01", fill="black")
    for y in (0, 149, 150, 299, 300, 320):
        for x in (0, 7, 8, 47, 87, 95):
            source.putpixel((x, y), (0, 0, 0, 255))
    for y in range(210, 250):
        for x in range(96):
            value = (x * 11 + y * 7) % 256
            source.putpixel((x, y), (value, value, value, 255))
    data = {"image": image_url(source)}
    for settings in ({"threshold": 160},
                     {"threshold": 96, "dither": True, "offset_x": 1, "offset_y": -2}):
        preview, raster, height, _ = prepare_image(data | settings)
        expected = Image.open(io.BytesIO(base64.b64decode(preview.split(",", 1)[1]))).convert("L")
        assert expected.size == (96, 321)
        assert expected.crop((0, 180, 96, 200)).getextrema() == (255, 255)
        packets = list(print_packets(raster, height))
        for mtu in (20, 185):
            sent = []

            class FakeCharacteristic:
                max_write_without_response_size = mtu

            class FakeClient:
                is_connected = True

                async def write_gatt_char(self, _characteristic, data, response):
                    assert not response and 0 < len(data) <= mtu
                    sent.append(bytes(data))

            printer = Printer()
            printer.client = FakeClient()
            printer.write_char = FakeCharacteristic()
            for packet in packets:
                await printer.send(packet)
            reader, decoded = FrameReader(), []
            for chunk in sent:
                decoded.extend(reader.feed(chunk))
            assert len(decoded) == len(packets) and not reader.buffer
            assert decoded[0][:3] == bytes.fromhex("11050b")
            assert struct.unpack_from("<HH", decoded[0], 5) == expected.size
            assert decoded[-1][:3] == bytes.fromhex("11050c")
            rows = bytearray()
            for index, packet in enumerate(decoded[1:-1], 1):
                assert packet[:3] == bytes.fromhex("11050d")
                size = struct.unpack_from("<H", packet, 3)[0]
                assert struct.unpack_from("<HH", packet, 5) == (index, len(decoded) - 2)
                assert packet[9:16] == bytes.fromhex("100c0000000000")
                # Command body length excludes AES padding, so a zero-filled final
                # row cannot accidentally be swallowed or confused with padding.
                rows.extend(packet[16:5 + size])
            assert len(rows) == expected.width * expected.height // 8
            differences = sum(
                bool(rows[y * 12 + x // 8] & (0x80 >> (x % 8))) != (expected.getpixel((x, y)) == 0)
                for y in range(expected.height) for x in range(expected.width)
            )
            assert differences == 0, f"{differences} preview/transport pixel mismatches at MTU {mtu}"


async def check_failure_and_guard():
    printer = Printer()
    assert printer.snapshot()["battery"] is None and printer.snapshot()["flags"] is None
    class FakeClient:
        is_connected = True
        async def write_gatt_char(self, characteristic, data, response):
            assert len(data) <= characteristic.max_write_without_response_size
            assert response is False
            sent.append(data)
    class FakeCharacteristic:
        max_write_without_response_size = 20
    sent = []
    printer.client = FakeClient()
    printer.write_char = FakeCharacteristic()
    packet = frame(bytes(range(150)))
    await printer.send(packet)
    assert b"".join(sent) == packet and len(sent) == (len(packet) + 19) // 20
    async def ready():
        pass
    async def fail_send(_packet):
        raise TimeoutError("simulated write timeout")
    printer.ready = ready
    printer.send = fail_send
    try:
        await printer.print_image(bytes(960), 80, 1)
        assert False, "write failure swallowed"
    except TimeoutError:
        assert printer.job["state"] == "unknown"
    try:
        await printer.print_image(bytes(960), 80, 1)
        assert False, "unknown job retried"
    except ValueError:
        pass
    async def handler(_request):
        return web.json_response({"ok": True})
    for headers, expected in (({"Host": "evil.test:8765"}, 403),
                              ({"Host": "127.0.0.1:8765", "Origin": "https://evil.test", "Content-Type": "application/json"}, 403),
                              ({"Host": "127.0.0.1:8765", "Content-Type": "text/plain"}, 415),
                              ({"Host": "127.0.0.1:8765", "Content-Type": "application/json", "Origin": "http://127.0.0.1:8765"}, 200)):
        response = await guard(make_mocked_request("POST", "/api/print", headers=headers), handler)
        assert response.status == expected


if __name__ == "__main__":
    check_protocol()
    check_image()
    asyncio.run(check_preview_transmission())
    asyncio.run(check_failure_and_guard())
    print("PASS: protocol frames, CRC, image polarity/offset, preview/transport pixels, failed-job state, and local request guard (no hardware accessed)")
