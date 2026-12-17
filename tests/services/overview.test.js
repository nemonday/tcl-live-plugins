// 大盘数据的测试：大屏页每次返回攒进当前这一分钟，跨分钟时把上一分钟打包报给后端
import test from "node:test";
import assert from "node:assert/strict";

const baseUrl = "http://127.0.0.1:8000";

let caseNo = 0;
// 用途：每个用例拿一份全新的模块——攒分钟的状态在模块里，不隔离开会串用例
async function freshOverview() {
  caseNo += 1;
  return import(`../../jd-live-capture/services/overview.js?case=${caseNo}`);
}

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

const accepted = [200, { code: 0, message: "success", data: { roomId: 4810 } }];
const takenOver = [409, { code: 23001, message: "这间直播间现在由另一台设备负责，本机不能报它的大盘数据", data: {} }];
const fixedRandom = (bytes) => bytes.fill(7);

test("攒分钟：同一分钟里核心和近5分钟都只攒着，不报", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "last5m", { uv: "18" }, fixedRandom, 61000);
  assert.equal(calls.length, 0);
});

test("攒分钟：同一分钟里后到的值覆盖先到的（京东约每 5 秒给一次，最后看到的就是末值）", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted]);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 101 }, fixedRandom, 61000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 201 }, fixedRandom, 120000);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.metrics, { core: { uv: 101 }, last5m: {} });
});

test("跨分钟：把上一分钟两块数据合并成一行报出去，再开始攒新的一分钟", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([accepted, accepted]);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "last5m", { uv: "18" }, fixedRandom, 61000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 200 }, fixedRandom, 120000);
  await recordOverviewPart(chrome, baseUrl, "last5m", { uv: "20" }, fixedRandom, 121000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 300 }, fixedRandom, 180000);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body, {
    device_id: "a1b2c3d4e5f6", live_room_id: 4810,
    minute_ts: new Date(60000).toISOString(),
    metrics: { core: { uv: 100 }, last5m: { uv: "18" } },
  });
  assert.deepEqual(calls[1].body.metrics, { core: { uv: 200 }, last5m: { uv: "20" } });
  assert.equal(calls[1].body.minute_ts, new Date(120000).toISOString());
});

test("上报：本机没绑房间，跨分钟也不报", async () => {
  const { recordOverviewPart } = await freshOverview();
  const calls = stubBackend([accepted]);
  await recordOverviewPart(chromeWith(), baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chromeWith(), baseUrl, "core", { uv: 200 }, fixedRandom, 120000);
  assert.equal(calls.length, 0);
});

test("上报：被后端拒绝过（被接手、房间被删），跨分钟不再报", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810, rejected: "已被其他电脑接管" });
  const calls = stubBackend([accepted]);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 200 }, fixedRandom, 120000);
  assert.equal(calls.length, 0);
});

test("上报：后端说这间房归别的设备了（409），记下原因，之后不再上报", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = stubBackend([takenOver, accepted]);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 200 }, fixedRandom, 120000);
  assert.equal(calls.length, 1);
  assert.equal(chrome.settings.rejected, "这间直播间现在由另一台设备负责，本机不能报它的大盘数据");
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 300 }, fixedRandom, 180000);
  assert.equal(calls.length, 1);
});

test("上报：只是连不上后端，丢那一分钟、不记原因，下一分钟照常报", async () => {
  const { recordOverviewPart } = await freshOverview();
  const chrome = chromeWith({ liveRoomId: 4810 });
  const calls = [];
  let first = true;
  globalThis.fetch = async (url, init) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    if (first) { first = false; throw new TypeError("fetch failed"); }
    return { ok: true, status: 200, json: async () => accepted[1] };
  };
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 100 }, fixedRandom, 60000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 200 }, fixedRandom, 120000);
  await recordOverviewPart(chrome, baseUrl, "core", { uv: 300 }, fixedRandom, 180000);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body.metrics, { core: { uv: 200 }, last5m: {} });
  assert.equal(chrome.settings.rejected, undefined);
});
