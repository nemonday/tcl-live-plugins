// 向采集服务取房间列表，筛出京东我品的直播间，供面板选择
// 用途：取房间列表；失败时返回 ok=false 和人话原因，不抛异常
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

// 用途：把取列表的结果变成下拉选项；占位项和提示项不可选
export function roomChoices(result) {
  if (!result.ok) return [{ value: "", label: `房间列表加载失败：${result.error}`, disabled: true }];
  if (!result.rooms.length) {
    return [{ value: "", label: "采集服务里还没有京东我品直播间，请先在网页的「直播间管理」里新建", disabled: true }];
  }
  return [
    { value: "", label: "请选择直播间", disabled: true },
    ...result.rooms.map((room) => ({ value: String(room.id), label: room.name, disabled: false })),
  ];
}
