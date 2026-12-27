#!/usr/bin/env node
/**
 * release-web-build.js — 試玩版網頁（web-desktop）一鍵建置的實際邏輯。
 * 由 tools_node/release-web-build.ps1 轉呼叫（PowerShell 5.1 讀無 BOM 的中文會亂碼，所以中文邏輯放這裡）。
 *
 * 流程：取建置鎖 → 建分離工作樹 → npm ci --prefer-offline → 出包必跑測試（test:release）→ 複製 Spine（只複製）→
 *       分離啟動 Cocos CLI（輸出導向檔案）→ 以 index.html 判定完成 → 驗四檔 → 蓋章 → 複製到 play-<Tag> →
 *       釋放鎖 → 移除工作樹（不加 --force）。
 *
 * 用法：node tools_node/release-web-build.js --ref origin/master --tag 1207-a [--dry-run]
 * 選項：--platform web-desktop|web-mobile（預設 web-desktop） --owner --keep-worktree --timeout-minutes 40 --main-repo --worktree-root --build-root --creator --start-scene
 *
 * 安全約定：
 * - 建置鎖是目錄 <buildRoot>/.audit-build.lock（內含 owner.txt）。鎖已存在就停止，不改名、不覆寫。
 * - 只釋放自己取得的鎖，釋放方式是改名為 .audit-build.lock.released-<owner>-<tag>，不刪除。
 * - 工作樹不用 junction／symlink；Spine 只複製。
 * - Cocos 分離啟動、輸出導向檔案（經管線會 EPIPE）；退出碼 36 為成功但拿不到，以 index.html 存在為準。
 * - 逾時只停止自己啟動的 PID。移除工作樹只用 git worktree remove，不加 --force。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const DEFAULTS = {
  mainRepo: 'C:\\Users\\User\\3KLife',
  worktreeRoot: 'C:\\Users\\User\\worktrees',
  buildRoot: 'C:\\Users\\User\\3KLife-builds',
  creator: 'C:\\ProgramData\\cocos\\editors\\Creator\\3.8.8\\CocosCreator.exe',
  startScene: 'b2842d52-c92e-49e8-b7c8-09cf845dfa82',
  owner: 'ClaudeCode_claude-haiku-5-5',
  timeoutMinutes: 40,
  // 預設 web-desktop（公開版現況）；web-mobile 會輸出 ASTC，打包前套壓縮預設、打包後跑 ASTC 守衛
  platform: 'web-desktop',
};
const PLATFORMS = ['web-desktop', 'web-mobile'];
const WEB_FILES = ['index.html', 'favicon.ico', 'manifest.webmanifest', 'responsive-frame.js'];
const { checkWebBuildDir } = require('./web-build-guard.js');

function parseArgs(argv) {
  const opts = { dryRun: false, keepWorktree: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error(`${a} 缺少參數值`);
      return argv[++i];
    };
    switch (a) {
      case '--ref': opts.ref = next(); break;
      case '--tag': opts.tag = next(); break;
      case '--owner': opts.owner = next(); break;
      case '--main-repo': opts.mainRepo = next(); break;
      case '--worktree-root': opts.worktreeRoot = next(); break;
      case '--build-root': opts.buildRoot = next(); break;
      case '--creator': opts.creator = next(); break;
      case '--start-scene': opts.startScene = next(); break;
      case '--timeout-minutes': opts.timeoutMinutes = Number(next()); break;
      case '--platform': opts.platform = next(); break;
      case '--dry-run': opts.dryRun = true; break;
      case '--keep-worktree': opts.keepWorktree = true; break;
      default: throw new Error(`不認識的參數：${a}`);
    }
  }
  if (!opts.ref) throw new Error('缺少 --ref（例如 origin/master）');
  if (!opts.tag) throw new Error('缺少 --tag（例如 1207-a）');
  if (!/^[0-9A-Za-z._-]+$/.test(opts.tag)) throw new Error(`--tag 只能含英數與 ._-：${opts.tag}`);
  if (opts.platform !== undefined && !PLATFORMS.includes(opts.platform)) throw new Error(`--platform 只能是 ${PLATFORMS.join(' 或 ')}：${opts.platform}`);
  return { ...DEFAULTS, ...opts };
}

const log = (msg) => console.log(`[release-web-build] ${msg}`);
const ok = (msg) => console.log(`[完成] ${msg}`);
const dry = (msg) => console.log(`[乾跑] 將會執行：${msg}`);
const warn = (msg) => console.warn(`[警告] ${msg}`);
const fail = (msg) => { throw new Error(msg); };

function git(args, cwd) {
  const r = cp.spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

/** 執行外部指令，輸出寫入日誌檔；回傳退出碼 */
function runLogged(command, args, cwd, logFile, shell) {
  const fd = fs.openSync(logFile, 'w');
  try {
    const r = cp.spawnSync(command, args, { cwd, stdio: ['ignore', fd, fd], windowsHide: true, shell: !!shell });
    return r.status;
  } finally {
    fs.closeSync(fd);
  }
}

function resolveSha(ctx) {
  const r = git(['rev-parse', '--verify', `${ctx.ref}^{commit}`], ctx.mainRepo);
  if (r.status !== 0 || !r.out) fail(`找不到 git ref「${ctx.ref}」（請先 git fetch）。`);
  return r.out.split(/\r?\n/)[0].trim();
}

function acquireLock(ctx) {
  const lockDir = path.join(ctx.buildRoot, '.audit-build.lock');
  try {
    fs.mkdirSync(lockDir); // 目錄已存在會丟 EEXIST，可當搶鎖的原子操作
  } catch (e) {
    if (e.code === 'EEXIST') {
      let info = '';
      try { info = fs.readFileSync(path.join(lockDir, 'owner.txt'), 'utf8').trim(); } catch { /* 無 owner.txt */ }
      fail(`建置鎖已被佔用，已停止（不改動他人的鎖）。內容：${info || '(無 owner.txt)'}。等對方釋放後再跑。`);
    }
    throw e;
  }
  const text = `owner=${ctx.owner}\ntask=${ctx.tag}\nacquired=${new Date().toISOString()}\nbuild_pid=${process.pid}\n`;
  fs.writeFileSync(path.join(lockDir, 'owner.txt'), text, 'utf8');
  ctx.lockDir = lockDir;
  ok(`取得建置鎖：${lockDir}`);
}

function releaseLock(ctx) {
  if (!ctx.lockDir) return;
  let target = path.join(ctx.buildRoot, `.audit-build.lock.released-${ctx.owner}-${ctx.tag}`);
  if (fs.existsSync(target)) target += `-${Date.now()}`;
  try {
    fs.renameSync(ctx.lockDir, target);
    ok(`釋放建置鎖 → ${path.basename(target)}`);
  } catch (e) {
    warn(`釋放建置鎖失敗，請手動檢查 ${ctx.lockDir}：${e.message}`);
  }
  ctx.lockDir = null;
}

function addWorktree(ctx) {
  const wt = path.join(ctx.worktreeRoot, `web-build-${ctx.tag}`);
  if (fs.existsSync(wt)) fail(`工作樹路徑已存在：${wt}（腳本不覆寫，請先確認後手動清理）。`);
  const r = git(['worktree', 'add', '--detach', wt, ctx.sha], ctx.mainRepo);
  if (r.status !== 0) fail(`建立工作樹失敗：${r.out}`);
  ctx.worktree = wt;
  ok(`建立工作樹：${wt}（${ctx.sha}）`);
}

function installPackages(ctx) {
  const logFile = path.join(ctx.logDir, 'npm-ci.log');
  const code = runLogged('npm', ['ci', '--prefer-offline'], ctx.worktree, logFile, true);
  if (code !== 0) fail(`npm ci --prefer-offline 失敗（exit=${code}），詳見 ${logFile}`);
  ok('npm ci 完成');
}

/** 任何翻譯或內建中文還是「待寫」就不建置；用本腳本旁的檢查程式掃工作樹 */
function runPendingTextGate(ctx) {
  const logFile = path.join(ctx.logDir, 'pending-text.log');
  const code = runLogged('node', [path.join(__dirname, 'check-pending-text.js'), '--root', ctx.worktree], ctx.worktree, logFile, false);
  if (code !== 0) fail(`待寫文字檢查失敗（exit=${code}），詳見 ${logFile}`);
  ok('待寫文字檢查通過');
}

/** 出包必跑的流程測試；紅了就不建置 */
function runReleaseGate(ctx) {
  const logFile = path.join(ctx.logDir, 'release-gate.log');
  const code = runLogged('npm', ['run', 'test:release'], ctx.worktree, logFile, true);
  if (code !== 0) fail(`出包必跑測試失敗（exit=${code}），詳見 ${logFile}`);
  ok('出包必跑測試通過');
}

function checkWorktreeLinks(ctx) {
  const r = cp.spawnSync('node', ['tools_node/check-worktree-links.js'], { cwd: ctx.worktree, encoding: 'utf8', windowsHide: true });
  if (r.status === 0) { ok('工作樹連結檢查通過'); return; }
  const norm = (p) => p.replace(/\\/g, '/').toLowerCase();
  const lines = `${r.stdout || ''}`.split(/\r?\n/);
  const mine = lines.filter((l) => norm(l).includes(norm(ctx.worktree)));
  if (mine.length > 0) fail(`本工作樹有套件連結，已停止：\n${mine.join('\n')}`);
  warn(`其他工作樹有套件連結（不影響本次建置，請另行處理）：\n${lines.join('\n')}`);
}

function countSpineDirs(dir) {
  let n = 0;
  for (const a of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!a.isDirectory()) continue;
    for (const b of fs.readdirSync(path.join(dir, a.name), { withFileTypes: true })) {
      if (b.isDirectory()) n++;
    }
  }
  return n;
}

function copySpine(ctx) {
  const src = path.join(ctx.mainRepo, 'assets', 'resources', 'spine');
  const dst = path.join(ctx.worktree, 'assets', 'resources', 'spine');
  if (!fs.existsSync(src)) fail(`找不到 gitignore 的 Spine 來源：${src}`);
  fs.cpSync(src, dst, { recursive: true, dereference: false }); // 複製，不建立連結
  const srcCount = countSpineDirs(src);
  const dstCount = countSpineDirs(dst);
  if (dstCount !== srcCount) fail(`Spine 目錄數不符：來源 ${srcCount}、複製後 ${dstCount}。`);
  if (fs.lstatSync(dst).isSymbolicLink()) fail(`Spine 目的地是連結，已停止：${dst}`);
  ok(`複製 Spine 完成（${dstCount} 個目錄，來源僅複製、未連結）`);
}

/** web-mobile：打包前把全部圖（含剛複製進來、gitignore 的 Spine 頁圖）套 ASTC 6x6 預設 */
function applyAstcPresets(ctx) {
  const logFile = path.join(ctx.logDir, 'astc-presets.log');
  const code = runLogged('node', ['tools_node/astc-presets.js', '--write'], ctx.worktree, logFile, false);
  if (code !== 0) fail(`套用 ASTC 壓縮預設失敗（exit=${code}），詳見 ${logFile}`);
  ok('已套用 ASTC 壓縮預設（含 Spine 頁圖）');
}

/** web-mobile：成品每張圖都要有 .astc（例外名單除外），總大小超過 900MB 失敗 */
function guardAstcBuild(ctx) {
  const logFile = path.join(ctx.logDir, 'astc-build-guard.log');
  const code = runLogged('node', ['tools_node/astc-build-guard.js', '--dir', `build/${ctx.platform}`, '--root', '.'], ctx.worktree, logFile, false);
  if (code !== 0) fail(`ASTC 打包守衛未通過（exit=${code}），詳見 ${logFile}`);
  ok('ASTC 打包守衛通過');
}

/** 分離啟動 Cocos CLI，回傳 { child, exited: Promise<code> } */
function startCocos(ctx) {
  const buildLog = path.join(ctx.logDir, 'cocos-build.log');
  const buildErr = path.join(ctx.logDir, 'cocos-build.err');
  const out = fs.openSync(buildLog, 'w');
  const err = fs.openSync(buildErr, 'w');
  const opts = `platform=${ctx.platform};debug=false;buildPath=build;outputName=${ctx.platform};startScene=${ctx.startScene}`;
  const child = cp.spawn(ctx.creator, ['--project', ctx.worktree, '--build', opts, '--log-level', '2'], {
    detached: true,
    windowsHide: true,
    // 打包不需要 MCP TCP bridge；設 off 避免與使用者開著的編輯器搶 port 6400
    env: { ...process.env, COCOS_MCP_TCP_PORT: 'off' },
    stdio: ['ignore', out, err],
  });
  ctx.cocos = child;
  ok(`已分離啟動 Cocos CLI（PID=${child.pid}），輸出：${buildLog}`);
  return new Promise((resolve) => {
    child.on('error', (e) => resolve({ code: -1, error: e.message }));
    child.on('exit', (code) => resolve({ code }));
  });
}

async function waitCocos(ctx, exited) {
  const timer = setTimeout(() => {
    if (ctx.cocos && ctx.cocos.exitCode === null) {
      try { ctx.cocos.kill(); } catch { /* 已結束 */ }
      ctx.cocosTimedOut = true;
    }
  }, ctx.timeoutMinutes * 60 * 1000);
  const r = await exited;
  clearTimeout(timer);
  ctx.cocos = null;
  if (ctx.cocosTimedOut) fail(`Cocos 建置逾時（${ctx.timeoutMinutes} 分鐘），已停止自己啟動的程序。`);
  const index = path.join(ctx.worktree, 'build', ctx.platform, 'index.html');
  if (!fs.existsSync(index)) {
    fail(`Cocos 建置結束（exit=${r.code ?? r.error}）但找不到 index.html，請看 ${path.join(ctx.logDir, 'cocos-build.log')} 與 .err。`);
  }
  ok(`Cocos 建置結束（exit=${r.code}，以 index.html 判定成功）`);
}

/** web-mobile 引擎樣板沒有 favicon.ico（manifest 與 index.ejs 有引用），從 Creator 的 web-desktop 樣板補同一個檔 */
function ensureFavicon(ctx) {
  const dir = path.join(ctx.worktree, 'build', ctx.platform);
  const dst = path.join(dir, 'favicon.ico');
  if (fs.existsSync(dst)) return;
  const src = path.join(path.dirname(ctx.creator), 'resources', 'resources', '3d', 'engine', 'templates', 'web-desktop', 'favicon.ico');
  if (!fs.existsSync(src)) fail(`${ctx.platform} 成品缺 favicon.ico，Creator 樣板也找不到：${src}`);
  fs.copyFileSync(src, dst);
  ok('已補 favicon.ico（來自 Creator web-desktop 樣板）');
}

function verifyWebFiles(ctx) {
  const dir = path.join(ctx.worktree, 'build', ctx.platform);
  const missing = WEB_FILES.filter((f) => !fs.existsSync(path.join(dir, f)));
  if (missing.length) fail(`${ctx.platform} 缺檔：${missing.join(', ')}`);
  ok(`${ctx.platform} 驗檔通過（${WEB_FILES.join(' / ')}）`);
}

function guardWebBuild(ctx) {
  const dir = path.join(ctx.worktree, 'build', ctx.platform);
  const r = checkWebBuildDir(dir);
  if (!r.ok) fail(`打包後防呆未通過：\n- ${r.problems.join('\n- ')}`);
  ok('打包後防呆通過（樣板、responsive-frame.js、無寫死寬高）');
}

function stamp(ctx) {
  const id = ctx.sha.slice(0, 9);
  const logFile = path.join(ctx.logDir, 'stamp.log');
  const code = runLogged('node', ['tools_node/stamp-web-build.js', '--dir', `build/${ctx.platform}`, '--id', id], ctx.worktree, logFile, false);
  if (code !== 0) fail(`蓋章失敗（exit=${code}），詳見 ${logFile}`);
  ok(`蓋章完成（id=${id}）`);
  return id;
}

function publish(ctx) {
  const src = path.join(ctx.worktree, 'build', ctx.platform);
  const dst = path.join(ctx.buildRoot, `play-${ctx.tag}`);
  if (fs.existsSync(dst)) fail(`目的地已存在：${dst}（不覆寫，請換 --tag 或先手動處理）。`);
  fs.cpSync(src, dst, { recursive: true });
  let files = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { files++; bytes += fs.statSync(p).size; }
    }
  };
  walk(dst);
  const mb = (bytes / 1048576).toFixed(1);
  ok(`已複製到 ${dst}（${files} 檔，${mb} MB）`);
  return { dst, files, mb };
}

function removeWorktree(ctx) {
  if (!ctx.worktree) return;
  if (ctx.keepWorktree) { log(`保留工作樹：${ctx.worktree}`); return; }
  const r = git(['worktree', 'remove', ctx.worktree], ctx.mainRepo);
  if (r.status === 0) ok('已移除工作樹');
  else warn(`工作樹未移除（不加 --force）：${r.out}`);
}

function printPlan(ctx) {
  dry(`取建置鎖：mkdir ${path.join(ctx.buildRoot, '.audit-build.lock')}（已存在則停止）`);
  dry(`建工作樹：git -C ${ctx.mainRepo} worktree add --detach ${path.join(ctx.worktreeRoot, `web-build-${ctx.tag}`)} ${ctx.sha}`);
  dry('npm ci --prefer-offline（工作樹內）');
  dry('檢查工作樹套件連結：node tools_node/check-worktree-links.js');
  dry('待寫文字檢查：node tools_node/check-pending-text.js --root <工作樹>');
  dry('出包必跑測試：npm run test:release');
  dry(`複製 Spine：${path.join(ctx.mainRepo, 'assets\\resources\\spine')} → 工作樹（只複製，不連結）`);
  if (ctx.platform === 'web-mobile') dry('套 ASTC 壓縮預設：node tools_node/astc-presets.js --write（工作樹內，含 Spine 頁圖）');
  dry(`分離啟動 Cocos：${ctx.creator} --project <工作樹> --build "platform=${ctx.platform};...;startScene=${ctx.startScene}"，輸出導向檔案，逾時 ${ctx.timeoutMinutes} 分鐘`);
  dry(`驗 build\\${ctx.platform}：${WEB_FILES.join('、')}`);
  if (ctx.platform === 'web-mobile') dry(`ASTC 守衛：node tools_node/astc-build-guard.js --dir build/${ctx.platform}（缺 .astc 或超過 900MB 失敗）`);
  dry(`蓋章：node tools_node/stamp-web-build.js --dir build/${ctx.platform} --id ${ctx.sha.slice(0, 9)}`);
  dry(`複製到 ${path.join(ctx.buildRoot, `play-${ctx.tag}`)}`);
  dry(`釋放建置鎖：改名為 .audit-build.lock.released-${ctx.owner}-${ctx.tag}`);
  dry(ctx.keepWorktree ? '保留工作樹' : '移除工作樹：git worktree remove（不加 --force）');
}

async function main() {
  const ctx = parseArgs(process.argv.slice(2));
  ctx.sha = resolveSha(ctx);
  log(`Ref=${ctx.ref} → ${ctx.sha}，Tag=${ctx.tag}，Owner=${ctx.owner}，DryRun=${ctx.dryRun}`);

  if (ctx.dryRun) {
    if (fs.existsSync(path.join(ctx.buildRoot, '.audit-build.lock'))) {
      console.log('[乾跑] 注意：目前建置鎖已被佔用，正式執行會停止。');
    }
    printPlan(ctx);
    log('乾跑結束，未做任何變更。');
    return 0;
  }

  const started = Date.now();
  ctx.logDir = path.join(ctx.buildRoot, 'release-logs', `${ctx.tag}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  let result = null;
  let id = null;
  try {
    fs.mkdirSync(ctx.logDir, { recursive: true });
    acquireLock(ctx);
    addWorktree(ctx);
    installPackages(ctx);
    checkWorktreeLinks(ctx);
    runPendingTextGate(ctx);
    runReleaseGate(ctx);
    copySpine(ctx);
    if (ctx.platform === 'web-mobile') applyAstcPresets(ctx);
    const exited = startCocos(ctx);
    await waitCocos(ctx, exited);
    if (ctx.platform === 'web-mobile') ensureFavicon(ctx);
    verifyWebFiles(ctx);
    guardWebBuild(ctx);
    if (ctx.platform === 'web-mobile') guardAstcBuild(ctx);
    id = stamp(ctx);
    result = publish(ctx);
  } catch (e) {
    console.error(`[失敗] ${e.message}`);
    if (ctx.cocos && ctx.cocos.exitCode === null) {
      try { ctx.cocos.kill(); } catch { /* 已結束 */ }
      console.error(`已停止自己啟動的 Cocos 程序 PID=${ctx.cocos.pid}。`);
    }
    if (ctx.worktree) console.error(`工作樹保留供除錯：${ctx.worktree}（確認後可手動 git worktree remove）`);
    return 1;
  } finally {
    releaseLock(ctx);
  }

  removeWorktree(ctx);
  const mins = ((Date.now() - started) / 60000).toFixed(1);
  console.log('\n===== 建置摘要 =====');
  console.log(`Tag       : ${ctx.tag}（${ctx.platform}）`);
  console.log(`Ref / SHA : ${ctx.ref} / ${ctx.sha}`);
  console.log(`stamp id  : ${id}`);
  console.log(`輸出      : ${result.dst}（${result.files} 檔，${result.mb} MB）`);
  console.log(`記錄檔    : ${ctx.logDir}`);
  console.log(`耗時      : ${mins} 分鐘`);
  return 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => { console.error(`[失敗] ${e.message}`); process.exit(1); });
}
module.exports = { parseArgs };
