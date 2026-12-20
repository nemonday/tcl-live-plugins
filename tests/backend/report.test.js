// 和后端打交道：插件报到接口、解绑接口、上报播放地址接口的测试
import test from "node:test";
import assert from "node:assert/strict";
import { report, reportComment, reportHealth, reportOverview, reportScene, reportStatus, unbind } from "../../jd-live-capture/backend/report.js";

const baseUrl = "http://127.0.0.1:8000";

// 用途：把全局 fetch 换成假的，返回指定的状态码和响应体，并记下每次请求的地址和请求体
function stubFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    return { ok: status < 400, status, json: async () => body };
  };
  return calls;
}

test("报到：绑定直播间时带上房间号和 force，用 POST 发 JSON", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: { state: "bound", rooms: [{ id: 4810, name: "TCL电视" }] } });
  const result = await report(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", pluginVersion: "0.3.0", liveRoomId: 4810 });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/report`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { platform: "jd", device_id: "a1b2c3d4e5f6", plugin_version: "0.3.0", live_room_id: 4810, force: false });
  assert.deepEqual(result, { ok: true, data: { state: "bound", rooms: [{ id: 4810, name: "TCL电视" }] } });
});

test("报到：强制绑定时 force 为真", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: { state: "bound", rooms: [{ id: 4810, name: "TCL电视" }] } });
  await report(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", pluginVersion: "0.3.0", liveRoomId: 4810, force: true });
  assert.equal(calls[0].body.force, true);
});

test("报到：找回绑定时不带房间号，原样返回后端给的房间列表", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: { state: "unbound", rooms: [] } });
  const result = await report(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", pluginVersion: "0.3.0" });
  assert.equal(calls[0].body.live_room_id, null);
  assert.deepEqual(result, { ok: true, data: { state: "unbound", rooms: [] } });
});

test("报到：直播间被别的设备占着时，带上状态码、错误码和占着的设备码", async () => {
  const data = { roomId: 4810, roomName: "TCL电视", holderDeviceId: "e5f67890abcd" };
  stubFetch(409, { code: 23001, message: "这间直播间正由另一台设备采集", data });
  const result = await report(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", pluginVersion: "0.3.0", liveRoomId: 4810 });
  assert.deepEqual(result, { ok: false, status: 409, code: 23001, error: "这间直播间正由另一台设备采集", data });
});

test("解绑：只说我是谁、不绑哪间，不带版本和 force", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: { state: "unbound", rooms: [] } });
  const result = await unbind(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/unbind`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { platform: "jd", device_id: "a1b2c3d4e5f6", live_room_id: 4810 });
  assert.deepEqual(result, { ok: true, data: { state: "unbound", rooms: [] } });
});

test("解绑：后端拒绝时带上状态码、错误码和占着的设备码", async () => {
  const data = { roomId: 4810, roomName: "TCL电视", holderDeviceId: "e5f67890abcd" };
  stubFetch(409, { code: 23001, message: "这间直播间正由另一台设备采集", data });
  const result = await unbind(baseUrl, { platform: "jd", deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  assert.deepEqual(result, { ok: false, status: 409, code: 23001, error: "这间直播间正由另一台设备采集", data });
});

test("报到和解绑：连不上时说人话，不抛异常", async () => {
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const input = { platform: "jd", deviceId: "a1b2c3d4e5f6", pluginVersion: "0.3.0", liveRoomId: 4810 };
  for (const result of [await report(baseUrl, input), await unbind(baseUrl, input)]) {
    assert.equal(result.ok, false);
    assert.match(result.error, /连不上采集服务/);
  }
});

test("上报播放地址：只说是谁、哪间房、地址是什么，用 POST 发 JSON", async () => {
  const data = { roomId: 4810, streamUrl: "https://zt-pull-las.jdcloud.com/live/AAAA_hd2000d.flv" };
  const calls = stubFetch(200, { code: 0, message: "success", data });
  const result = await reportScene(baseUrl, { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, streamUrl: data.streamUrl });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/scene`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { device_id: "a1b2c3d4e5f6", live_room_id: 4810, stream_url: data.streamUrl });
  assert.deepEqual(result, { ok: true, data });
});

test("上报播放地址：后端拒绝时带上状态码和原因", async () => {
  stubFetch(404, { code: 20001, message: "直播间不存在", data: null });
  const result = await reportScene(baseUrl, { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, streamUrl: "https://zt-pull-las.jdcloud.com/live/AAAA_hd2000d.flv" });
  assert.deepEqual(result, { ok: false, status: 404, code: 20001, error: "直播间不存在", data: null });
});

test("上报大盘：只说是谁、哪间房、哪一分钟、指标是什么，用 POST 发 JSON", async () => {
  const data = { roomId: 4810, minuteTs: "2026-12-17T21:00:00+08:00" };
  const metrics = { core: { uv: 3780 }, last5m: { uv: "18" } };
  const calls = stubFetch(200, { code: 0, message: "success", data });
  const result = await reportOverview(baseUrl, { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, minuteTs: data.minuteTs, metrics });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/overview`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { device_id: "a1b2c3d4e5f6", live_room_id: 4810, minute_ts: data.minuteTs, metrics });
  assert.deepEqual(result, { ok: true, data });
});

test("上报弹幕：只说是谁、哪间房、哪条弹幕，用 POST 发 JSON", async () => {
  const data = { roomId: 4810, msgId: "msg-123" };
  const calls = stubFetch(200, { code: 0, message: "success", data });
  const result = await reportComment(baseUrl, {
    deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, msgId: "msg-123", nick: "小明", content: "666", occurredAt: "2026-12-17T22:30:00+08:00",
  });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/comments`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, {
    device_id: "a1b2c3d4e5f6", live_room_id: 4810, msg_id: "msg-123", nick: "小明", content: "666", occurred_at: "2026-12-17T22:30:00+08:00",
  });
  assert.deepEqual(result, { ok: true, data });
});

test("上报下播：只说是谁、哪间房、什么状态，用 POST 发 JSON", async () => {
  const data = { roomId: 4810, state: "offline" };
  const calls = stubFetch(200, { code: 0, message: "success", data });
  const result = await reportStatus(baseUrl, { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, state: "offline" });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/status`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { device_id: "a1b2c3d4e5f6", live_room_id: 4810, state: "offline" });
  assert.deepEqual(result, { ok: true, data });
});

test("上报健康：只说是谁、哪间房、哪些页面开着、弹幕通道什么状态，用 POST 发 JSON", async () => {
  const data = { roomId: 4810 };
  const calls = stubFetch(200, { code: 0, message: "success", data });
  const result = await reportHealth(baseUrl, {
    deviceId: "a1b2c3d4e5f6", liveRoomId: 4810,
    pages: { myroom: true, bigscreen: false },
    danmaku: { wsConnected: true, frames: 7, lastFrameAt: "2026-12-17T22:30:00+08:00" },
  });
  assert.equal(calls[0].url, `${baseUrl}/api/plugin/health`);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, {
    device_id: "a1b2c3d4e5f6", live_room_id: 4810,
    pages: { myroom: true, bigscreen: false },
    danmaku: { ws_connected: true, frames: 7, last_frame_at: "2026-12-17T22:30:00+08:00" },
  });
  assert.deepEqual(result, { ok: true, data });
});

test("上报健康：没收到过弹幕帧时 last_frame_at 是 null", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: {} });
  await reportHealth(baseUrl, {
    deviceId: "a1b2c3d4e5f6", liveRoomId: 4810,
    pages: { myroom: true, bigscreen: true },
    danmaku: { wsConnected: false, frames: 0, lastFrameAt: null },
  });
  assert.deepEqual(calls[0].body.danmaku, { ws_connected: false, frames: 0, last_frame_at: null });
});
