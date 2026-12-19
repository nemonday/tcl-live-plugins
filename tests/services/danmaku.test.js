// 上报弹幕的测试：抓到一条立刻报一条；用假的 chrome、假的 fetch
import test from "node:test";
import assert from "node:assert/strict";
import { reportComment } from "../../jd-live-capture/services/danmaku.js";

const baseUrl = "http://127.0.0.1:8000";
const comment = { msgId: "msg-123", nick: "小明", content: "这个冰箱多大容量？", occurredAt: "2026-12-17T22:30:00+08:00" };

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

const accepted = [200, { code: 0, message: "success", data: { roomId: 4810, msgId: "msg-123" } }];
const takenOver = [409, { code: 23001, message: "这间直播间现在由另一台设备负责，本机不能报它的弹幕", data: {} }];
const roomGone = [404, { code: 20001, message: "直播间不存在", data: null }];
const fixedRandom = (bytes) => bytes.fill(7);

test("上报：本机绑着房间，抓到一条就立刻带上设备码、房间和弹幕内容报给后端", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  const result = await reportComment(chrome, baseUrl, comment, fixedRandom);
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    path: "/api/plugin/comments",
    body: { device_id: "a1b2c3d4e5f6", live_room_id: 4810, msg_id: "msg-123", nick: "小明", content: "这个冰箱多大容量？", occurred_at: comment.occurredAt },
  }]);
});

test("上报：本机没绑房间，什么都不发", async () => {
  const calls = stubBackend([accepted]);
  const result = await reportComment(chromeWith(), baseUrl, comment, fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 0);
});

test("上报：被后端拒绝过（被接手、房间被删），不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810, rejected: "已被其他电脑接管" });
  const calls = stubBackend([accepted]);
  await reportComment(chrome, baseUrl, comment, fixedRandom);
  assert.equal(calls.length, 0);
});

test("上报：后端说这间房归别的设备了（409），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([takenOver, accepted]);
  const result = await reportComment(chrome, baseUrl, { ...comment, msgId: "rej-409" }, fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, "这间直播间现在由另一台设备负责，本机不能报它的弹幕");
  await reportComment(chrome, baseUrl, { ...comment, msgId: "msg-456" }, fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：后端说直播间不存在了（404），记下原因，之后不再上报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([roomGone, accepted]);
  await reportComment(chrome, baseUrl, { ...comment, msgId: "rej-404" }, fixedRandom);
  assert.equal(chrome.settings.rejected, "直播间不存在");
  await reportComment(chrome, baseUrl, { ...comment, msgId: "msg-456" }, fixedRandom);
  assert.equal(calls.length, 1);
});

test("上报：只是连不上后端，不算被拒，不记原因", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await reportComment(chrome, baseUrl, { ...comment, msgId: "down-1" }, fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.rejected, undefined);
});

test("上报：同一条弹幕重复来（主播弹幕连接重连重放），只报一次", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  const duplicate = { ...comment, msgId: "dup-1" };
  await reportComment(chrome, baseUrl, duplicate, fixedRandom);
  const result = await reportComment(chrome, baseUrl, duplicate, fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
});

test("上报：去重只记最近 512 条，被挤出去的老消息再报一次", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  const first = stubBackend(Array.from({ length: 512 }, () => accepted));
  for (let i = 0; i < 512; i++) await reportComment(chrome, baseUrl, { ...comment, msgId: `win-${i}` }, fixedRandom);
  assert.equal(first.length, 512);
  const second = stubBackend([accepted, accepted]);
  await reportComment(chrome, baseUrl, { ...comment, msgId: "win-extra" }, fixedRandom);
  await reportComment(chrome, baseUrl, { ...comment, msgId: "win-0" }, fixedRandom);
  assert.equal(second.length, 2);
});

test("上报：连不上后端不算报成功，同一条之后还会再报", async () => {
  const chrome = chromeWith({ liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const retried = { ...comment, msgId: "retry-1" };
  await reportComment(chrome, baseUrl, retried, fixedRandom);
  const calls = stubBackend([accepted]);
  const result = await reportComment(chrome, baseUrl, retried, fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
});
