// 插件数据健康收集的测试：中控台/大屏页的心跳和弹幕通道状态攒在内存里，每 60 秒收集一份「现场结论」发给后端；
// 页面 90 秒内没心跳就算没开；没绑定房间或被后端拒绝时不上报
import test from "node:test";
import assert from "node:assert/strict";
import { collectHealth, healthState, recordDanmakuHealth, recordPageAlive } from "../../jd-live-capture/services/health.js";

const baseUrl = "http://127.0.0.1:8000";
const NOW = 1_800_000_000_000;
const randomValues = () => new Uint8Array();

// 用途：重置内存里的现场结论（模块级状态跨用例共享）
function resetHealth() {
  healthState.myroomAliveAt = 0;
  healthState.bigscreenAliveAt = 0;
  healthState.danmaku.wsConnected = false;
  healthState.danmaku.frames = 0;
  healthState.danmaku.lastFrameAt = 0;
}

// 用途：造一个假的 chrome（本地存储里是可覆盖的设置），fetch 换成记下请求的假实现
function fakeChrome(overrides = {}) {
  const stored = { environment: "local", liveRoomId: 4810, deviceId: "a1b2c3d4e5f6", rejected: "", ...overrides };
  const calls = [];
  const chrome = {
    storage: { local: {
      get: async (defaults) => ({ ...defaults, ...stored }),
      set: async () => {},
    } },
  };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ code: 0, message: "success", data: {} }) };
  };
  return { chrome, calls };
}

test("收集：150 秒内收到过心跳的页面算开着；弹幕通道原样带上，没收到过帧 last_frame_at 是 null", async () => {
  resetHealth();
  recordPageAlive("myroom", NOW - 10_000);
  recordPageAlive("bigscreen", NOW - 149_000);
  recordDanmakuHealth({ wsConnected: true, frames: 7, lastFrameAt: 0 }, NOW);
  const { chrome, calls } = fakeChrome();
  const result = await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(result, { ok: true, reported: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/health`);
  assert.deepEqual(calls[0].body, {
    device_id: "a1b2c3d4e5f6", live_room_id: 4810,
    pages: { myroom: true, bigscreen: true },
    danmaku: { ws_connected: true, frames: 7, last_frame_at: null },
  });
});

test("收集：后台标签被浏览器节流、心跳拖到 120 秒才来一次，也算开着", async () => {
  resetHealth();
  recordPageAlive("bigscreen", NOW - 120_000);
  const { chrome, calls } = fakeChrome();
  await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(calls[0].body.pages, { myroom: false, bigscreen: true });
});

test("收集：150 秒前的心跳不算开着，从没收到过心跳的页面也不算开着", async () => {
  resetHealth();
  recordPageAlive("myroom", NOW - 150_001);
  const { chrome, calls } = fakeChrome();
  await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(calls[0].body.pages, { myroom: false, bigscreen: false });
});

test("收集：收过弹幕帧的，last_frame_at 换成 ISO 时刻", async () => {
  resetHealth();
  recordDanmakuHealth({ wsConnected: true, frames: 3, lastFrameAt: NOW - 60_000 }, NOW);
  const { chrome, calls } = fakeChrome();
  await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(calls[0].body.danmaku, {
    ws_connected: true, frames: 3, last_frame_at: new Date(NOW - 60_000).toISOString(),
  });
});

test("收集：没绑定房间不上报", async () => {
  resetHealth();
  recordPageAlive("myroom", NOW);
  const { chrome, calls } = fakeChrome({ liveRoomId: null });
  const result = await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(result, { ok: true, reported: false });
  assert.equal(calls.length, 0);
});

test("收集：被后端拒绝（房间被别的电脑接管）不上报", async () => {
  resetHealth();
  recordPageAlive("myroom", NOW);
  const { chrome, calls } = fakeChrome({ rejected: "已被其他电脑接管，本机已停止采集。" });
  const result = await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.deepEqual(result, { ok: true, reported: false });
  assert.equal(calls.length, 0);
});

test("收集：上报失败原样返回失败原因，不抛异常", async () => {
  resetHealth();
  recordPageAlive("myroom", NOW);
  const { chrome } = fakeChrome();
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await collectHealth(chrome, baseUrl, randomValues, NOW);
  assert.equal(result.ok, false);
  assert.match(result.error, /连不上采集服务/);
});
