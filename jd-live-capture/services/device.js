// 拿设备码：本机设置里有就用；没有（刚装上或删除重装过）就去抽屉里读，抽屉也没有才生成一个存进去。绑定和上报播放地址都用它
import { newDeviceId } from "../tools/deviceId.js";
import { readDeviceId, writeDeviceId } from "../tools/drawer.js";
import { loadSettings, saveSettings } from "../tools/settings.js";

// 用途：确保这台电脑有设备码，返回 { ok: true, value: 设备码 }；打不开抽屉时原样返回失败
export async function ensureDeviceId(chrome, baseUrl, randomValues) {
  const settings = await loadSettings(chrome.storage.local);
  if (settings.deviceId) return { ok: true, value: settings.deviceId };
  const read = await readDeviceId(chrome, baseUrl);
  if (!read.ok) return read;
  const deviceId = read.value || newDeviceId(randomValues);
  if (!read.value) {
    const written = await writeDeviceId(chrome, baseUrl, deviceId);
    if (!written.ok) return written;
  }
  await saveSettings(chrome.storage.local, { deviceId });
  return { ok: true, value: deviceId };
}
