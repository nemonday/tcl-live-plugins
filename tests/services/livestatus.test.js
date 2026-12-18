// 上报下播的测试：主播弹幕连接断开没重连时把「下播」报给后端；用假的 chrome、假的 fetch
import test from "node:test";
import assert from "node:assert/strict";
import { reportOffline } from "../../jd-live-capture/services/livestatus.js";

const baseUrl = "http://127.0.0.1:8000";

// 用途：本机设置里已有设备码的假 chrome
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

const accepted = [200, { code: 0, message: "success", data: { roomId: 4810, state: "offline" } }];
const takenOver = [409, { code: 23001, message: "这间直播间现在由另一台设备负责，本机不能报它的下播", data: {} }];
const roomGone = [404, { code: 20001, message: "直播间不存在", data: null }];
const fixedRandom = (bytes) => bytes.fill(7);

test("上报：本机绑着房间，把「下播」连同设备码和房间报给后端", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  const result = await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    path: "/api/plugin/status",
    body: { device_id: "a1b2c3d4e5f6", live_room_id: 4810, state: "offline" },
  }]);
});

test("上报：本机没绑房间，什么都不发", async () => {
  const calls = stubBackend([accepted]);
  const result = await reportOffline(chromeWith(), baseUrl, fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 0);
});

test("上报：被后端拒绝过（被接手、房间被删），不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810, rejected: "已被其他电脑接管" });
  const calls = stubBackend([accepted]);
  await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(calls.length, 0);
});

test("上报：后端说这间房归别的设备了（409），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([takenOver, accepted]);
  const result = await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, "这间直播间现在由另一台设备负责，本机不能报它的下播");
  await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：后端说直播间不存在了（404），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([roomGone, accepted]);
  await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(chrome.settings.rejected, "直播间不存在");
  await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：只是连不上后端，不算被拒，不记原因（页面钩子 60 秒后会再喊一次）", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await reportOffline(chrome, baseUrl, fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, undefined);
});
