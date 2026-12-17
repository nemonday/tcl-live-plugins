// 本机设置：选了哪个采集服务、负责哪间直播间，存在插件的本地存储里
const DEFAULTS = { environment: "local", liveRoomId: null };

// 用途：读出本机设置，没存过的项用默认值
export async function loadSettings(storage) {
  return storage.get(DEFAULTS);
}

// 用途：保存改动并返回存完后的完整设置；换了采集服务就清掉已选房间，因为房间属于原来那个服务
export async function saveSettings(storage, changes) {
  const current = await storage.get(DEFAULTS);
  const environmentChanged = changes.environment !== undefined && changes.environment !== current.environment;
  await storage.set(environmentChanged && changes.liveRoomId === undefined ? { ...changes, liveRoomId: null } : changes);
  return storage.get(DEFAULTS);
}
