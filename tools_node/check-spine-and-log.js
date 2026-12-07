#!/usr/bin/env node
'use strict';

/**
 * check-spine-and-log.js — 唯讀檢查 Cocos runtime log 與 Spine JSON／atlas。
 *
 * 用法：
 *   node tools_node/check-spine-and-log.js --log <project.log> --spine <a.json|a.atlas> [--spine ...] [--out <report.md>]
 *
 * 結束碼：
 *   0  全部 PASS
 *   1  有內容 FAIL（log 錯誤、JSON 結構、引用、時間軸、資產關聯）
 *   2  輸入錯誤（缺參數、檔案不存在、無法讀取、格式不支援）
 *
 * 唯讀：不修改任何來源資產；只在 --out 指定的路徑寫入報告。
 * 不支援二進位 .skel，請先由 Spine 匯出 JSON。
 */

const fs = require('node:fs');
const path = require('node:path');

const EXIT = { PASS: 0, FAIL: 1, INPUT: 2 };

const USAGE = [
  '用法：node tools_node/check-spine-and-log.js --log <project.log> --spine <a.json|a.atlas> [--spine ...] [--out <report.md>]',
  '結束碼：0 全部 PASS；1 有內容 FAIL；2 輸入錯誤',
  '',
].join('\n');

const LOG_CHECKS = [
  { id: 'L1', name: 'log 可讀取且非空' },
  { id: 'L2', name: '無「缺檔」錯誤' },
  { id: 'L3', name: '無「載入失敗」錯誤' },
  { id: 'L4', name: '無「節點／元件」錯誤' },
  { id: 'L5', name: '無「Spine runtime」錯誤' },
  { id: 'L6', name: '無其他 ERROR 訊息' },
  { id: 'L7', name: '警告（WARN）數量（僅統計，不判定）' },
];

const JSON_CHECKS = [
  { id: 'J1', name: 'JSON 可解析' },
  { id: 'J2', name: '骨架與動畫欄位存在（bones／slots／skins／animations）' },
  { id: 'J3', name: '骨骼與 slot 引用可解析（parent、slot.bone、動畫目標）' },
  { id: 'J4', name: 'skin／attachment 引用可解析（slot 名、setup attachment、動畫 attachment）' },
  { id: 'J5', name: '時間軸數值有限且非負、time 遞增' },
];

const ASSET_CHECKS = [
  { id: 'A1', name: 'JSON 關聯的同名 atlas 存在（大小寫精確）' },
  { id: 'A2', name: 'attachment 的 region 皆可在 atlas 解析' },
];

const ATLAS_CHECKS = [
  { id: 'T1', name: 'atlas 可解析（page、size、region）' },
  { id: 'T2', name: 'atlas 的 texture 存在（大小寫與副檔名精確）' },
];

// 分類順序：缺檔 → 載入失敗 → Spine runtime → 節點／元件 → 其他。
const LOG_CATEGORIES = [
  { check: 'L2', re: /ENOENT|not found|no such file|does not exist|Could not find|missing (?:file|asset)|找不到|\b404\b/i },
  { check: 'L3', re: /fail(?:ed|ure)? to load|load(?:ing)? fail|failed to deserialize|無法載入/i },
  { check: 'L5', re: /\bspine\b|skeleton|\batlas\b|attachment/i },
  { check: 'L4', re: /getComponent|Cannot (?:read|set) propert|of (?:null|undefined)|\bnode\b|\bcomponent\b|destroyed/i },
];

const ERROR_RE = /\[ERROR\]|\[ERR\]|\bERROR\b|\bUncaught\b|\b(?:Type|Reference|Range|Syntax|URI)?Error\b:?|\bException\b|\bfailed to load\b/;
const WARN_RE = /\[WARN(?:ING)?\]|\bWARN(?:ING)?\b|\bWarning:/;
const STACK_RE = /^\s+at\s+\S/;
const REGION_TYPES = new Set(['region', 'mesh', 'linkedmesh']);

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function esc(s) {
  return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/* ---------- 檔案與大小寫精確比對 ---------- */

/**
 * 在 baseDir 下精確解析相對檔名（每一段都比對 readdir 結果，避免 Windows 不分大小寫的誤判）。
 * 回傳 state: exact | case | ext | missing。
 */
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

/**
 * extAllow：副檔名錯配只在此清單內的同 stem 檔案中判定（例如 texture 只看圖片、atlas 只看 .atlas），
 * 避免把 hero.json 誤判成 hero.atlas 的副檔名錯配。
 */
function resolveExact(baseDir, rel, extAllow = IMAGE_EXTS.concat(['.atlas'])) {
  const segs = String(rel).split(/[\\/]+/).filter(Boolean);
  if (segs.length === 0) return { state: 'missing', actual: null };
  let cur = baseDir;
  const actual = [];
  for (const seg of segs) {
    let entries;
    try {
      entries = fs.readdirSync(cur);
    } catch {
      return { state: 'missing', actual: null };
    }
    if (entries.includes(seg)) {
      actual.push(seg);
      cur = path.join(cur, seg);
      continue;
    }
    const want = seg.toLowerCase();
    const ci = entries.find((e) => e.toLowerCase() === want);
    if (ci) return { state: 'case', actual: [...actual, ci].join('/') };
    const stem = want.replace(/\.[^.]*$/, '');
    const ext = entries.find((e) => {
      const low = e.toLowerCase();
      const eExt = low.includes('.') ? low.slice(low.lastIndexOf('.')) : '';
      return low !== want && extAllow.includes(eExt) && low.replace(/\.[^.]*$/, '') === stem;
    });
    if (ext) return { state: 'ext', actual: [...actual, ext].join('/') };
    return { state: 'missing', actual: null };
  }
  return { state: 'exact', actual: actual.join('/'), full: cur };
}

/* ---------- Cocos runtime log ---------- */

function classifyError(text) {
  for (const cat of LOG_CATEGORIES) {
    if (cat.re.test(text)) return cat.check;
  }
  return 'L6';
}

function analyzeLog(text) {
  const lines = text.split(/\r?\n/);
  const issues = [];
  let warnCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ERROR_RE.test(line)) {
      const stack = [];
      let j = i + 1;
      while (j < lines.length && STACK_RE.test(lines[j])) {
        stack.push(`第 ${j + 1} 行：${lines[j].trim()}`);
        j++;
      }
      issues.push({
        check: classifyError(line),
        where: `log 第 ${i + 1} 行`,
        message: line.trim(),
        extra: stack.length ? stack : ['（無 stack trace）'],
      });
    } else if (WARN_RE.test(line)) {
      warnCount++;
    }
  }
  return { issues, warnCount, lineCount: lines.filter((l) => l.trim()).length };
}

/* ---------- Spine JSON ---------- */

function checkNumbers(v, where, add) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) add('J5', where, `數值非有限：${v}`);
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => checkNumbers(x, `${where}[${i}]`, add));
  }
}

function checkFrames(frames, where, add) {
  let prev = -Infinity;
  frames.forEach((f, i) => {
    const w = `${where}[${i}]`;
    if (typeof f.time !== 'number' || !Number.isFinite(f.time)) {
      add('J5', `${w}.time`, `time 缺失或非有限數值：${String(f.time)}`);
    } else {
      if (f.time < 0) add('J5', `${w}.time`, `time 為負數：${f.time}`);
      if (f.time < prev) add('J5', `${w}.time`, `time 未遞增（${f.time} < ${prev}）`);
      prev = f.time;
    }
    for (const k of Object.keys(f)) {
      if (k !== 'time') checkNumbers(f[k], `${w}.${k}`, add);
    }
  });
}

/** 遞迴找出時間軸（元素皆為物件且含 time 的陣列）並檢查。 */
function checkTimelines(node, where, add) {
  if (Array.isArray(node)) {
    if (node.length && node.every(isObj) && node.some((f) => 'time' in f)) {
      checkFrames(node, where, add);
      return;
    }
    node.forEach((v, i) => checkTimelines(v, `${where}[${i}]`, add));
    return;
  }
  if (isObj(node)) {
    for (const k of Object.keys(node)) checkTimelines(node[k], `${where}.${k}`, add);
  }
}

function analyzeSpineJson(text) {
  const issues = [];
  const add = (check, where, message) => issues.push({ check, where, message });
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    add('J1', 'JSON', `解析失敗：${e.message}`);
    return { issues, parsed: false, regionNames: new Set() };
  }
  if (!isObj(data)) {
    add('J2', 'root', '根節點不是物件');
    return { issues, parsed: true, regionNames: new Set() };
  }

  const bones = Array.isArray(data.bones) ? data.bones : null;
  const slots = Array.isArray(data.slots) ? data.slots : null;
  const anims = isObj(data.animations) ? data.animations : null;
  if (!bones) add('J2', 'bones', '缺少或不是陣列 bones');
  if (!slots) add('J2', 'slots', '缺少或不是陣列 slots');
  if (!(Array.isArray(data.skins) || isObj(data.skins))) add('J2', 'skins', '缺少或不是陣列／物件 skins');
  if (!anims) add('J2', 'animations', '缺少或不是物件 animations');

  const boneNames = new Set();
  (bones || []).forEach((b, i) => {
    const where = `bones[${i}]`;
    if (!isObj(b) || typeof b.name !== 'string' || !b.name) {
      add('J2', where, '骨骼缺少 name');
      return;
    }
    if (boneNames.has(b.name)) add('J3', where, `骨骼名稱重複：${b.name}`);
    boneNames.add(b.name);
  });
  (bones || []).forEach((b, i) => {
    if (isObj(b) && b.parent !== undefined && !boneNames.has(b.parent)) {
      add('J3', `bones[${i}].parent`, `父骨 ${b.parent} 不存在`);
    }
  });

  const slotNames = new Set();
  (slots || []).forEach((s, i) => {
    const where = `slots[${i}]`;
    if (!isObj(s) || typeof s.name !== 'string' || !s.name) {
      add('J2', where, 'slot 缺少 name');
      return;
    }
    if (slotNames.has(s.name)) add('J3', where, `slot 名稱重複：${s.name}`);
    slotNames.add(s.name);
    if (typeof s.bone !== 'string' || !boneNames.has(s.bone)) {
      add('J3', `${where}.bone`, `slot ${s.name} 綁定的骨骼不存在：${String(s.bone)}`);
    }
  });

  // 統一 skin 結構：4.x 為陣列（attachments 欄位），3.x 為物件（slot 直接在 skin 下）。
  const skinList = [];
  if (Array.isArray(data.skins)) {
    data.skins.forEach((sk, i) => {
      if (!isObj(sk)) {
        add('J4', `skins[${i}]`, 'skin 不是物件');
        return;
      }
      skinList.push({ name: sk.name || `#${i}`, where: `skins[${i}]`, attachments: sk.attachments });
    });
  } else if (isObj(data.skins)) {
    for (const k of Object.keys(data.skins)) {
      skinList.push({ name: k, where: `skins.${k}`, attachments: data.skins[k] });
    }
  }

  const attByslot = new Map();
  const regionNames = new Set();
  for (const sk of skinList) {
    if (!isObj(sk.attachments)) {
      add('J4', sk.where, 'skin 的 attachments 不是物件');
      continue;
    }
    for (const slotName of Object.keys(sk.attachments)) {
      const w = `${sk.where}.${slotName}`;
      if (!slotNames.has(slotName)) add('J4', w, `skin「${sk.name}」引用不存在的 slot：${slotName}`);
      const atts = sk.attachments[slotName];
      if (!isObj(atts)) {
        add('J4', w, 'attachment 表不是物件');
        continue;
      }
      if (!attByslot.has(slotName)) attByslot.set(slotName, new Set());
      for (const attKey of Object.keys(atts)) {
        attByslot.get(slotName).add(attKey);
        const att = atts[attKey];
        if (!isObj(att)) {
          add('J4', `${w}.${attKey}`, 'attachment 不是物件');
          continue;
        }
        const type = att.type || 'region';
        if (REGION_TYPES.has(type)) {
          regionNames.add(typeof att.path === 'string' && att.path ? att.path : attKey);
        }
      }
    }
  }
  const hasAtt = (slotName, attName) => (attByslot.get(slotName) || new Set()).has(attName);

  (slots || []).forEach((s, i) => {
    if (!isObj(s) || typeof s.name !== 'string') return;
    if (typeof s.attachment === 'string' && !hasAtt(s.name, s.attachment)) {
      add('J4', `slots[${i}].attachment`, `slot ${s.name} 的 setup attachment「${s.attachment}」在任何 skin 都找不到`);
    }
  });

  if (anims) {
    for (const animName of Object.keys(anims)) {
      const anim = anims[animName];
      const w = `animations.${animName}`;
      if (!isObj(anim)) {
        add('J2', w, '動畫不是物件');
        continue;
      }
      if (anim.bones !== undefined) {
        if (!isObj(anim.bones)) add('J3', `${w}.bones`, '動畫的 bones 不是物件');
        else {
          for (const bn of Object.keys(anim.bones)) {
            if (!boneNames.has(bn)) add('J3', `${w}.bones.${bn}`, `動畫目標骨骼不存在：${bn}`);
          }
        }
      }
      if (anim.slots !== undefined) {
        if (!isObj(anim.slots)) add('J3', `${w}.slots`, '動畫的 slots 不是物件');
        else {
          for (const sn of Object.keys(anim.slots)) {
            const sw = `${w}.slots.${sn}`;
            if (!slotNames.has(sn)) {
              add('J3', sw, `動畫目標 slot 不存在：${sn}`);
              continue;
            }
            const frames = isObj(anim.slots[sn]) ? anim.slots[sn].attachment : undefined;
            if (Array.isArray(frames)) {
              frames.forEach((f, i) => {
                if (!isObj(f) || f.name === undefined || f.name === null) return;
                if (typeof f.name !== 'string' || !hasAtt(sn, f.name)) {
                  add('J4', `${sw}.attachment[${i}].name`, `動畫 attachment「${String(f.name)}」在 slot ${sn} 的任何 skin 都找不到`);
                }
              });
            }
          }
        }
      }
      checkTimelines(anim, w, add);
    }
  }

  return { issues, parsed: true, regionNames };
}

/* ---------- Spine atlas ---------- */

const ATLAS_PAGE_KEYS = /^(size|format|filter|repeat|pma)\s*:\s*(.*)$/;

function parseAtlas(text) {
  const pages = [];
  let state = 'between';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      state = 'between';
      continue;
    }
    if (/^\s/.test(raw)) continue; // region 屬性行（rotate／xy／size 等）
    if (state === 'between') {
      pages.push({ image: line.trim(), keys: {}, regions: [] });
      state = 'header';
      continue;
    }
    const page = pages[pages.length - 1];
    if (state === 'header') {
      const m = ATLAS_PAGE_KEYS.exec(line);
      if (m) {
        page.keys[m[1]] = m[2].trim();
        continue;
      }
    }
    page.regions.push(line.trim());
    state = 'region';
  }

  const issues = [];
  const add = (check, where, message) => issues.push({ check, where, message });
  if (pages.length === 0) add('T1', 'atlas', 'atlas 內沒有任何 page');
  const regionNames = new Set();
  pages.forEach((p, i) => {
    const w = `atlas page[${i}] ${p.image}`;
    if (!/^\d+\s*,\s*\d+$/.test(p.keys.size || '')) add('T1', w, `size 缺漏或格式錯誤：${p.keys.size || '（無）'}`);
    if (p.regions.length === 0) add('T1', w, 'page 底下沒有任何 region');
    p.regions.forEach((r) => regionNames.add(r));
  });
  return { issues, pages, regionNames };
}

function checkAtlasTextures(atlasAbs, atlas) {
  const dir = path.dirname(atlasAbs);
  const rows = [];
  for (const page of atlas.pages) {
    const res = resolveExact(dir, page.image, IMAGE_EXTS);
    rows.push({ image: page.image, state: res.state, actual: res.actual });
    if (res.state === 'exact') continue;
    const where = `atlas texture ${page.image}`;
    if (res.state === 'case') atlas.issues.push({ check: 'T2', where, message: `大小寫不一致，實際檔名為 ${res.actual}` });
    else if (res.state === 'ext') atlas.issues.push({ check: 'T2', where, message: `副檔名不一致，實際檔名為 ${res.actual}` });
    else atlas.issues.push({ check: 'T2', where, message: 'texture 檔案不存在' });
  }
  atlas.textureRows = rows;
}

/* ---------- 報告組裝 ---------- */

function renderSection(sec) {
  const out = [`### ${sec.title}`, '', '| 編號 | 檢查 | 結果 | 說明 |', '| --- | --- | --- | --- |'];
  for (const c of sec.checks) {
    const hits = sec.issues.filter((i) => i.check === c.id);
    const extra = sec.rowOverride && sec.rowOverride[c.id];
    if (extra) {
      out.push(`| ${c.id} | ${esc(c.name)} | ${extra.status} | ${esc(extra.detail)} |`);
    } else {
      const status = hits.length ? 'FAIL' : 'PASS';
      const detail = hits.length ? `${hits.length} 項，見「錯誤位置」` : '-';
      out.push(`| ${c.id} | ${esc(c.name)} | ${status} | ${esc(detail)} |`);
    }
  }
  out.push('');
  return out.join('\n');
}

function sectionFails(sec) {
  return sec.issues.length > 0 || Object.values(sec.rowOverride || {}).some((r) => r.status === 'FAIL');
}

function buildRun(argv) {
  const opts = { logs: [], spines: [], out: null, help: false };
  const inputErrors = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      opts.help = true;
      continue;
    }
    if (a === '--log' || a === '--spine' || a === '--out') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) {
        inputErrors.push(`${a} 缺少參數值`);
        continue;
      }
      i++;
      if (a === '--log') opts.logs.push(v);
      else if (a === '--spine') opts.spines.push(v);
      else opts.out = v;
      continue;
    }
    inputErrors.push(`未知參數：${a}`);
  }
  return { opts, inputErrors };
}

function readInput(p) {
  const abs = path.resolve(p);
  let st;
  try {
    st = fs.statSync(abs);
  } catch {
    return { err: `檔案不存在：${p}` };
  }
  if (!st.isFile()) return { err: `不是檔案：${p}` };
  let buf;
  try {
    buf = fs.readFileSync(abs);
  } catch (e) {
    return { err: `無法讀取：${p}（${e.code || e.message}）` };
  }
  if (buf.includes(0)) return { err: `疑似二進位檔，不支援：${p}` };
  return { abs, text: buf.toString('utf8'), size: st.size };
}

function quoteArg(a) {
  return /[\s"']/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;
}

/**
 * 執行全部檢查。回傳 { exitCode, markdown, outPath }。
 * 只讀取輸入；不寫檔（--out 由 CLI 寫）。
 */
function runCheck(argv) {
  const { opts, inputErrors } = buildRun(argv);
  if (opts.help) return { exitCode: EXIT.PASS, markdown: USAGE, outPath: null, help: true };

  if (opts.logs.length === 0) inputErrors.push('缺少 --log（Cocos runtime log 路徑）');
  if (opts.logs.length > 1) inputErrors.push('--log 只能指定一次');
  if (opts.spines.length === 0) inputErrors.push('缺少 --spine（至少一份 Spine JSON 或 atlas）');

  const inputRows = [];
  const sections = [];

  // 讀 log
  let logRead = null;
  if (opts.logs.length >= 1) {
    logRead = readInput(opts.logs[0]);
    if (logRead.err) {
      inputErrors.push(logRead.err);
      inputRows.push({ kind: 'log', path: opts.logs[0], status: 'FAIL', note: logRead.err });
    } else {
      inputRows.push({ kind: 'log', path: opts.logs[0], status: 'PASS', note: `${logRead.size} bytes` });
      const logDoc = analyzeLog(logRead.text);
      const checks = LOG_CHECKS.slice();
      const rowOverride = {};
      if (logDoc.lineCount === 0) {
        rowOverride.L1 = { status: 'FAIL', detail: 'log 為空，無法判定' };
      } else {
        rowOverride.L1 = { status: 'PASS', detail: `${logDoc.lineCount} 行非空白內容` };
      }
      rowOverride.L7 = { status: 'PASS', detail: `WARN ${logDoc.warnCount} 則（僅統計）` };
      sections.push({ title: `Log：${path.basename(logRead.abs)}`, kind: 'log', checks, issues: logDoc.issues, rowOverride, file: logRead.abs });
    }
  }

  // 讀 spine 輸入
  const spineDocs = [];
  const atlasInputs = new Map();
  for (const p of opts.spines) {
    const ext = path.extname(p).toLowerCase();
    if (ext !== '.json' && ext !== '.atlas') {
      inputErrors.push(`格式不支援（只接受 .json／.atlas；二進位 .skel 請先匯出 JSON）：${p}`);
      inputRows.push({ kind: '?', path: p, status: 'FAIL', note: '格式不支援' });
      continue;
    }
    const r = readInput(p);
    if (r.err) {
      inputErrors.push(r.err);
      inputRows.push({ kind: ext.slice(1), path: p, status: 'FAIL', note: r.err });
      continue;
    }
    inputRows.push({ kind: ext.slice(1), path: p, status: 'PASS', note: `${r.size} bytes` });
    if (ext === '.atlas') atlasInputs.set(r.abs, r);
    else spineDocs.push({ abs: r.abs, text: r.text });
  }

  // 分析 atlas（使用者提供的）
  const atlasDocs = new Map();
  const analyzeAtlasFile = (abs, text) => {
    const atlas = parseAtlas(text);
    checkAtlasTextures(abs, atlas);
    atlasDocs.set(abs, atlas);
    const checks = ATLAS_CHECKS;
    sections.push({ title: `Atlas：${path.basename(abs)}`, kind: 'atlas', checks, issues: atlas.issues, file: abs });
    return atlas;
  };
  for (const [abs, r] of atlasInputs) analyzeAtlasFile(abs, r.text);

  // 分析 JSON，並找同名 atlas
  const assetRows = [];
  for (const doc of spineDocs) {
    const json = analyzeSpineJson(doc.text);
    const dir = path.dirname(doc.abs);
    const stem = path.basename(doc.abs).replace(/\.json$/i, '');
    const expectName = `${stem}.atlas`;
    const assetIssues = [];
    let atlas = null;
    let atlasState = null;
    const expectAbs = path.join(dir, expectName);
    if (atlasDocs.has(expectAbs)) {
      atlas = atlasDocs.get(expectAbs);
      atlasState = { state: 'exact', actual: expectName };
    } else {
      const res = resolveExact(dir, expectName, ['.atlas']);
      atlasState = res;
      if (res.state === 'exact') {
        const text = fs.readFileSync(res.full, 'utf8');
        atlas = analyzeAtlasFile(res.full, text);
      } else if (res.state === 'case') {
        assetIssues.push({ check: 'A1', where: `${path.basename(doc.abs)} 對應 atlas`, message: `大小寫不一致：預期 ${expectName}，實際 ${res.actual}` });
      } else if (res.state === 'ext') {
        assetIssues.push({ check: 'A1', where: `${path.basename(doc.abs)} 對應 atlas`, message: `副檔名不一致：預期 ${expectName}，實際 ${res.actual}` });
      } else {
        assetIssues.push({ check: 'A1', where: `${path.basename(doc.abs)} 對應 atlas`, message: `缺少同名 atlas：預期 ${expectName}` });
      }
    }
    if (!json.parsed) {
      assetIssues.push({ check: 'A2', where: path.basename(doc.abs), message: 'JSON 未解析，無法比對 region' });
    } else if (!atlas) {
      assetIssues.push({ check: 'A2', where: path.basename(doc.abs), message: '沒有 atlas，無法解析 region' });
    } else {
      for (const r of json.regionNames) {
        if (!atlas.regionNames.has(r)) {
          assetIssues.push({ check: 'A2', where: path.basename(doc.abs), message: `attachment region「${r}」不在 atlas 中` });
        }
      }
    }
    sections.push({ title: `Spine JSON：${path.basename(doc.abs)}`, kind: 'json', checks: JSON_CHECKS, issues: json.issues, file: doc.abs });
    sections.push({ title: `資產關聯：${path.basename(doc.abs)}`, kind: 'asset', checks: ASSET_CHECKS, issues: assetIssues, file: doc.abs });
    assetRows.push({ json: doc.abs, atlasName: expectName, atlasState, atlas });
  }

  let outPath = opts.out;
  if (opts.out) {
    const outAbs = path.resolve(opts.out);
    if ([...opts.logs, ...opts.spines].some((p) => path.resolve(p) === outAbs)) {
      inputErrors.push('--out 不可指向輸入檔（工具不改寫來源資產）');
      outPath = null; // 拒絕時絕不寫檔
    }
  }

  // 輸入錯誤也列為報告項目
  if (inputErrors.length) {
    sections.unshift({
      title: '輸入錯誤',
      kind: 'input',
      checks: [{ id: 'I1', name: '輸入齊全、格式支援、可讀取' }],
      issues: inputErrors.map((m) => ({ check: 'I1', where: '參數／檔案', message: m })),
    });
  }

  const contentFail = sections.some(sectionFails);
  const exitCode = inputErrors.length ? EXIT.INPUT : contentFail ? EXIT.FAIL : EXIT.PASS;
  const verdict = exitCode === EXIT.PASS ? 'PASS' : exitCode === EXIT.INPUT ? 'FAIL（輸入錯誤）' : 'FAIL（內容）';

  const scriptRel = path.relative(process.cwd(), __filename).split(path.sep).join('/');
  const cmd = ['node', scriptRel, ...argv.map(quoteArg)].join(' ');

  const md = [];
  md.push('# Spine 與 Runtime Log 檢查報告', '');
  md.push(`總結果：**${verdict}**（結束碼 ${exitCode}）`, '');
  md.push('## 輸入摘要', '', '| 類型 | 路徑 | 狀態 | 說明 |', '| --- | --- | --- | --- |');
  for (const r of inputRows) md.push(`| ${esc(r.kind)} | ${esc(r.path)} | ${r.status} | ${esc(r.note)} |`);
  md.push('');
  md.push('## 逐項檢查', '');
  for (const sec of sections) md.push(renderSection(sec));

  const allIssues = [];
  for (const sec of sections) {
    for (const i of sec.issues) allIssues.push({ sec: sec.title, ...i });
  }
  md.push('## 錯誤位置', '');
  if (allIssues.length === 0) md.push('無。', '');
  else {
    for (const i of allIssues) {
      md.push(`- [${i.check}] ${esc(i.sec)} ／ ${esc(i.where)}：${esc(i.message)}`);
      for (const x of i.extra || []) md.push(`    - ${esc(x)}`);
    }
    md.push('');
  }

  md.push('## 關聯資產', '');
  if (assetRows.length === 0 && atlasDocs.size === 0) md.push('無。', '');
  else {
    md.push('| 來源 | 宣告的路徑 | 解析結果 | 狀態 |', '| --- | --- | --- | --- |');
    for (const row of assetRows) {
      const st = row.atlasState;
      md.push(`| ${esc(path.basename(row.json))} | ${esc(row.atlasName)} | ${esc(st.actual || '-')} | ${st.state === 'exact' ? 'PASS' : 'FAIL'} |`);
    }
    for (const [abs, atlas] of atlasDocs) {
      for (const t of atlas.textureRows || []) {
        md.push(`| ${esc(path.basename(abs))} | ${esc(t.image)} | ${esc(t.actual || '-')} | ${t.state === 'exact' ? 'PASS' : 'FAIL'} |`);
      }
    }
    md.push('');
  }

  md.push('## 可重現命令', '', '```bash', cmd, '```', '');
  const markdown = md.join('\n');
  return { exitCode, markdown, outPath, inputErrors };
}

function main(argv) {
  let result;
  try {
    result = runCheck(argv);
  } catch (e) {
    process.stderr.write(`內部錯誤：${e && e.message}\n`);
    return EXIT.INPUT;
  }
  if (result.help) {
    process.stdout.write(result.markdown);
    return result.exitCode;
  }
  process.stdout.write(result.markdown);
  if (result.outPath) {
    const outAbs = path.resolve(result.outPath);
    try {
      fs.writeFileSync(outAbs, result.markdown, 'utf8');
    } catch (e) {
      process.stderr.write(`無法寫入報告：${result.outPath}（${e.code || e.message}）\n`);
      return EXIT.INPUT;
    }
  }
  return result.exitCode;
}

module.exports = { runCheck, analyzeLog, analyzeSpineJson, parseAtlas, resolveExact, EXIT };

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
