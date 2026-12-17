// 设备码生成的测试
import test from "node:test";
import assert from "node:assert/strict";
import { newDeviceId } from "../../jd-live-capture/tools/deviceId.js";

test("设备码：按随机源给的字节生成 12 位小写十六进制", () => {
  assert.equal(newDeviceId((bytes) => bytes.fill(7)), "070707070707");
  assert.equal(newDeviceId((bytes) => [255, 0, 16, 171, 202, 15].forEach((byte, index) => { bytes[index] = byte; })), "ff0010abca0f");
});

test("设备码：用浏览器的随机源生成时，格式正确且两次不一样", () => {
  const first = newDeviceId((bytes) => crypto.getRandomValues(bytes));
  const second = newDeviceId((bytes) => crypto.getRandomValues(bytes));
  assert.match(first, /^[0-9a-f]{12}$/);
  assert.notEqual(first, second);
});
