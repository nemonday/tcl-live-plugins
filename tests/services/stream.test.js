// 上报播放地址的测试：用假的 chrome、假的 fetch
import test from "node:test";
import assert from "node:assert/strict";
import { reportStream, resetLastReported } from "../../jd-live-capture/services/stream.js";

const baseUrl = "http://127.0.0.1:8000";
const stream = (key) => `https://zt-pull-las.jdcloud.com/live/${key}_hd2000d.flv`;

// 用途：本机设置里已有设备码的假 chrome，settingsIn 是本机设置里已有的项
function chromeWith(settingsIn = {}) {
  const settings = { deviceId: "a1b2c3d4e5f6", ...settingsIn };
  return { settings, storage: { local: { get: async (defaults) => ({ ...defaults, ...settings }), set: async (patch) => Object.assign(settings, patch) } } };
}

// 用途：把全局 fetch 换成假的，记下每次请求体；responses 按顺序给回应
function stubBackend(responses) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    const [status, body] = responses.shift();
    return { ok: status < 400, status, json: async () => body };
  };
  return calls;
}

const accepted = [200, { code: 0, message: "success", data: { roomId: 4810, streamUrl: stream("AAAA") } }];
const takenOver = [409, { code: 23001, message: "这间直播间现在由另一台设备负责，本机不能报它的播放地址", data: {} }];
const roomGone = [404, { code: 20001, message: "直播间不存在", data: null }];
const fixedRandom = (bytes) => bytes.fill(7);

test("上报：本机绑着房间，就带上设备码、房间和播放地址报给后端", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  const result = await reportStream(chrome, baseUrl, stream("AAAA"), fixedRandom);
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{ path: "/api/plugin/scene", body: { device_id: "a1b2c3d4e5f6", live_room_id: 4810, stream_url: stream("AAAA") } }]);
});

test("上报：本机没绑房间，什么都不发", async () => {
  const calls = stubBackend([accepted]);
  const result = await reportStream(chromeWith(), baseUrl, stream("BBBB"), fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 0);
});

test("上报：同一个地址报过一次，页面再给同样的地址就不重复报；换了地址才再报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted, accepted]);
  await reportStream(chrome, baseUrl, stream("CCCC"), fixedRandom);
  await reportStream(chrome, baseUrl, stream("CCCC"), fixedRandom);
  assert.equal(calls.length, 1);
  await reportStream(chrome, baseUrl, stream("CCCC2"), fixedRandom);
  assert.equal(calls.length, 2);
});

test("上报：后端说这间房归别的设备了（409），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([takenOver, accepted]);
  const result = await reportStream(chrome, baseUrl, stream("DDDD"), fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, "这间直播间现在由另一台设备负责，本机不能报它的播放地址");
  await reportStream(chrome, baseUrl, stream("DDDD2"), fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：后端说直播间不存在了（404），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([roomGone, accepted]);
  await reportStream(chrome, baseUrl, stream("EEEE"), fixedRandom);
  assert.equal(chrome.settings.rejected, "直播间不存在");
  await reportStream(chrome, baseUrl, stream("EEEE2"), fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：只是连不上后端，不算被拒，不记原因", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await reportStream(chrome, baseUrl, stream("FFFF"), fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, undefined);
});

test("绑定切换后清掉上次地址：解绑重绑同一房间，同样的地址能再报一次", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted, accepted]);
  await reportStream(chrome, baseUrl, stream("EEEE"), fixedRandom);
  resetLastReported();
  await reportStream(chrome, baseUrl, stream("EEEE"), fixedRandom);
  assert.equal(calls.length, 2);
});
