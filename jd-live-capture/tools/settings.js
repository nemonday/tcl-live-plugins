// 本机设置：选了哪个采集服务、负责哪间直播间、这台设备的设备码、上一次被后端拒绝的原因（空表示正常），存在插件的本地存储里。
// 设备码的正本在抽屉里（见 tools/drawer.js），这里留一份，是为了不用每次都开抽屉页面去读
const DEFAULTS = { environment: "local", liveRoomId: null, deviceId: "", rejected: "" };

// 用途：读出本机设置，没存过的项用默认值
export async function loadSettings(storage) {
  return storage.get(DEFAULTS);
}

// 用途：保存改动并返回存完后的完整设置。换了采集服务就清掉已选房间、设备码和被拒绝的原因，因为它们属于原来那个服务；调用方明确给了的不覆盖
export async function saveSettings(storage, changes) {
  const current = await storage.get(DEFAULTS);
  const environmentChanged = changes.environment !== undefined && changes.environment !== current.environment;
  await storage.set({ ...(environmentChanged ? { liveRoomId: null, deviceId: "", rejected: "" } : {}), ...changes });
  return storage.get(DEFAULTS);
}
