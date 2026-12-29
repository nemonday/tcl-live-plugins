// 清单文件的守卫测试：引用的文件都在、只申请本机值守软件和京东页面的访问权限
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LOCAL_CAPTURE_URL } from "../jd-live-capture/backend/local.js";

const pluginDir = fileURLToPath(new URL("../jd-live-capture/", import.meta.url));
const manifest = JSON.parse(readFileSync(`${pluginDir}manifest.json`, "utf8"));

test("清单：后台脚本、图标都存在", () => {
  assert.ok(existsSync(pluginDir + manifest.background.service_worker));
  for (const icon of Object.values(manifest.icons)) assert.ok(existsSync(pluginDir + icon));
  for (const icon of Object.values(manifest.action.default_icon)) assert.ok(existsSync(pluginDir + icon));
});

test("清单：每个脚本 import 的文件都存在", () => {
  const scripts = readdirSync(pluginDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
  assert.ok(scripts.length >= 4, `只找到 ${scripts.length} 个脚本，遍历可能没生效`);
  for (const script of scripts) {
    for (const [, specifier] of readFileSync(pluginDir + script, "utf8").matchAll(/from "(\.{1,2}\/[^"]+)"/g)) {
      const target = fileURLToPath(new URL(specifier, pathToFileURL(pluginDir + script)));
      assert.ok(existsSync(target), `${script} 引用的 ${specifier} 不存在`);
    }
  }
});

test("清单：只申请本机值守软件和京东页面的访问权限", () => {
  assert.deepEqual([...manifest.host_permissions].sort(), ["http://127.0.0.1:18765/*", "https://jlive.jd.com/*"].sort());
  assert.equal(new URL(LOCAL_CAPTURE_URL).origin, "http://127.0.0.1:18765");
});

test("清单：登记的页面脚本都存在，各自只放进说好的京东页面，而且这些网站都申请过访问权限", () => {
  const expectedMatches = {
    "jd-page/page-hook.js": ["https://jlive.jd.com/my/room*"],
    "jd-page/danmaku-hook.js": ["https://jlive.jd.com/my/room*"],
    "jd-page/overview-hook.js": ["https://jlive.jd.com/bigScreen*"],
    "jd-page/page-bridge.js": ["https://jlive.jd.com/my/room*", "https://jlive.jd.com/bigScreen*"],
  };
  for (const entry of manifest.content_scripts) {
    for (const file of entry.js) assert.ok(existsSync(pluginDir + file), `${file} 不存在`);
    assert.deepEqual(entry.matches, expectedMatches[entry.js[0]], `${entry.js[0]} 的页面范围不对`);
    for (const pattern of entry.matches) {
      assert.ok(manifest.host_permissions.includes(`${new URL(pattern).origin}/*`), `${pattern} 的网站没在 host_permissions 里`);
    }
  }
});

test("清单：绑定/设备/存储/闹钟这层妥协都退役了（没有存储权限、没有旧服务目录）", () => {
  assert.equal(manifest.permissions, undefined);
  assert.equal(existsSync(pluginDir + "services"), false);
  assert.equal(existsSync(pluginDir + "tools"), false);
});

test("清单：保留只读状态面板（点插件图标能看连接/采集状态）", () => {
  assert.equal(manifest.action.default_popup, "popup/popup.html");
  for (const file of ["popup/popup.html", "popup/popup.css", "popup/popup.js", "popup/status.js"]) {
    assert.ok(existsSync(pluginDir + file), `${file} 不存在`);
  }
});

test("清单：版本号守卫是 0.8.2（发新版本只在 manifest.json 改这一处）", () => {
  assert.equal(manifest.version, "0.8.2");
});
