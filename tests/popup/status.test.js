// 只读状态面板的数据整理测试：连不上 / 已连接时的展示

import test from "node:test";
import assert from "node:assert/strict";
import { describeHealth } from "../../jd-live-capture/popup/status.js";

test("连不上值守软件：显示未连接和本机地址提示", () => {
  const view = describeHealth(null);
  assert.equal(view.connected, false);
  assert.equal(view.badge, "未连接");
  assert.equal(view.badgeClass, "bad");
  assert.match(view.subtitle, /127\.0\.0\.1:18765/);
});

test("已连接：显示值守房间、绑定、页面、弹幕和最近事件", () => {
  const view = describeHealth({
    target: { initialized: true, room_name: "TCL京东自营旗舰店-电视", room_id: 22092 },
    binding: { status: "bound", room_id: 22092 },
    pages: { myroom: true, bigscreen: false },
    danmaku: { ws_connected: true, frames: 12 },
    last_events: { stream: "2026-12-29T03:00:00Z", comment: "2026-12-29T03:01:00Z" },
  });
  assert.equal(view.connected, true);
  assert.equal(view.badge, "已连接");
  assert.ok(view.lines.some(([label, value]) => label === "值守房间" && value === "TCL京东自营旗舰店-电视"));
  assert.ok(view.lines.some(([label, value]) => label === "绑定状态" && value === "已绑定"));
  assert.ok(view.lines.some(([label, value]) => label === "中控台页面" && value === "已打开"));
  assert.ok(view.lines.some(([label, value]) => label === "大屏页面" && value === "未打开"));
  assert.ok(view.lines.some(([label, value]) => label === "弹幕通道" && value.startsWith("已连接")));
  assert.ok(view.lines.some(([label, value]) => label === "最近事件" && value.includes("弹幕")));
});

test("绑定被占用/出错：直接显示原因", () => {
  const conflict = describeHealth({
    target: { initialized: true, room_name: "TCL京东自营旗舰店-电视", room_id: 22092 },
    binding: { status: "conflict", holder: "abcdef1234" },
    pages: {}, danmaku: {}, last_events: {},
  });
  assert.ok(conflict.lines.some(([label, value]) => label === "绑定状态" && value.includes("尾号 1234")));
  const error = describeHealth({
    target: { initialized: true, room_name: "房间", room_id: 1 },
    binding: { status: "error", error: "后端连不上" },
    pages: {}, danmaku: {}, last_events: {},
  });
  assert.ok(error.lines.some(([label, value]) => label === "绑定状态" && value.includes("后端连不上")));
});
