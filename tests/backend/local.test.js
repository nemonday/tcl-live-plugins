// 本机值守软件接收口的测试：页面消息怎么映射成事件、发不出去怎么处理

import test from "node:test";
import assert from "node:assert/strict";
import { LOCAL_CAPTURE_URL, LOCAL_HEALTH_URL, toLocalEvent, postLocalEvent } from "../../jd-live-capture/backend/local.js";

test("本机接收地址固定在本机 18765", () => {
  assert.equal(LOCAL_CAPTURE_URL, "http://127.0.0.1:18765/events");
  assert.equal(LOCAL_HEALTH_URL, "http://127.0.0.1:18765/health");
});

test("页面消息映射成值守软件事件", () => {
  const version = "0.7.8";
  assert.deepEqual(toLocalEvent({ type: "page-stream", url: "http://cdn/a.flv" }, version),
    { type: "stream", stream_url: "http://cdn/a.flv", plugin_version: version });
  assert.deepEqual(toLocalEvent({ type: "page-overview-core", metrics: { a: 1 } }, version),
    { type: "overview-core", metrics: { a: 1 }, plugin_version: version });
  assert.deepEqual(toLocalEvent({ type: "page-overview-last5m", metrics: { b: 2 } }, version),
    { type: "overview-last5m", metrics: { b: 2 }, plugin_version: version });
  assert.deepEqual(toLocalEvent({
    type: "page-comment", comment: { msgId: "m1", nick: "n", content: "hi", occurredAt: "2026-12-29T03:00:00Z" },
  }, version), {
    type: "comment", msg_id: "m1", nick: "n", content: "hi", occurred_at: "2026-12-29T03:00:00Z", plugin_version: version,
  });
  assert.deepEqual(toLocalEvent({ type: "page-alive", page: "myroom", pageUrl: "https://jlive.jd.com/my/room?id=1" }, version),
    { type: "page-alive", page: "myroom", page_url: "https://jlive.jd.com/my/room?id=1", plugin_version: version });
  assert.deepEqual(toLocalEvent({
    type: "danmaku-health", wsConnected: true, frames: 3, lastFrameAt: 1000,
  }, version), {
    type: "danmaku-health", ws_connected: true, frames: 3, last_frame_at: 1000, plugin_version: version,
  });
});

test("下播消息只转 offline，其它状态不转；不认识的消息返回 null", () => {
  assert.deepEqual(toLocalEvent({ type: "page-livestatus", state: "offline" }, "0.7.8"),
    { type: "offline", plugin_version: "0.7.8" });
  assert.equal(toLocalEvent({ type: "page-livestatus", state: "online" }, "0.7.8"), null);
  assert.equal(toLocalEvent({ type: "something-else" }, "0.7.8"), null);
  assert.equal(toLocalEvent(null, "0.7.8"), null);
});

test("postLocalEvent 用 POST JSON 发到本机，keepalive 保住后台脚本的最后一口", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => { calls.push({ url, init }); return { ok: true }; };
  const result = await postLocalEvent({ type: "stream" }, LOCAL_CAPTURE_URL, fakeFetch);
  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, LOCAL_CAPTURE_URL);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.equal(calls[0].init.keepalive, true);
  assert.equal(JSON.parse(calls[0].init.body).type, "stream");
});

test("postLocalEvent 发不出去只返回失败，不抛异常", async () => {
  const fakeFetch = async () => { throw new Error("refused"); };
  const result = await postLocalEvent({ type: "stream" }, LOCAL_CAPTURE_URL, fakeFetch);
  assert.equal(result.ok, false);
  assert.match(result.error, /refused/);
});
