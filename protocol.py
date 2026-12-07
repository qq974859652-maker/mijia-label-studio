"""MJBQDYJ1-WC wire format, independently implemented from public protocol notes.

Reference: https://github.com/jasiek/xiaomi-mjbqdyj1-wc-reveng/blob/master/FINDINGS.md
No hardware is accessed by this module.
"""
import base64
import binascii
import io
import struct
import time
import zlib

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from PIL import Image, UnidentifiedImageError

SERVICE = "0000fe95-0000-1000-8000-00805f9b34fb"
WRITE = "0000001f-0000-1000-8000-00805f9b34fb"
NOTIFY = "00000020-0000-1000-8000-00805f9b34fb"
KEY = bytes.fromhex("99b829436cdd5647aadb8816f73e8644")
IV = bytes.fromhex("0001020f3cf899ababcd25318df446b1")
CRC_SEED = 0x76953521
FLAG_A = ("cover_open", "lack_paper", "jam", "hot", "no_head", "high_voltage", "low_voltage", "printing")
FLAG_B = ("knife_err", "font_err", "psram_err", "lack_paper_calibration", "will_off", "will_off_in_progress", "battery_too_hot")


def frame(payload):
    padded = payload + bytes(-len(payload) % 16)
    encryptor = Cipher(algorithms.AES(KEY), modes.CBC(IV)).encryptor()
    encrypted = encryptor.update(padded) + encryptor.finalize()
    return b"\xa3\x20" + struct.pack("<H", len(encrypted)) + encrypted + struct.pack("<I", zlib.crc32(encrypted, CRC_SEED))


def unframe(wire):
    if len(wire) < 8 or wire[:2] not in (b"\xa3\x20", b"\xa3\x00"):
        raise ValueError("无效蓝牙数据帧")
    size = struct.unpack_from("<H", wire, 2)[0]
    if len(wire) != size + 8:
        raise ValueError("蓝牙数据帧长度不符")
    body = wire[4:-4]
    if zlib.crc32(body, CRC_SEED) != struct.unpack_from("<I", wire, len(wire) - 4)[0]:
        raise ValueError("蓝牙数据帧 CRC 错误")
    if wire[1] == 0x20:
        if not size or size % 16:
            raise ValueError("蓝牙加密数据长度不符")
        decryptor = Cipher(algorithms.AES(KEY), modes.CBC(IV)).decryptor()
        body = decryptor.update(body) + decryptor.finalize()
    return body


class FrameReader:
    def __init__(self):
        self.buffer = bytearray()

    def feed(self, data):
        self.buffer.extend(data)
        result = []
        while len(self.buffer) >= 4:
            if self.buffer[:2] not in (b"\xa3\x20", b"\xa3\x00"):
                del self.buffer[0]
                continue
            size = struct.unpack_from("<H", self.buffer, 2)[0]
            # Notifications are small; reject impossible frames before retaining them.
            if size > 4096 or (self.buffer[1] == 0x20 and (not size or size % 16)):
                del self.buffer[0]
                continue
            if len(self.buffer) < size + 8:
                break
            packet = bytes(self.buffer[:size + 8])
            try:
                payload = unframe(packet)
            except ValueError:
                del self.buffer[0]
                continue
            del self.buffer[:size + 8]
            result.append(payload)
        return result


def command(group, code, data=b""):
    return frame(bytes((0x11, group, code)) + struct.pack("<H", len(data)) + data)


def sync_time(epoch=None):
    return command(1, 0x19, struct.pack("<I", int(time.time() if epoch is None else epoch) + 28800))


def print_packets(raster, height):
    if not 80 <= height <= 1200 or len(raster) != height * 12:
        raise ValueError("打印位图尺寸不符")
    yield command(5, 0x0B, struct.pack("<HH", 96, height) + b"\x01\x00\x00")
    total = (len(raster) + 1799) // 1800
    for index in range(total):
        data = struct.pack("<HH", index + 1, total) + bytes.fromhex("100c0000000000")
        yield command(5, 0x0D, data + raster[index * 1800:(index + 1) * 1800])
    yield command(5, 0x0C, bytes.fromhex("010200000002010000"))


def status_update(payload):
    """Return only fields actually present in a valid printer notification."""
    if len(payload) < 5 or payload[0] not in (0x10, 0x21):
        return {}
    update = {}
    if payload[1:3] == b"\x01\x1f":
        if len(payload) >= 12:
            update["buffer_free"] = struct.unpack_from("<I", payload, 8)[0]
        if len(payload) >= 17:
            update["flags"] = {name: bool(payload[15] & (1 << bit)) for bit, name in enumerate(FLAG_A)}
            update["flags"].update({name: bool(payload[16] & (1 << bit)) for bit, name in enumerate(FLAG_B)})
        if len(payload) >= 23:
            battery = struct.unpack_from(">H", payload, 21)[0] / 10
            if 0 <= battery <= 100:
                update["battery"] = battery
    elif payload[1] == 1 and payload[2] in (0x12, 0x13) and len(payload) >= 10:
        update["flags"] = {name: bool(payload[8] & (1 << bit)) for bit, name in enumerate(FLAG_A)}
    elif payload[1:3] == b"\x05\x0c":
        update["complete"] = True
    return update


def integer(data, key, default, low, high):
    value = data.get(key, default)
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"{key} 必须为 {low}–{high} 的整数")
    return value


def prepare_image(data):
    if not isinstance(data, dict):
        raise ValueError("请求必须是 JSON 对象")
    copies = integer(data, "copies", 1, 1, 20)
    threshold = integer(data, "threshold", 160, 0, 255)
    dx = integer(data, "offset_x", 0, -16, 16)
    dy = integer(data, "offset_y", 0, -16, 16)
    dither = data.get("dither", False)
    if type(dither) is not bool:
        raise ValueError("dither 必须为布尔值")
    url = data.get("image")
    prefix = "data:image/png;base64,"
    if not isinstance(url, str) or not url.startswith(prefix) or len(url) > 1_000_000:
        raise ValueError("仅接收不超过 1 MB 的 PNG data URL")
    try:
        raw = base64.b64decode(url[len(prefix):], validate=True)
        with Image.open(io.BytesIO(raw)) as source:
            if source.format != "PNG" or source.width != 96 or not 80 <= source.height <= 1200:
                raise ValueError("PNG 必须宽 96 点，高 80–1200 点（10–150 mm）")
            rgba = source.convert("RGBA")
    except (binascii.Error, OSError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ValueError("无法读取 PNG 图片") from exc
    white = Image.new("RGBA", rgba.size, "white")
    gray = Image.alpha_composite(white, rgba).convert("L")
    if dx or dy:
        shifted = Image.new("L", gray.size, 255)
        shifted.paste(gray, (dx, dy))
        gray = shifted
    if dither:
        gray = gray.point([max(0, min(255, p + 128 - threshold)) for p in range(256)])
        mono = gray.convert("1", dither=Image.Dither.FLOYDSTEINBERG)
    else:
        mono = gray.point([0 if p < threshold else 255 for p in range(256)], mode="1")
    raster = bytes(value ^ 255 for value in mono.tobytes())
    output = io.BytesIO()
    mono.save(output, format="PNG")
    preview = prefix + base64.b64encode(output.getvalue()).decode("ascii")
    return preview, raster, mono.height, copies
