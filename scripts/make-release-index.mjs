// 本文件职责：把插件 zip 打包成 GitHub Release 用的 index.json（版本、文件名、大小、sha256）
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const zipPath = process.argv[2] || join(root, "release", "jd-live-capture.zip");
const outPath = process.argv[3] || join(root, "release", "index.json");
const manifest = JSON.parse(readFileSync(join(root, "jd-live-capture", "manifest.json"), "utf8"));
const sha256 = createHash("sha256").update(readFileSync(zipPath)).digest("hex");
const index = {
  plugins: [{
    key: "jd",
    label: "京东直播采集",
    platform: "京东",
    desc: "在京东直播后台页面读取运营接口，把数据交给本机值守软件。",
    why: "插件只负责采集，数据经本机值守软件转发；换直播间只动值守软件。",
    available: true,
    file: basename(zipPath),
    version: manifest.version,
    sizeKB: Math.round(statSync(zipPath).size / 1024),
    sha256,
  }],
};
writeFileSync(outPath, JSON.stringify(index, null, 2) + "\n");
console.log(`index.json -> ${outPath} (jd ${manifest.version}, sha256 ${sha256})`);
