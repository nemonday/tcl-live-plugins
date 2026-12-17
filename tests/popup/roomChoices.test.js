// 面板：下拉选项怎么生成的测试
import test from "node:test";
import assert from "node:assert/strict";
import { roomChoices } from "../../jd-live-capture/popup/roomChoices.js";

const rooms = [{ id: 4810, name: "TCL电视" }, { id: 4812, name: "TCL空调" }];

test("下拉选项：第一项是占位，后面跟着每间房", () => {
  const choices = roomChoices({ ok: true, rooms });
  assert.deepEqual(choices, [
    { value: "", label: "请选择直播间", disabled: true },
    { value: "4810", label: "TCL电视", disabled: false },
    { value: "4812", label: "TCL空调", disabled: false },
  ]);
});

test("下拉选项：一间京东我品房都没有时，提示先去网页新建", () => {
  const choices = roomChoices({ ok: true, rooms: [] });
  assert.deepEqual(choices, [
    { value: "", label: "采集服务里还没有京东我品直播间，请先在网页的「直播间管理」里新建", disabled: true },
  ]);
});

test("下拉选项：取不到列表时，把原因放进下拉", () => {
  const choices = roomChoices({ ok: false, error: "连不上采集服务" });
  assert.deepEqual(choices, [
    { value: "", label: "房间列表加载失败：连不上采集服务", disabled: true },
  ]);
});
