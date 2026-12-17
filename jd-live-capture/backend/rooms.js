// 和后端打交道：房间列表接口
// 用途：取京东我品的房间；失败时返回 ok=false 和人话原因，不抛异常
export async function fetchOwnRooms(baseUrl) {
  try {
    const response = await fetch(`${baseUrl}/api/live-screen/rooms`);
    if (!response.ok) return { ok: false, error: `采集服务返回 HTTP ${response.status}` };
    const body = await response.json();
    if (body.code !== 0) return { ok: false, error: body.message };
    return { ok: true, rooms: body.data.rooms.filter((room) => room.platform === "jd" && room.kind === "own") };
  } catch (error) {
    return { ok: false, error: `连不上采集服务（${baseUrl}），请确认后端已经启动` };
  }
}
