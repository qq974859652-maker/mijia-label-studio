'use strict';
// node --test test_d110_driver.js
// Only the browser raster and GATT peer are simulated. Load the distributed driver
// and the editor adapter unchanged so their real identification and wire encoding run.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const serviceId = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
const characteristicId = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';
const image = 'data:image/png;base64,simulated';
const source = ['static/vendor/niimbot-2.6.0.js', 'static/d110.js'].map(
  name => new vm.Script(fs.readFileSync(path.join(__dirname, name), 'utf8'), {filename:name})
);
const checksum = (cmd, data) => data.reduce((v, b) => v ^ b, cmd ^ data.length);

function setup(options = {}) {
  const frames = [];
  const device = new EventTarget(), channel = new EventTarget(), windowEvents = new EventTarget();
  let choosers = 0;
  device.name = 'D110-Test';
  channel.properties = {writeWithoutResponse:true};
  channel.startNotifications = async () => channel;
  channel.writeValueWithoutResponse = async bytes => {
    if (!device.gatt.connected) throw Error('link lost');
    if (bytes[0] === 3) {
      assert.deepEqual(Array.from(bytes), [3, 0x55, 0x55, 0xc1, 1, 1, 0xc1, 0xaa, 0xaa]);
      return;
    }
    const cmd = bytes[2], data = Array.from(bytes.slice(4, -3));
    assert.deepEqual(Array.from(bytes), [0x55, 0x55, cmd, data.length, ...data, checksum(cmd, data), 0xaa, 0xaa]);
    frames.push({cmd, data});
    if (cmd === options.ambiguousWrite) throw Error('uncertain write result');
    if (cmd === options.dropLinkAt) { device.gatt.disconnect(); return; }
    if (cmd === options.dropReply || cmd === 0x84 || cmd === 0x85) return;
    let replyId, payload = [1];
    if (cmd === 0x40) {
      replyId = 0x40 + data[0];
      if (data[0] === 8) payload = options.modelBytes || [9];
    } else if (cmd === 0xa3) {
      replyId = 0xb3;
      payload = options.count || [0, 1, 100, 100];
    } else {
      const ids = {0xa5:0xb5, 0xdc:0xd9, 0x21:0x31, 0x23:0x33, 1:2, 3:4, 0x13:0x14, 0xe3:0xe4, 0xf3:0xf4};
      replyId = ids[cmd];
      assert.notEqual(replyId, undefined);
    }
    if (cmd === options.nack) payload = [0];
    const crc = checksum(replyId, payload) ^ Number(cmd === options.badChecksum);
    const reply = Uint8Array.from([0x55, 0x55, replyId, payload.length, ...payload, crc, 0xaa, 0xaa]);
    channel.value = new DataView(reply.buffer);
    channel.dispatchEvent(new Event('characteristicvaluechanged'));
    if (cmd === options.paperOutAt) {
      const error = Uint8Array.from([0x55, 0x55, 0xdb, 1, 2, checksum(0xdb, [2]), 0xaa, 0xaa]);
      channel.value = new DataView(error.buffer);
      channel.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  };
  device.gatt = {
    connected:false,
    async connect() {
      this.connected = true;
      return {async getPrimaryService(id) {
        assert.equal(id, serviceId);
        return {async getCharacteristic(id) { assert.equal(id, characteristicId); return channel; }};
      }};
    },
    disconnect() {
      if (!this.connected) return;
      this.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    }
  };
  const rgba = new Uint8ClampedArray(96 * 400 * 4).fill(255);
  // Asymmetric marks at both extremes and across two adjacent rows reveal a
  // mirror, offset, missing row or incorrect MSB/LSB order.
  for (const [x, y] of [[0, 0], [13, 121], [13, 122], [95, 399]]) {
    const start = (y * 96 + x) * 4;
    rgba.fill(0, start, start + 3);
  }
  const ctx = {
    fillRect(){},
    drawImage(bmp, ...rect) {assert.deepEqual(rect, [0, 0, 96, 400]);},
    getImageData() {return {data:rgba};}
  };
  const sandbox = {
    navigator:{platform:'Win32', bluetooth:{async requestDevice(request) {
      choosers++;
      assert.equal(request.filters[0].namePrefix, 'D110');
      assert.equal(request.optionalServices[0], serviceId);
      return device;
    }}},
    document:{createElement() {return {getContext() {return ctx;}};}},
    Image:class {async decode() {} get naturalWidth() {return options.width || 96;} get naturalHeight() {return 400;}},
    async fetch(url) {assert.equal(url, image); return {async blob(){return {};}};},
    async createImageBitmap() {return {};},
    console:{log(){}}, Event,
    dispatchEvent:windowEvents.dispatchEvent.bind(windowEvents),
    setTimeout:(fn, ms) => setTimeout(fn, Math.min(1, ms))
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const script of source) script.runInContext(sandbox);
  sandbox.Niimbot.PAGE_ACK_MS = 10;
  sandbox.Niimbot.PAGE_WAIT_MS = 25;
  return {api:sandbox.D110, frames, device, windowEvents, get choosers() {return choosers;}};
}

test('identified D110 sends exactly one gap-label job and each of the 400 rows matches the 96-dot raster', async () => {
  const p = setup();
  const pending = p.api.connect();
  assert.equal(p.choosers, 1); // still in the original click
  assert.equal((await pending).modelId, 2304);
  assert.equal(p.api.connected(), true);
  await p.api.print(image);
  const writes = cmd => p.frames.filter(f => f.cmd === cmd).map(f => f.data);
  assert.deepEqual(writes(0x21), [[3]]);
  assert.deepEqual(writes(0x23), [[1]]);
  assert.deepEqual(writes(1), [[0, 1, 0, 0, 0, 0, 0]]);
  assert.deepEqual(writes(3), [[1]]);
  assert.deepEqual(writes(0x13), [[1, 144, 0, 96, 0, 1]]);
  assert.deepEqual(p.frames.slice(-3).map(f => f.cmd), [0xe3, 0xa3, 0xf3]);
  let y = 0;
  for (const {cmd, data} of p.frames.filter(f => [0x84, 0x85].includes(f.cmd))) {
    assert.equal((data[0] << 8) + data[1], y);
    const run = cmd === 0x84 ? data[2] : data[5];
    const row = cmd === 0x84 ? Array(12).fill(0) : data.slice(6);
    for (let i = 0; i < run; i++, y++) {
      const expected = Array(12).fill(0);
      if (y === 0) expected[0] = 0x80;
      if (y === 121 || y === 122) expected[1] = 4;
      if (y === 399) expected[11] = 1;
      assert.deepEqual(row, expected);
    }
  }
  assert.equal(y, 400);
  let disconnects = 0;
  p.windowEvents.addEventListener('d110-disconnected', () => disconnects++);
  p.device.gatt.disconnect();
  assert.equal(disconnects, 1);
  assert.equal(p.api.connected(), false);
  await assert.rejects(p.api.print(image), /请先连接/);
  assert.equal(p.choosers, 1);
});

test('reject same-name variant and missing ID before job', async () => {
  for (const modelBytes of [[9, 16], []]) {
    const p = setup({modelBytes});
    await assert.rejects(p.api.connect(), /2304/);
    assert.equal(p.device.gatt.connected, false);
    await assert.rejects(p.api.print(image), /请先连接/);
    assert.equal(p.frames.some(f => f.cmd === 1), false);
  }
});

test('refuse incompatible raster before first print command', async () => {
  const p = setup({width:400});
  await p.api.connect();
  await assert.rejects(p.api.print(image), /96 × 400/);
  assert.equal(p.frames.some(f => f.cmd === 1), false);
});

for (const [name, options] of Object.entries({
  'media setup timeout':{dropReply:0x23}, 'page size rejection':{nack:0x13},
  'page end timeout':{dropReply:0xe3}, 'page end rejection':{nack:0xe3},
  'counter stall':{count:[0, 0, 100, 100]}, 'unfinished page':{count:[0, 1, 75, 0]},
  'print end timeout':{dropReply:0xf3}, 'print end busy':{nack:0xf3},
  'corrupt print end':{badChecksum:0xf3}, 'lost connection':{dropLinkAt:0x85},
  'uncertain GATT write':{ambiguousWrite:1}, 'explicit paper-out error':{paperOutAt:0xf3}
})) {
  test(name + ' leaves the job unconfirmed without retrying or reopening the chooser', async () => {
    const p = setup(options);
    await p.api.connect();
    await assert.rejects(p.api.print(image), /未确认/);
    assert.equal(p.api.connected(), false);
    assert.equal(p.choosers, 1);
    assert.ok(p.frames.filter(f => f.cmd === 1).length <= 1);
    await assert.rejects(p.api.print(image), /请先连接/);
  });
}
