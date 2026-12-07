"""Local label editor and opt-in BLE bridge. Run: python server.py [--scan]."""
import argparse
import asyncio
import json
import logging
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / ".runtime"))

from aiohttp import web
from bleak import BleakClient, BleakScanner
from bleak.exc import BleakError

from protocol import SERVICE, WRITE, NOTIFY, FrameReader, command, sync_time, print_packets, prepare_image, status_update

HOST = "127.0.0.1"
PORT = 8765
ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
ALLOWED_ORIGINS = {f"http://{host}" for host in ALLOWED_HOSTS}


class Printer:
    def __init__(self):
        self.client = None
        self.write_char = None
        self.name = None
        self.address = None
        self.state = {"battery": None, "flags": None, "buffer_free": None}
        self.job = {"state": "idle", "message": "尚未打印"}
        self.reader = FrameReader()
        self.done = asyncio.Event()
        self.lost = asyncio.Event()
        # ponytail: one printer per local app; use per-device locks if adding multiple printers.
        self.lock = asyncio.Lock()
        self.devices = {}
        self.writes = 0
        self.awaiting_completion = False

    @property
    def connected(self):
        return self.client is not None and self.client.is_connected

    def snapshot(self):
        return {"model": "MJBQDYJ1-WC", "connected": self.connected, "name": self.name, "address": self.address,
                "battery": self.state["battery"] if self.connected else None,
                "flags": self.state["flags"] if self.connected else None, "job": dict(self.job)}

    def disconnected(self, client):
        if self.client is client:
            self.lost.set()
            self.state = {"battery": None, "flags": None, "buffer_free": None}

    def notify(self, _characteristic, data):
        for payload in self.reader.feed(data):
            update = status_update(payload)
            if update.pop("complete", False) and self.awaiting_completion:
                self.done.set()
            if "flags" in update and self.state["flags"]:
                update["flags"] = self.state["flags"] | update["flags"]
            self.state.update(update)

    async def scan(self):
        found = await BleakScanner.discover(timeout=6, return_adv=True)
        self.devices = {device.address: device for device, _ in found.values()}
        rows = []
        for device, advert in found.values():
            name = advert.local_name or device.name or "未命名蓝牙设备"
            advertised = {uuid.lower() for uuid in advert.service_uuids}
            rows.append({"address": device.address, "name": name, "rssi": advert.rssi,
                         "compatible": SERVICE in advertised and "printer" in name.lower()})
        return sorted(rows, key=lambda row: (not row["compatible"], -row["rssi"]))

    async def connect(self, address):
        if self.connected:
            if self.address == address:
                return
            raise ValueError("请先断开当前打印机")
        device = self.devices.get(address)
        if device is None:
            device = await BleakScanner.find_device_by_address(address, timeout=8)
        if device is None:
            raise ValueError("找不到所选设备，请开启打印机并重新扫描")
        client = BleakClient(device, disconnected_callback=self.disconnected, timeout=20)
        self.client = client
        self.name, self.address = device.name or address, address
        self.state = {"battery": None, "flags": None, "buffer_free": None}
        self.reader = FrameReader()
        self.lost.clear()
        try:
            await client.connect()
            service = client.services.get_service(SERVICE)
            tx = service.get_characteristic(WRITE) if service else None
            rx = service.get_characteristic(NOTIFY) if service else None
            if tx is None or rx is None or "write-without-response" not in tx.properties or "notify" not in rx.properties:
                raise ValueError("该设备不具有预期的米家标签打印服务，未发送设备命令")
            self.write_char = tx
            self.writes = 0
            await client.start_notify(rx, self.notify)
            # Current reference client uses 0x1A; older FINDINGS lists 0x0E.
            # Battery is displayed only when a validated 0x1F telemetry packet arrives.
            for packet in (command(1, 0x1E, b"\x01"), command(1, 0x1A), command(1, 0x13), sync_time()):
                await self.send(packet)
        except BaseException:
            try:
                await client.disconnect()
            finally:
                self.client = None
                self.write_char = None
            raise

    async def disconnect(self):
        client = self.client
        if client is not None:
            await client.disconnect()
        self.client = None
        self.write_char = None
        self.state = {"battery": None, "flags": None, "buffer_free": None}

    async def send(self, packet):
        if not self.connected:
            raise ConnectionError("打印机已断开")
        size = min(204, self.write_char.max_write_without_response_size)
        if size < 1:
            raise ConnectionError("蓝牙写入长度无效")
        for offset in range(0, len(packet), size):
            if self.writes and self.writes % 3 == 0:
                await asyncio.sleep(0.09)
            await asyncio.wait_for(self.client.write_gatt_char(self.write_char, packet[offset:offset + size], response=False), 10)
            self.writes += 1

    async def ready(self, timeout=8):
        until = time.monotonic() + timeout
        while True:
            if not self.connected:
                raise ConnectionError("打印机已断开")
            flags = self.state["flags"]
            if flags:
                errors = [key for key, value in flags.items() if value and key != "printing"]
                if errors:
                    raise ValueError("打印机异常：" + ", ".join(errors))
            if flags is not None and not flags.get("printing") and self.state["buffer_free"] is not None and self.state["buffer_free"] > 500:
                return
            if time.monotonic() >= until:
                raise TimeoutError("未收到可打印状态，请检查蓝牙连接、纸张和顶盖")
            await self.send(command(1, 0x13))
            await asyncio.sleep(0.3)

    async def wait_buffer(self):
        until = time.monotonic() + 15
        while True:
            flags = self.state["flags"] or {}
            errors = [key for key, value in flags.items() if value and key != "printing"]
            if errors:
                raise ValueError("打印机异常：" + ", ".join(errors))
            if self.state["buffer_free"] is not None and self.state["buffer_free"] > 500:
                return
            if time.monotonic() >= until:
                raise TimeoutError("打印机缓冲区没有及时释放")
            await self.send(command(1, 0x13))
            await asyncio.sleep(0.3)

    async def print_image(self, raster, height, copies):
        if not self.connected:
            raise ValueError("请先连接打印机")
        if self.job["state"] == "unknown":
            raise ValueError("上次打印结果未知；请检查实物并重新连接后再发起打印")
        started = False
        self.job = {"state": "printing", "message": "检查打印机状态"}
        self.state["flags"] = None
        self.state["buffer_free"] = None
        try:
            for copy in range(copies):
                await self.ready()
                self.done.clear()
                self.lost.clear()
                self.awaiting_completion = False
                self.job["message"] = f"正在打印 {copy + 1}/{copies}"
                packets = list(print_packets(raster, height))
                # Once even the start packet is attempted, a failed job may have printed.
                started = True
                await self.send(packets[0])
                for packet in packets[1:-1]:
                    await self.wait_buffer()
                    await self.send(packet)
                self.awaiting_completion = True
                await self.send(packets[-1])
                complete = asyncio.create_task(self.done.wait())
                disconnected = asyncio.create_task(self.lost.wait())
                try:
                    finished, _ = await asyncio.wait((complete, disconnected), timeout=60, return_when=asyncio.FIRST_COMPLETED)
                    if disconnected in finished or not self.connected:
                        raise ConnectionError("打印中蓝牙连接断开")
                    if complete not in finished:
                        raise TimeoutError("没有收到打印完成通知")
                finally:
                    for task in (complete, disconnected):
                        task.cancel()
                    await asyncio.gather(complete, disconnected, return_exceptions=True)
                self.awaiting_completion = False
                if copy + 1 < copies:
                    # Refresh before the next copy; never assume a stale printing flag cleared.
                    self.state["flags"] = None
                    self.state["buffer_free"] = None
            self.job = {"state": "success", "message": f"收到打印机完成通知，共 {copies} 份；请检查实物效果"}
        except BaseException as exc:
            state = "unknown" if started else "failed"
            reason = str(exc) or "请求中断"
            self.job = {"state": state, "message": reason + ("；打印结果未知，请检查实物，勿重复发送" if started else "；未发送打印任务")}
            raise
        finally:
            self.awaiting_completion = False


@web.middleware
async def guard(request, handler):
    try:
        if request.host not in ALLOWED_HOSTS:
            raise web.HTTPForbidden(reason="仅允许本机访问")
        origin = request.headers.get("Origin")
        if (origin is not None and origin not in ALLOWED_ORIGINS) or request.headers.get("Sec-Fetch-Site") == "cross-site":
            raise web.HTTPForbidden(reason="拒绝跨站请求")
        if request.method == "POST" and request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType(reason="请发送 application/json")
        response = await handler(request)
    except web.HTTPException as exc:
        response = web.json_response({"error": exc.reason}, status=exc.status)
    except (ValueError, UnicodeDecodeError) as exc:
        response = web.json_response({"error": str(exc)}, status=400)
    except TimeoutError as exc:
        response = web.json_response({"error": str(exc)}, status=504)
    except (BleakError, ConnectionError, OSError) as exc:
        response = web.json_response({"error": str(exc)}, status=503)
    except Exception:
        logging.exception("request failed")
        response = web.json_response({"error": "本地服务发生错误，请查看终端日志"}, status=500)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return response


def create_app():
    printer = Printer()
    app = web.Application(middlewares=[guard], client_max_size=1_100_000)
    app["printer"] = printer

    async def api(request):
        action = request.match_info["action"]
        if request.method == "GET" and action == "status":
            return web.json_response(printer.snapshot())
        if request.method == "POST" and action == "preview":
            image, _, height, _ = prepare_image(await request.json())
            return web.json_response({"image": image, "width": 96, "height": height})
        if (request.method, action) not in {("GET", "devices"), ("POST", "connect"), ("POST", "disconnect"), ("POST", "print")}:
            raise web.HTTPNotFound(reason="未知接口")
        if printer.lock.locked():
            raise web.HTTPConflict(reason="设备操作进行中，请勿重复发送")
        async with printer.lock:
            if action == "devices":
                return web.json_response({"devices": await printer.scan()})
            data = await request.json()
            if not isinstance(data, dict):
                raise ValueError("请求必须是 JSON 对象")
            if action == "connect":
                address = data.get("address")
                if not isinstance(address, str) or not address.strip() or len(address) > 100:
                    raise ValueError("请选择有效设备地址")
                was_connected = printer.connected
                await printer.connect(address)
                if not was_connected and printer.job["state"] == "unknown":
                    printer.job = {"state": "idle", "message": "已重新连接，请先核对上次打印结果"}
            elif action == "disconnect":
                await printer.disconnect()
            elif action == "print":
                _, raster, height, copies = prepare_image(data)
                await printer.print_image(raster, height, copies)
            return web.json_response(printer.snapshot())

    async def index(_request):
        return web.FileResponse(ROOT / "static" / "index.html")

    async def cleanup(_app):
        await printer.disconnect()

    app.router.add_get("/", index)
    app.router.add_route("GET", "/api/{action}", api)
    app.router.add_route("POST", "/api/{action}", api)
    if (ROOT / "static").is_dir():
        app.router.add_static("/static/", ROOT / "static", follow_symlinks=False)
    app.on_cleanup.append(cleanup)
    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scan", action="store_true", help="仅扫描广播，不连接、不打印")
    args = parser.parse_args()
    if args.scan:
        async def scan():
            try:
                print(json.dumps({"devices": await Printer().scan()}, ensure_ascii=False, indent=2))
            except (BleakError, OSError) as exc:
                print(json.dumps({"error": str(exc)}, ensure_ascii=False))
                return 1
            return 0
        sys.exit(asyncio.run(scan()))
    web.run_app(create_app(), host=HOST, port=PORT)


if __name__ == "__main__":
    main()
