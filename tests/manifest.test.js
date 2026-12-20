// 清单文件的守卫测试：引用的文件都在、申请的主机和采集服务对得上
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENVIRONMENTS } from "../jd-live-capture/tools/environments.js";

const pluginDir = fileURLToPath(new URL("../jd-live-capture/", import.meta.url));
const manifest = JSON.parse(readFileSync(`${pluginDir}manifest.json`, "utf8"));

test("清单：后台脚本、面板页面、图标都存在", () => {
  assert.ok(existsSync(pluginDir + manifest.background.service_worker));
  assert.ok(existsSync(pluginDir + manifest.action.default_popup));
  for (const icon of Object.values(manifest.icons)) assert.ok(existsSync(pluginDir + icon));
  for (const icon of Object.values(manifest.action.default_icon)) assert.ok(existsSync(pluginDir + icon));
});

test("清单：每个脚本 import 的文件都存在", () => {
  const scripts = readdirSync(pluginDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
  assert.ok(scripts.length >= 4, `只找到 ${scripts.length} 个脚本，遍历可能没生效`);
  for (const script of scripts) {
    for (const [, specifier] of readFileSync(pluginDir + script, "utf8").matchAll(/from "(\.{1,2}\/[^"]+)"/g)) {
      const target = new URL(specifier, `file://${pluginDir}${script}`).pathname;
      assert.ok(existsSync(target), `${script} 引用的 ${specifier} 不存在`);
    }
  }
});

test("清单：每个采集服务的地址都已申请访问权限，否则面板连不上", () => {
  for (const { baseUrl } of Object.values(ENVIRONMENTS)) {
    assert.ok(manifest.host_permissions.includes(`${new URL(baseUrl).origin}/*`), `${baseUrl} 不在 host_permissions 里`);
  }
});

test("清单：登记的页面脚本都存在，各自只放进说好的京东页面，而且这些网站都申请过访问权限", () => {
  // 每个页面脚本该匹配的页面：中控台页的钩子只放中控台、大屏页的钩子只放大屏，桥接脚本两个页面都要放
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
test("清单：定时报版本的闹钟权限已申请", () => {
  assert.ok(manifest.permissions.includes("alarms"), "alarms 权限缺失，定时报到跑不起来");
});
test("清单：版本号守卫是 0.7.7（发新版本只在 manifest.json 改这一处）", () => {
  assert.equal(manifest.version, "0.7.7");
});
