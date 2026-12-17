// 本机设置读写的测试
import test from "node:test";
import assert from "node:assert/strict";
import { loadSettings, saveSettings } from "../../jd-live-capture/tools/settings.js";

// 用途：造一个和 chrome.storage.local 行为一致的假存储
function fakeStorage() {
  const data = {};
  return {
    data,
    get: async (defaults) => ({ ...defaults, ...data }),
    set: async (patch) => Object.assign(data, patch),
  };
}

test("读设置：什么都没存过时，用默认值", async () => {
  assert.deepEqual(await loadSettings(fakeStorage()), { environment: "local", liveRoomId: null, deviceId: "", rejected: "" });
});

test("存设置：存了什么读出来就是什么，并返回存完后的完整设置", async () => {
  const storage = fakeStorage();
  const saved = await saveSettings(storage, { liveRoomId: 4810, deviceId: "a1b2c3d4e5f6" });
  assert.deepEqual(saved, { environment: "local", liveRoomId: 4810, deviceId: "a1b2c3d4e5f6", rejected: "" });
  assert.deepEqual(await loadSettings(storage), { environment: "local", liveRoomId: 4810, deviceId: "a1b2c3d4e5f6", rejected: "" });
});

test("存设置：换采集服务会清掉已选房间和设备码，因为它们都属于原来那个服务", async () => {
  const storage = fakeStorage();
  await saveSettings(storage, { liveRoomId: 4810, deviceId: "a1b2c3d4e5f6" });
  const saved = await saveSettings(storage, { environment: "online" });
  assert.deepEqual(saved, { environment: "online", liveRoomId: null, deviceId: "", rejected: "" });
});

test("存设置：没换采集服务时，已选房间保留", async () => {
  const storage = fakeStorage();
  await saveSettings(storage, { environment: "online", liveRoomId: 4810 });
  const saved = await saveSettings(storage, { environment: "online" });
  assert.deepEqual(saved, { environment: "online", liveRoomId: 4810, deviceId: "", rejected: "" });
});

test("存设置：换采集服务会清掉被后端拒绝的原因", async () => {
  const storage = fakeStorage();
  await saveSettings(storage, { liveRoomId: 4810, deviceId: "a1b2c3d4e5f6", rejected: "直播间不存在" });
  const saved = await saveSettings(storage, { environment: "online" });
  assert.deepEqual(saved, { environment: "online", liveRoomId: null, deviceId: "", rejected: "" });
});
