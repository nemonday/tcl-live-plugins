// 面板用：把「取房间列表的结果」变成下拉里的选项
// 用途：占位项和提示项不可选，只有真房间能选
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
