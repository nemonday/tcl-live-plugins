// 和后端打交道：房间列表接口的测试
import test from "node:test";
import assert from "node:assert/strict";
import { fetchOwnRooms } from "../../jd-live-capture/backend/rooms.js";

const baseUrl = "http://127.0.0.1:8000";
const rooms = [
  { id: 4803, name: "美的空调官方旗舰店-空调", platform: "taobao", kind: "rival" },
  { id: 4810, name: "TCL电视", platform: "jd", kind: "own" },
  { id: 4811, name: "海信电视", platform: "jd", kind: "rival" },
  { id: 4812, name: "TCL空调", platform: "jd", kind: "own" },
];

// 用途：把全局 fetch 换成假的，返回指定的状态码和响应体，并记下请求地址
function stubFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return { ok: status < 400, status, json: async () => body };
  };
  return calls;
}

test("取房间：请求房间列表接口，只留京东我品", async () => {
  const calls = stubFetch(200, { code: 0, message: "success", data: { rooms } });
  const result = await fetchOwnRooms(baseUrl);
  assert.equal(calls[0], `${baseUrl}/api/live-screen/rooms`);
  assert.deepEqual(result, { ok: true, rooms: [rooms[1], rooms[3]] });
});

test("取房间：采集服务返回错误码时，带上服务端给的原因", async () => {
  stubFetch(200, { code: 10500, message: "查询暂时失败", data: null });
  const result = await fetchOwnRooms(baseUrl);
  assert.deepEqual(result, { ok: false, error: "查询暂时失败" });
});

test("取房间：HTTP 不成功时报出状态码", async () => {
  stubFetch(500, {});
  const result = await fetchOwnRooms(baseUrl);
  assert.deepEqual(result, { ok: false, error: "采集服务返回 HTTP 500" });
});

test("取房间：连不上时说人话，不抛异常", async () => {
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await fetchOwnRooms(baseUrl);
  assert.equal(result.ok, false);
  assert.match(result.error, /连不上采集服务/);
});
