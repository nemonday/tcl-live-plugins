// 绑定、强制绑定、解绑与定时报到（找回）的测试：用假的 chrome、假的抽屉页面存储、假的 fetch
import test from "node:test";
import assert from "node:assert/strict";
import { DEVICE_KEY } from "../../jd-live-capture/tools/drawer.js";
import { bindRoom, checkIn, unbindRoom } from "../../jd-live-capture/services/binding.js";

const baseUrl = "http://127.0.0.1:8000";

// 用途：假页面本地存储（抽屉真正存东西的地方）
const page = {};
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (key) => page[key] ?? null, setItem: (key, value) => { page[key] = String(value); } },
  configurable: true,
  writable: true,
});

// 用途：能打开抽屉页面的假 chrome，签名和真的一致。deviceInDrawer 是抽屉里已有的设备码，空串表示没有；settingsIn 是本机设置里已有的项
function chromeWithDrawer(deviceInDrawer, settingsIn = {}) {
  delete page[DEVICE_KEY];
  if (deviceInDrawer) page[DEVICE_KEY] = deviceInDrawer;
  const listeners = new Set();
  const settings = { ...settingsIn };
  let nextId = 0;
  const chrome = {
    settings,
    opened: [],
    storage: { local: { get: async (defaults) => ({ ...defaults, ...settings }), set: async (patch) => Object.assign(settings, patch) } },
    tabs: {
      onUpdated: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
      create: async ({ url, active }) => {
        const tab = { id: ++nextId, url, active };
        chrome.opened.push(tab);
        setTimeout(() => { for (const fn of listeners) fn(tab.id, { status: "complete" }); }, 0);
        return tab;
      },
      remove: async () => {},
    },
    scripting: { executeScript: async ({ func, args }) => [{ result: func(...args) }] },
  };
  return chrome;
}

// 用途：把全局 fetch 换成假的并记下每次请求体；不同路径按顺序给不同回应
function stubBackend(routes) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ path: new URL(url).pathname, body });
    const route = routes[new URL(url).pathname];
    const hit = route.calls.length < route.responses.length ? route.responses[route.calls.length] : route.responses.at(-1);
    route.calls.push(body);
    return { ok: hit[0] < 400, status: hit[0], json: async () => hit[1] };
  };
  return calls;
}

const boundResponse = [200, { code: 0, message: "success", data: { state: "bound", rooms: [{ id: 4810, name: "TCL电视", currentStatus: 0 }] } }];
const occupiedResponse = [409, { code: 23001, message: "这间直播间正由另一台设备采集", data: { roomId: 4810, roomName: "TCL电视", holderDeviceId: "e5f67890abcd" } }];
const unboundResponse = [200, { code: 0, message: "success", data: { state: "unbound", rooms: [] } }];
const reportRoute = (...responses) => ({ calls: [], responses });
const fixedRandom = (bytes) => bytes.fill(7);

test("绑定：第一次用时抽屉是空的，就生成一个设备码存进抽屉和本机设置，再用它向后端报到，成功后记下房间", async () => {
  const chrome = chromeWithDrawer("");
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom);
  assert.equal(result.ok, true);
  assert.deepEqual(result.settings, { environment: "local", liveRoomId: 4810, deviceId: "070707070707", rejected: "" });
  assert.equal(page[DEVICE_KEY], "070707070707");
  assert.deepEqual(calls, [{ path: "/api/plugin/report", body: { platform: "jd", device_id: "070707070707", plugin_version: "0.3.0", live_room_id: 4810, force: false } }]);
});

test("绑定：本机设置里已有设备码就直接用，不再打开抽屉", async () => {
  const chrome = chromeWithDrawer("e5f67890abcd", { deviceId: "a1b2c3d4e5f6" });
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom);
  assert.equal(chrome.opened.length, 0);
  assert.equal(calls[0].body.device_id, "a1b2c3d4e5f6");
});

test("绑定：本机设置里没有设备码（删除重装过），就沿用抽屉里的，不生成新的，并补记进本机设置", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom);
  assert.equal(page[DEVICE_KEY], "a1b2c3d4e5f6");
  assert.equal(calls[0].body.device_id, "a1b2c3d4e5f6");
  assert.equal(result.settings.deviceId, "a1b2c3d4e5f6");
});

test("绑定：直播间被别的电脑占着，原样告诉面板，不记进本机设置", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  stubBackend({ "/api/plugin/report": reportRoute(occupiedResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.data.holderDeviceId, "e5f67890abcd");
  assert.equal(chrome.settings.liveRoomId, undefined);
});

test("强制绑定：报到带 force 为真，成功后同样记下房间", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom, true);
  assert.equal(calls[0].body.force, true);
  assert.equal(result.settings.liveRoomId, 4810);
});

test("绑定：抽屉打不开就不向后端报到", async () => {
  const chrome = chromeWithDrawer("");
  chrome.tabs.create = async () => { throw new Error("No window"); };
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.3.0", fixedRandom);
  assert.equal(result.ok, false);
  assert.match(result.error, /打不开采集服务的页面/);
  assert.equal(calls.length, 0);
});

test("解绑：向后端报「我不绑了」，成功后清掉本机设置里的房间，设备码留着", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  const calls = stubBackend({ "/api/plugin/unbind": reportRoute(unboundResponse) });
  const result = await unbindRoom(chrome, baseUrl, 4810, fixedRandom);
  assert.deepEqual(result, { ok: true, settings: { environment: "local", liveRoomId: null, deviceId: "a1b2c3d4e5f6", rejected: "" } });
  assert.deepEqual(calls, [{ path: "/api/plugin/unbind", body: { platform: "jd", device_id: "a1b2c3d4e5f6", live_room_id: 4810 } }]);
  assert.equal(page[DEVICE_KEY], "a1b2c3d4e5f6");
});

test("解绑：后端说这间已经是别的设备在管（本机早被接手），本机照清", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  stubBackend({ "/api/plugin/unbind": reportRoute(occupiedResponse) });
  const result = await unbindRoom(chrome, baseUrl, 4810, fixedRandom);
  assert.equal(result.ok, true);
  assert.equal(result.settings.liveRoomId, null);
});

test("解绑：后端连不上就不清本机设置，把原因告诉面板", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await unbindRoom(chrome, baseUrl, 4810, fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.liveRoomId, 4810);
});

test("报到：本机没绑定，而这台设备在后端恰好负责一间，就自动绑上", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  const calls = stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await checkIn(chrome, baseUrl, "0.3.0", fixedRandom);
  assert.deepEqual(result, { ok: true, rooms: [{ id: 4810, name: "TCL电视", currentStatus: 0 }], settings: { environment: "local", liveRoomId: 4810, deviceId: "a1b2c3d4e5f6", rejected: "" } });
  assert.deepEqual(calls, [{ path: "/api/plugin/report", body: { platform: "jd", device_id: "a1b2c3d4e5f6", plugin_version: "0.3.0", live_room_id: null, force: false } }]);
});

test("报到：本机没绑定，后端也没有负责的直播间，就什么都不动，等运营自己选", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  stubBackend({ "/api/plugin/report": reportRoute(unboundResponse) });
  const result = await checkIn(chrome, baseUrl, "0.3.0", fixedRandom);
  assert.deepEqual(result, { ok: true, rooms: [], settings: null });
  assert.equal(chrome.settings.liveRoomId, undefined);
});

test("报到：这台设备在后端负责不止一间，分不清该绑哪间，就不自动绑", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6");
  stubBackend({ "/api/plugin/report": reportRoute([200, { code: 0, message: "success", data: { state: "bound", rooms: [{ id: 4810, name: "TCL电视" }, { id: 4812, name: "TCL空调" }] } }]) });
  const result = await checkIn(chrome, baseUrl, "0.3.0", fixedRandom);
  assert.deepEqual(result, { ok: true, rooms: [{ id: 4810, name: "TCL电视" }, { id: 4812, name: "TCL空调" }], settings: null });
  assert.equal(chrome.settings.liveRoomId, undefined);
});

test("报到：本机绑着，后端说本机已不负责任何直播间（被接手），记下停止上报的原因", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  const calls = stubBackend({ "/api/plugin/report": reportRoute(unboundResponse) });
  const result = await checkIn(chrome, baseUrl, "0.4.0", fixedRandom);
  assert.equal(result.ok, true);
  assert.match(result.settings.rejected, /已被其他电脑接管/);
  assert.equal(result.settings.liveRoomId, 4810);
  assert.equal(calls[0].body.live_room_id, null);
});

test("报到：本机绑着且后端把房间带回来，保持绑定并清掉之前记下的停止原因", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, rejected: "已被其他电脑接管" });
  stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await checkIn(chrome, baseUrl, "0.4.0", fixedRandom);
  assert.equal(result.settings.liveRoomId, 4810);
  assert.equal(result.settings.rejected, "");
});

test("报到：后端连不上，本机设置一个字不动，下次再报", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810 });
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  const result = await checkIn(chrome, baseUrl, "0.4.0", fixedRandom);
  assert.equal(result.ok, false);
  assert.equal(chrome.settings.liveRoomId, 4810);
  assert.equal(chrome.settings.rejected, undefined);
});

test("绑定成功：清掉之前被后端拒绝的原因，恢复上报", async () => {
  const chrome = chromeWithDrawer("a1b2c3d4e5f6", { deviceId: "a1b2c3d4e5f6", liveRoomId: 4810, rejected: "这间直播间现在由另一台设备负责" });
  stubBackend({ "/api/plugin/report": reportRoute(boundResponse) });
  const result = await bindRoom(chrome, baseUrl, 4810, "0.4.0", fixedRandom, true);
  assert.equal(result.settings.rejected, "");
});
