'use strict';

// NIIMBOT D110, model 2304. Geometry and media type are from the 2.6.0 driver registry:
// https://github.com/iscarelli/niimbot-web-bluetooth/blob/db13a55f5bc98d4b76b232d19a238bf6326b1d38/registry.json
window.D110 = (() => {
  const model = { id: 2304, task: 'b1', density: 3, label_type: 1, speed: 1, name_prefixes: ['D110'] };
  const size = { w_px: 96, h_px: 400, dpi: 203 };
  let device = null, busy = false, generation = 0;

  function connected() {
    return !!device && Niimbot.connectedDevice === device && Niimbot.printer?.modelId === model.id;
  }
  function forgetDevice(event) {
    if (!device || (event && (event.target !== device || device.gatt.connected))) return;
    device.removeEventListener('gattserverdisconnected', forgetDevice);
    device = null;
    window.dispatchEvent(new Event('d110-disconnected'));
  }
  async function disconnect() {
    generation++;
    forgetDevice();
    await Niimbot.disconnect();
  }
  async function connect() {
    if (busy) throw Error('精臣打印机正在连接或打印，请稍候。');
    if (connected()) return Niimbot.printer;
    if (!Niimbot.isSupported()) throw Error('请用 Windows 版 Edge 或 Chrome 打开本机标签工坊，以使用精臣蓝牙连接。');
    forgetDevice();
    const attempt = generation;
    busy = true;
    try {
      // Must enter the browser chooser within the original click's user activation.
      const info = await Niimbot.identify(model);
      if (attempt !== generation) throw Error('连接已取消。');
      if (info?.modelId !== model.id) throw Error('当前仅支持精臣 D110 原版（型号 ID 2304）。设备报告的型号 ID 为 '+(info?.modelId ?? '未知')+'。');
      if (!Niimbot.connectedDevice) throw Error('精臣打印机已断开，请重新连接。');
      device = Niimbot.connectedDevice;
      device.addEventListener('gattserverdisconnected', forgetDevice);
      return info;
    } catch (error) {
      await disconnect();
      if (error.name === 'NotFoundError') throw Error('未选择精臣 D110。');
      throw error;
    } finally { busy = false; }
  }
  async function print(image) {
    if (busy) throw Error('精臣打印机正在连接或打印，请稍候。');
    if (!connected()) throw Error('请先连接精臣 D110。');
    if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,')) throw Error('D110 需要 PNG 点阵。');
    const selected = device;
    busy = true;
    try {
      const bitmap = new Image();
      bitmap.src = image;
      await bitmap.decode();
      if (bitmap.naturalWidth !== size.w_px || bitmap.naturalHeight !== size.h_px) throw Error('D110 的 15 × 50 mm 标签需要 96 × 400 点的打印图像。');
      if (!connected() || device !== selected) throw Error('精臣打印机已断开，请重新连接。');
      try {
        // The preview already includes the user's offset. Do not shift the image a second time.
        await Niimbot.printImage(image, { model, size, connectedDevice: selected, copies: 1, offsetY: 0 });
        if (!connected()) throw Error('蓝牙连接已断开。');
      } catch (error) {
        await disconnect();
        throw Error('D110 未确认本张打印完成，请先核对出纸再重试。'+error.message);
      }
    } finally { busy = false; }
  }
  return { connect, connected, disconnect, print };
})();
