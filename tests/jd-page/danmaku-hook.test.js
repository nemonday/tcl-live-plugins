// 跑在京东直播后台页面里的弹幕脚本的测试：解析「主播弹幕」WebSocket 帧的规则，以及页面收帧时脚本有没有把弹幕喊出来
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = readFileSync(fileURLToPath(new URL("../../jd-live-capture/jd-page/danmaku-hook.js", import.meta.url)), "utf8");
const ANCHOR_WS = "wss://live-ws-anchor.jd.com/ws?token=fake";
const OTHER_WS = "wss://live-ws4.jd.com/ws";
// 京东后台页「主播弹幕」WS 帧的真实形状（照老插件在活系统里验证过的 schema 造）：观众发言
const commentFrame = (overrides = {}) => JSON.stringify({
  type: "chat_group_message", msgId: "msg-123", datetime: 1734445800123,
  body: { type: "viewer_send_message", nickName: "小明", content: "这个冰箱多大容量？" },
  ...overrides,
});

// 用途：在一个假的后台页环境里跑一遍页面脚本。喊出来的消息进 posted；FakeWebSocket 是页面自己的 WebSocket
function runPageScript() {
  const posted = [];
  class FakeWebSocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    constructor(url) { this.url = String(url); this.listeners = {}; }
    addEventListener(type, listener) { this.listeners = { ...this.listeners, [type]: listener }; }
    emit(type, event) { this.listeners[type]?.(event); }
  }
  const context = vm.createContext({
    JSON, console, Date,
    location: { href: "https://jlive.jd.com/my/room?id=49714559", origin: "https://jlive.jd.com" },
    postMessage: (message) => posted.push(message),
  });
  vm.runInContext("globalThis.window = globalThis;", context);
  vm.runInContext(`globalThis.WebSocket = ${FakeWebSocket.toString()};`, context);
  vm.runInContext(source, context);
  return { context, posted };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test("解析帧：chat_group_message 里的观众发言，取消息 id、昵称、内容、发言时刻", () => {
  const { context } = runPageScript();
  assert.deepEqual(plain(context.window.tclLiveDanmaku.parseComment(commentFrame(), 2000000)), {
    msgId: "msg-123", nick: "小明", content: "这个冰箱多大容量？", occurredAt: new Date(1734445800123).toISOString(),
  });
});

test("解析帧：消息 id 优先信封的 msgId，其次信封 id、body 的 msgId、body 的 id；都没有就合成一个稳定的", () => {
  const { context } = runPageScript();
  const { parseComment } = context.window.tclLiveDanmaku;
  assert.equal(parseComment(commentFrame({ id: "payload-id", msgId: "" }), 2000000).msgId, "payload-id");
  assert.equal(parseComment(commentFrame({ msgId: "", id: "", body: { type: "viewer_send_message", nickName: "小明", content: "x", msgId: "body-msg" } }), 2000000).msgId, "body-msg");
  const synthetic = parseComment(commentFrame({ msgId: "", id: "" }), 2000000);
  assert.ok(synthetic.msgId.startsWith("jd-"), synthetic.msgId);
  assert.equal(synthetic.msgId, parseComment(commentFrame({ msgId: "", id: "" }), 2000000).msgId);
});

test("解析帧：帧里没有发言时刻，就用收到帧的时刻", () => {
  const { context } = runPageScript();
  const parsed = context.window.tclLiveDanmaku.parseComment(commentFrame({ datetime: 0 }), 60000000);
  assert.equal(parsed.occurredAt, new Date(60000000).toISOString());
});

test("解析帧：不是观众发言、内容为空、不是弹幕帧、不是 JSON，都返回 null，不崩", () => {
  const { context } = runPageScript();
  const { parseComment } = context.window.tclLiveDanmaku;
  assert.equal(parseComment(commentFrame({ body: { type: "join_live_broadcast_summary", nickName: "小明", content: "进场" } }), 1), null);
  assert.equal(parseComment(commentFrame({ body: { type: "viewer_send_message", nickName: "小明", content: "" } }), 1), null);
  assert.equal(parseComment(JSON.stringify({ type: "other_frame", body: {} }), 1), null);
  assert.equal(parseComment("<html>登录已过期</html>", 1), null);
});

test("页面连主播弹幕 WS 收到观众发言帧：喊给插件；不是文本的帧跳过；帧数照记", () => {
  const page = runPageScript();
  const ws = new page.context.WebSocket(ANCHOR_WS);
  ws.emit("message", { data: commentFrame() });
  ws.emit("message", { data: { bytes: 1 } });
  assert.deepEqual(plain(page.posted), [{
    source: "tcl-live-plugin", type: "danmaku",
    msgId: "msg-123", nick: "小明", content: "这个冰箱多大容量？", occurredAt: new Date(1734445800123).toISOString(),
  }]);
  assert.deepEqual(plain(page.context.window.tclLiveDanmaku.stats.frames), 1);
  assert.deepEqual(plain(page.context.window.tclLiveDanmaku.stats.danmaku), 1);
  assert.ok(page.context.window.tclLiveDanmaku.stats.lastAt > 0);
});

test("没人发弹幕时通道上的统计/心跳帧也计帧数：frames 在涨就说明在抓", () => {
  const page = runPageScript();
  const ws = new page.context.WebSocket(ANCHOR_WS);
  ws.emit("message", { data: JSON.stringify({ type: "chat_group_message", body: { type: "join_live_broadcast_summary", joinUserNum: 3 } }) });
  ws.emit("message", { data: JSON.stringify({ type: "get_statistics_result" }) });
  assert.deepEqual(page.posted, []);
  assert.equal(page.context.window.tclLiveDanmaku.stats.frames, 2);
  assert.equal(page.context.window.tclLiveDanmaku.stats.danmaku, 0);
});

test("页面连的不是主播弹幕 WS：不收帧、不喊、不计数", () => {
  const page = runPageScript();
  const ws = new page.context.WebSocket(OTHER_WS);
  ws.emit("message", { data: commentFrame() });
  assert.deepEqual(page.posted, []);
  assert.equal(page.context.window.tclLiveDanmaku.stats.frames, 0);
});
