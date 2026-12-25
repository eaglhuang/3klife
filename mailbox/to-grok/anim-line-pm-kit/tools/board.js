#!/usr/bin/env node
// 看板工具：領取、狀態轉換、退件次數、逾時釋放。
// 看板檔是產線的記憶，所有改動都只能經過這支程式，不要手改 JSON。
// 用法：node tools/board.js <指令> [參數] [--board 路徑] [--owner 名字] [--reason 文字] [--sample 路徑]
// 看板路徑優先序：--board > 環境變數 BOARD_FILE > ./anim-line/board.json
// 結束碼：0 成功；1 被拒絕（不合法的操作）；2 用法或讀寫錯誤。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 合法的狀態轉換。表上沒有的一律拒絕。
const TRANSITIONS = {
  todo: ['working'],
  working: ['checking', 'todo'],
  checking: ['passed', 'todo', 'halted'],
  passed: ['done', 'todo', 'halted'],
  halted: ['todo'],
  done: [],
};
const ACTIVE = ['working', 'checking'];
const DEFAULTS = { claimTimeoutMin: 45, maxRejects: 3, alignTolerancePx: 12.5, lockStaleMs: 10000 };

class BoardError extends Error {
  constructor(msg, exit) { super(msg); this.exitCode = exit || 1; }
}

function nowMs() {
  const v = process.env.BOARD_NOW; // 測試用：固定現在時間（毫秒數或 ISO 字串）
  if (v) {
    const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    if (!Number.isNaN(n)) return n;
  }
  return Date.now();
}
const iso = (ms) => new Date(ms).toISOString();
function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function boardPath(opt) {
  return path.resolve(opt || process.env.BOARD_FILE || path.join(process.cwd(), 'anim-line', 'board.json'));
}

function readBoard(file) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); }
  catch (e) { throw new BoardError('讀不到看板檔：' + file + '（先執行 init）', 2); }
  let b;
  try { b = JSON.parse(txt); }
  catch (e) { throw new BoardError('看板檔不是合法 JSON：' + file, 2); }
  if (!b || !Array.isArray(b.items)) throw new BoardError('看板檔缺少 items 陣列：' + file, 2);
  b.settings = Object.assign({}, DEFAULTS, b.settings || {});
  b.badSamples = b.badSamples || [];
  b.goodSamples = b.goodSamples || [];
  return b;
}

function writeBoard(file, b) {
  const tmp = file + '.tmp.' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(b, null, 2) + '\n');
  let err;
  for (let i = 0; i < 20; i++) { // Windows 上別的程序正在讀時 rename 可能暫時失敗
    try { fs.renameSync(tmp, file); return; } catch (e) { err = e; sleepMs(15); }
  }
  try { fs.unlinkSync(tmp); } catch {}
  throw new BoardError('寫入看板失敗：' + err.message, 2);
}

// 用「原子建檔」當鎖：openSync 的 'wx' 在檔案已存在時一定失敗，所以同時只有一個程序拿得到。
// Windows 上，檔案剛被刪、還在「待刪除」時，別人 open／stat／unlink 會得到 EPERM／EBUSY／EACCES，
// 這不是真的錯誤，要當成「鎖還沒放開」重試（曾因此在 10 程序搶件時偶爾失敗）。
const RETRY_CODES = ['EEXIST', 'EPERM', 'EBUSY', 'EACCES'];

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function withLock(file, fn) {
  const lock = file + '.lock';
  const stale = DEFAULTS.lockStaleMs;
  const deadline = Date.now() + 8000;
  const token = process.pid + ':' + crypto.randomBytes(6).toString('hex');
  let fd = null;
  for (;;) {
    try { fd = fs.openSync(lock, 'wx'); fs.writeSync(fd, token); break; }
    catch (e) {
      if (!RETRY_CODES.includes(e.code)) throw new BoardError('建立鎖檔失敗：' + e.message, 2);
      try {
        const st = fs.statSync(lock);
        const age = Date.now() - st.mtimeMs;
        if (age > stale) {
          // 只有「持鎖程序已死」或「鎖老到不合理」才清；持鎖程序還活著就繼續等，不搶活人的鎖
          let owner = NaN;
          try { owner = parseInt(String(fs.readFileSync(lock, 'utf8')).split(':')[0], 10); } catch {}
          if (!pidAlive(owner) || age > stale * 3) {
            try { fs.renameSync(lock, lock + '.stale.' + process.pid + '.' + Date.now()); } catch {} // 同時只有一個程序改名成功
            continue;
          }
        }
      } catch {}
      if (Date.now() > deadline) throw new BoardError('等鎖逾時：' + lock + '（若確定沒有別的程序在跑，刪掉它）', 2);
      sleepMs(15 + Math.floor(Math.random() * 25));
    }
  }
  try { return fn(); }
  finally {
    try { fs.closeSync(fd); } catch {}
    // 只刪自己的鎖（鎖若被當成死鎖搬走又被別人重建，內容會不同，不能刪別人的）
    let mine = true;
    try { mine = fs.readFileSync(lock, 'utf8') === token; } catch (e) { mine = e.code !== 'ENOENT' ? true : false; }
    if (mine) {
      for (let i = 0; i < 100; i++) {
        try { fs.unlinkSync(lock); break; }
        catch (e) {
          if (e.code === 'ENOENT') break;
          if (i === 99) console.error('【board】警告：鎖檔刪不掉（' + e.code + '）：' + lock + '；其他程序最多等 ' + stale / 1000 + ' 秒後會清掉它');
          else sleepMs(10);
        }
      }
    }
  }
}

function mutate(file, fn) {
  return withLock(file, () => {
    const b = readBoard(file);
    const res = fn(b);
    writeBoard(file, b);
    return res;
  });
}

function find(b, id) {
  const it = b.items.find((x) => x.id === id);
  if (!it) throw new BoardError('看板上沒有這一件：' + id);
  return it;
}

function move(it, to, by, note, now) {
  const from = it.status;
  if (!(TRANSITIONS[from] || []).includes(to)) {
    throw new BoardError('不合法的轉換：' + it.id + ' ' + from + ' -> ' + to);
  }
  it.status = to;
  it.history.push({ at: iso(now), from, to, by: by || '', note: note || '' });
}

function newItem(id, name) {
  return {
    id, name: name || id, status: 'todo', owner: null,
    claimedAt: null, heartbeatAt: null, rejectCount: 0,
    steps: [], note: '', history: [],
  };
}

// ---- 各操作（都在鎖裡呼叫）----
const ops = {
  add(b, id, name) {
    if (!id) throw new BoardError('add 需要 id', 2);
    if (b.items.some((x) => x.id === id)) throw new BoardError('已經有這一件：' + id);
    b.items.push(newItem(id, name));
    return { added: id };
  },
  claim(b, id, owner, now) {
    if (!owner) throw new BoardError('claim 需要 --owner', 2);
    const busy = b.items.find((x) => ACTIVE.includes(x.status));
    if (busy) throw new BoardError('產線只留一條：' + busy.id + ' 還在 ' + busy.status + '（owner=' + busy.owner + '），不能再領別件');
    const it = id ? find(b, id) : b.items.find((x) => x.status === 'todo');
    if (!it) throw new BoardError('沒有待做的件');
    move(it, 'working', owner, '領取', now);
    it.owner = owner; it.claimedAt = iso(now); it.heartbeatAt = iso(now);
    return { claimed: it.id, name: it.name, rejectCount: it.rejectCount };
  },
  touch(b, id, owner, now) {
    const it = find(b, id);
    if (it.status !== 'working') throw new BoardError(id + ' 不是 working，不能續約');
    if (owner && it.owner !== owner) throw new BoardError(id + ' 的 owner 是 ' + it.owner);
    it.heartbeatAt = iso(now);
    return { touched: id };
  },
  step(b, id, name, seconds, now) {
    const it = find(b, id);
    if (!ACTIVE.includes(it.status)) throw new BoardError(id + ' 目前是 ' + it.status + '，不能記步驟耗時');
    const s = Number(seconds);
    if (!name || !Number.isFinite(s) || s < 0) throw new BoardError('step 用法：step <id> <步驟名> <秒數>', 2);
    it.steps.push({ name, seconds: s, at: iso(now) });
    return { id, steps: it.steps.length };
  },
  submit(b, id, owner, now) {
    const it = find(b, id);
    if (owner && it.owner !== owner) throw new BoardError(id + ' 的 owner 是 ' + it.owner + '，不是 ' + owner);
    move(it, 'checking', owner, '交件待驗', now);
    return { id, status: it.status };
  },
  pass(b, id, sample, now) {
    const it = find(b, id);
    move(it, 'passed', 'checker', '驗收達標', now);
    it.passedAt = iso(now);
    if (sample) b.goodSamples.push({ id, path: sample, at: iso(now) });
    return { id, status: it.status, notifyGrok: true };
  },
  reject(b, id, reason, sample, now) {
    if (!reason) throw new BoardError('reject 需要 --reason', 2);
    const it = find(b, id);
    if (!['checking', 'passed'].includes(it.status)) throw new BoardError('只有 checking 或 passed 能退件，現在是 ' + it.status);
    it.rejectCount += 1;
    const to = it.rejectCount >= b.settings.maxRejects ? 'halted' : 'todo';
    move(it, to, 'checker', '退件：' + reason, now);
    it.owner = null; it.claimedAt = null; it.heartbeatAt = null;
    it.lastReject = reason;
    if (sample) b.badSamples.push({ id, path: sample, reason, at: iso(now) });
    return { id, status: it.status, rejectCount: it.rejectCount,
      halted: to === 'halted',
      hint: to === 'halted' ? '同一位已退 ' + it.rejectCount + ' 次，停下來檢查做法（不要再重做同一招）' : '' };
  },
  approve(b, id, now) {
    const it = find(b, id);
    move(it, 'done', 'grok', 'Grok 看過縮圖，核可', now);
    return { id, status: it.status };
  },
  release(b, id, reason, now) {
    const it = find(b, id);
    move(it, 'todo', 'pm', '釋放：' + (reason || ''), now);
    it.owner = null; it.claimedAt = null; it.heartbeatAt = null;
    return { id, status: it.status };
  },
  reset(b, id, reason, now) {
    if (!reason) throw new BoardError('reset 需要 --reason（寫明改了什麼做法）', 2);
    const it = find(b, id);
    move(it, 'todo', 'human', '解除停止：' + reason, now);
    it.rejectCount = 0;
    return { id, status: it.status };
  },
  releaseStale(b, now) {
    const limit = b.settings.claimTimeoutMin * 60000;
    const released = [];
    for (const it of b.items) {
      if (!ACTIVE.includes(it.status)) continue;
      const last = Date.parse(it.heartbeatAt || it.claimedAt || 0);
      if (now - last > limit) {
        move(it, 'todo', 'timeout', '逾時釋放（' + b.settings.claimTimeoutMin + ' 分鐘沒動靜）', now);
        it.owner = null; it.claimedAt = null; it.heartbeatAt = null;
        released.push(it.id);
      }
    }
    return { released };
  },
};

function canClaim(b) {
  const busy = b.items.find((x) => ACTIVE.includes(x.status));
  if (busy) return { ok: false, why: busy.id + ' 還在 ' + busy.status };
  const t = b.items.find((x) => x.status === 'todo');
  if (!t) return { ok: false, why: '沒有待做的件' };
  return { ok: true, id: t.id };
}

function fingerprint(b) {
  const core = b.items.map((x) => [x.id, x.status, x.rejectCount, x.steps.length]);
  return crypto.createHash('sha1').update(JSON.stringify(core)).digest('hex').slice(0, 16);
}

// ---- 命令列 ----
function parseArgs(argv) {
  const flags = {}; const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { flags[a.slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
    else pos.push(a);
  }
  return { flags, pos };
}

function main(argv) {
  const { flags, pos } = parseArgs(argv);
  const cmd = pos[0];
  const file = boardPath(flags.board);
  const now = nowMs();
  const out = (o) => console.log(JSON.stringify(o));
  const need = (n) => { if (!pos[n]) throw new BoardError('缺參數，看用法：node tools/board.js help', 2); return pos[n]; };

  switch (cmd) {
    case 'init': {
      if (fs.existsSync(file)) throw new BoardError('看板已存在，不覆蓋：' + file);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeBoard(file, { version: 1, settings: Object.assign({}, DEFAULTS), items: [], badSamples: [], goodSamples: [] });
      return out({ ok: true, created: file });
    }
    case 'add': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.add(b, need(1), flags.name))));
    case 'list': case 'status': {
      const b = readBoard(file);
      return out({ ok: true, items: b.items.map((x) => ({ id: x.id, name: x.name, status: x.status, owner: x.owner, rejectCount: x.rejectCount, steps: x.steps.length })) });
    }
    case 'show': return out({ ok: true, item: find(readBoard(file), need(1)) });
    case 'has-todo': {
      const r = canClaim(readBoard(file));
      if (!r.ok) { console.error('不啟動：' + r.why); process.exitCode = 1; return; }
      return out({ ok: true, next: r.id });
    }
    case 'next': {
      const r = canClaim(readBoard(file));
      if (!r.ok) throw new BoardError(r.why);
      return out({ ok: true, next: r.id });
    }
    case 'fingerprint': return console.log(fingerprint(readBoard(file)));
    case 'claim': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.claim(b, pos[1] && pos[1] !== '--next' ? pos[1] : null, flags.owner, now))));
    case 'touch': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.touch(b, need(1), flags.owner, now))));
    case 'step': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.step(b, need(1), need(2), need(3), now))));
    case 'submit': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.submit(b, need(1), flags.owner, now))));
    case 'pass': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.pass(b, need(1), flags.sample, now))));
    case 'reject': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.reject(b, need(1), flags.reason === true ? '' : flags.reason, flags.sample, now))));
    case 'approve': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.approve(b, need(1), now))));
    case 'release': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.release(b, need(1), flags.reason, now))));
    case 'reset': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.reset(b, need(1), flags.reason === true ? '' : flags.reason, now))));
    case 'release-stale': return out(Object.assign({ ok: true }, mutate(file, (b) => ops.releaseStale(b, now))));
    default:
      console.error('指令：init add list show has-todo next fingerprint claim touch step submit pass reject approve release reset release-stale');
      throw new BoardError('不認得的指令：' + (cmd || '(空)'), 2);
  }
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (e) {
    console.error('【board】' + e.message);
    process.exitCode = e instanceof BoardError ? e.exitCode : 2;
  }
}

module.exports = { TRANSITIONS, ops, mutate, readBoard, writeBoard, withLock, fingerprint, canClaim, BoardError, DEFAULTS };
