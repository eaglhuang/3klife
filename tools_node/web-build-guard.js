#!/usr/bin/env node
/**
 * web-build-guard.js — 打包後防呆：網頁版 index.html 必須有開機樣板、必須引用 responsive-frame.js，
 * 且不能有寫死的寬高（Cocos 預設 1280x960 之類的 style／canvas 屬性／viewport 寬度）。
 *
 * 由 release-web-build.js（打包後）與 stamp-web-build.js（蓋章前）呼叫。
 * 缺任一項 → exit 1 並印出原因。
 *
 * 用法：node tools_node/web-build-guard.js --dir build/web-desktop
 */
'use strict';

const fs = require('fs');
const path = require('path');

const BACKDROP_ID = 'web-boot-backdrop';
const FRAME_SCRIPT = 'responsive-frame.js';

/** 寫死的 px 寬高：width／height 前面必須是分隔符（不是 max-／min-），數值接 px；%、vw、auto 不算 */
const FIXED_STYLE_RE = /(?:^|[;{\s"'])(?:width|height)\s*:\s*\d+(?:\.\d+)?px/i;
const FIXED_CANVAS_ATTR_RE = /<canvas\b[^>]*?\s(?:width|height)\s*=\s*["']?\d+/i;
const FIXED_VIEWPORT_RE = /<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*content\s*=\s*["'][^"']*\bwidth\s*=\s*\d+/i;

function styleBlocks(html) {
  const out = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function inlineStyles(html) {
  const out = [];
  const re = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

/**
 * 檢查 index.html 文字。回傳 { ok, problems }；problems 為中文原因清單。
 */
function checkWebBuildIndexHtml(html) {
  const text = String(html || '');
  const problems = [];

  if (!text.includes(BACKDROP_ID)) {
    problems.push(`缺少開機樣板 ${BACKDROP_ID}（index.html 沒有 id="${BACKDROP_ID}" 的元素）`);
  }
  if (!text.includes(FRAME_SCRIPT)) {
    problems.push(`缺少 ${FRAME_SCRIPT} 引用（index.html 沒有 <script src="${FRAME_SCRIPT}">）`);
  }

  const fixed = [];
  if (FIXED_VIEWPORT_RE.test(text)) fixed.push('viewport meta 寫死寬度');
  if (FIXED_CANVAS_ATTR_RE.test(text)) fixed.push('canvas 寫死 width／height 屬性');
  if (styleBlocks(text).some((css) => FIXED_STYLE_RE.test(css))) fixed.push('<style> 內寫死 px 寬高');
  if (inlineStyles(text).some((s) => FIXED_STYLE_RE.test(s))) fixed.push('style 屬性寫死 px 寬高');
  if (fixed.length) problems.push(`有寫死的寬高：${fixed.join('、')}（應由 responsive-frame.js 依視窗決定）`);

  return { ok: problems.length === 0, problems };
}

/** 讀 <dir>/index.html 並檢查；檔案不存在視為失敗 */
function checkWebBuildDir(dir) {
  const file = path.join(dir, 'index.html');
  if (!fs.existsSync(file)) return { ok: false, problems: [`找不到 ${file}`] };
  return checkWebBuildIndexHtml(fs.readFileSync(file, 'utf8'));
}

/** 不通過就拋錯（給腳本內呼叫用） */
function assertWebBuildGuard(dir) {
  const r = checkWebBuildDir(dir);
  if (!r.ok) throw new Error(`打包後防呆未通過：\n- ${r.problems.join('\n- ')}`);
  return r;
}

function main() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--dir');
  const dir = path.resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : 'build/web-desktop');
  const r = checkWebBuildDir(dir);
  if (!r.ok) {
    console.error(`[web-build-guard] 失敗（${dir}）：\n- ${r.problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`[web-build-guard] 通過：${dir}`);
}

if (require.main === module) main();
module.exports = { checkWebBuildIndexHtml, checkWebBuildDir, assertWebBuildGuard };
