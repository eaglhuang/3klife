'use strict';
const test = require('node:test');
const assert = require('node:assert');
const inbox = require('../inbox');

test('isLetterPath：只收 to-claude 下的 md，排除 archive、attachments、README', () => {
  assert.strictEqual(inbox.isLetterPath('mailbox/to-claude/20261228-0716-雲端-x.md'), true);
  assert.strictEqual(inbox.isLetterPath('mailbox/to-claude/archive/a.md'), false);
  assert.strictEqual(inbox.isLetterPath('mailbox/to-claude/attachments/a.md'), false);
  assert.strictEqual(inbox.isLetterPath('mailbox/to-claude/README.md'), false);
  assert.strictEqual(inbox.isLetterPath('mailbox/to-claude/a.png'), false);
  assert.strictEqual(inbox.isLetterPath('mailbox/to-codex/a.md'), false);
});

test('isHeartbeatPath：檔名含「心跳」或「半小時進度」才算例行回報', () => {
  assert.strictEqual(inbox.isHeartbeatPath('mailbox/to-claude/產線PM-心跳.md'), true);
  assert.strictEqual(inbox.isHeartbeatPath('mailbox/to-claude/20261228-0700-給總PM-半小時進度.md'), true);
  assert.strictEqual(inbox.isHeartbeatPath('mailbox/to-claude/20261228-0716-雲端-x.md'), false);
});

test('isDuetLetter：前 8 行的寄件者為 Duet 才算', () => {
  assert.strictEqual(isDuetOk('# 主旨\n寄件者：Duet\n'), true);
  assert.strictEqual(isDuetOk('# 主旨\n- 寄件方：Duet 組\n'), true);
  assert.strictEqual(isDuetOk('# 主旨\n- 寄件方：雲端組 T 線（隊長）\n提到 Duet 的第一輪\n'), false);
  assert.strictEqual(isDuetOk('# 主旨\n\n\n\n\n\n\n\n寄件者：Duet\n'), false);
  assert.strictEqual(inbox.isDuetLetter(undefined), false);
});

function isDuetOk(t) {
  return inbox.isDuetLetter(t);
}

test('parseFilenameDate：支援兩種檔名格式，取不到回傳空字串', () => {
  assert.strictEqual(inbox.parseFilenameDate('mailbox/to-claude/20261228-0716-雲端-x.md'), '2026-12-28 07:16');
  assert.strictEqual(inbox.parseFilenameDate('mailbox/to-claude/2026-10-24-2318_general_x.md'), '2026-10-24 23:18');
  assert.strictEqual(inbox.parseFilenameDate('mailbox/to-claude/grok-handoff.md'), '');
});

test('parseSubject：取第一個 # 標題，沒有就用檔名', () => {
  assert.strictEqual(inbox.parseSubject('前言\n# 重複卡補丁\n內文', 'a/b.md'), '重複卡補丁');
  assert.strictEqual(inbox.parseSubject('沒標題', 'a/b-c.md'), 'b-c');
});

test('extractFlagged：抓到「請裁」「要決定」「擋公開」，段落分隔', () => {
  const text = [
    '# 標題',
    '',
    '一般說明，沒有關鍵字。',
    '',
    '這一版要決定要不要加欄位。',
    '',
    '建議 v65 公開前處理，擋公開風險。',
    '',
    '一件事請裁。',
  ].join('\n');
  const got = inbox.extractFlagged(text);
  assert.strictEqual(got.length, 3);
  assert.ok(got[0].includes('要決定'));
  assert.ok(got[1].includes('擋公開'));
  assert.ok(got[2].includes('請裁'));
});

test('extractFlagged：「紅」只在非誤判詞時才抓（紅臉、紅色按鈕不算）', () => {
  assert.deepStrictEqual(inbox.extractFlagged('他臉紅臉，很可愛。'), []);
  assert.deepStrictEqual(inbox.extractFlagged('按鈕是紅色按鈕，沒問題。'), []);
  assert.strictEqual(inbox.extractFlagged('測試看到紅字錯誤。').length, 1);
  assert.strictEqual(inbox.extractFlagged('紅色按鈕之外，還有紅燈。').length, 1);
});

test('extractFlagged：段落超過 120 字會截短', () => {
  const long = '請裁' + '字'.repeat(300);
  const [p] = inbox.extractFlagged(long);
  assert.ok(p.length <= 120);
  assert.ok(p.endsWith('…'));
});

test('summarizeLetter：組出路徑、日期、主旨、Duet、段落', () => {
  const s = inbox.summarizeLetter(
    'mailbox/to-claude/20261228-0716-雲端-x.md',
    '# 重複卡請裁\n寄件者：Duet\n\n請裁放哪版。',
  );
  assert.strictEqual(s.date, '2026-12-28 07:16');
  assert.strictEqual(s.subject, '重複卡請裁');
  assert.strictEqual(s.duet, true);
  assert.strictEqual(s.flagged.length, 1);
});

test('sortLetters：Duet 最前，其次日期新到舊', () => {
  const a = { duet: false, date: '2026-12-28 07:00' };
  const b = { duet: false, date: '2026-12-28 08:00' };
  const c = { duet: true, date: '2026-12-27 01:00' };
  const got = inbox.sortLetters([a, b, c]);
  assert.strictEqual(got[0], c);
  assert.strictEqual(got[1], b);
  assert.strictEqual(got[2], a);
});

test('formatReport：沒有信顯示沒有新信；有信顯示計數', () => {
  assert.deepStrictEqual(inbox.formatReport([]), ['信箱：沒有新信。']);
  const out = inbox.formatReport([{ duet: false, date: '2026-12-28 07:00', subject: 'A', flagged: ['請裁一件'] }]);
  assert.strictEqual(out[0], '信箱：新信 1 封，需裁決段落 1 段');
  assert.ok(out[1].includes('A'));
  assert.ok(out[2].includes('請裁一件'));
});

test('formatReport：超過 20 行會截短並提示還有幾封', () => {
  const letters = [];
  for (let i = 0; i < 15; i++) {
    letters.push({ duet: false, date: `2026-12-28 0${i % 9}:00`, subject: `信${i}`, flagged: ['請裁甲', '請裁乙', '請裁丙'] });
  }
  const out = inbox.formatReport(letters);
  assert.ok(out.length <= inbox.MAX_LINES);
  assert.ok(out[out.length - 1].includes('還有'));
  assert.ok(out[out.length - 1].includes('封未列出'));
});

test('formatReport：maxLines 較小時仍不超過上限', () => {
  const letters = [{ duet: false, date: '2026-12-28 07:00', subject: 'X', flagged: [] }];
  const out = inbox.formatReport(letters, 1);
  assert.ok(out.length <= 1);
});

test('selectChangedPaths：有狀態用 diff，過濾掉非信件與心跳', () => {
  const calls = [];
  const gitFn = (args) => {
    calls.push(args);
    return [
      'mailbox/to-claude/20261228-0716-雲端-x.md',
      'mailbox/to-claude/產線PM-心跳.md',
      'mailbox/to-claude/archive/old.md',
      'mailbox/to-claude/attachments/a.png',
      'mailbox/to-claude/20261228-0716-雲端-x.md',
      '',
    ].join('\n');
  };
  const got = inbox.selectChangedPaths({ lastSeen: 'abc', head: 'def', gitFn });
  assert.deepStrictEqual(got, ['mailbox/to-claude/20261228-0716-雲端-x.md']);
  assert.ok(calls[0].includes('diff'));
  assert.ok(calls[0].includes('abc'));
});

test('selectChangedPaths：沒有狀態時用 24 小時內的 log', () => {
  const calls = [];
  const gitFn = (args) => {
    calls.push(args);
    return '';
  };
  const got = inbox.selectChangedPaths({ lastSeen: null, head: 'def', gitFn });
  assert.deepStrictEqual(got, []);
  assert.ok(calls[0].includes('log'));
  assert.ok(calls[0].some((a) => a.startsWith('--since=')));
});
