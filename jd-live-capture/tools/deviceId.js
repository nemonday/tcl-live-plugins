// 设备码：这台电脑的这一份 Chrome 用户里，插件的唯一编号。存在抽屉里，删插件重装也不变
// 用途：生成一个新的设备码（12 位小写十六进制）；随机源由调用方传入，这里不碰浏览器
export function newDeviceId(randomValues) {
  const bytes = new Uint8Array(6);
  randomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
