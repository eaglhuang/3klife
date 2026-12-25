// 極簡測試框架（不裝套件）。用法：const t = require('./harness'); t.test('名稱', fn); await t.done();
'use strict';
const tests = [];
exports.test = (name, fn) => tests.push({ name, fn });
exports.assert = (cond, msg) => { if (!cond) throw new Error('斷言失敗：' + msg); };
exports.eq = (a, b, msg) => { if (a !== b) throw new Error('斷言失敗：' + msg + '（實際 ' + JSON.stringify(a) + '，預期 ' + JSON.stringify(b) + '）'); };
exports.done = async () => {
  let fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log('  通過  ' + t.name); }
    catch (e) { fail++; console.log('  失敗  ' + t.name + '\n        ' + e.message); }
  }
  console.log('RESULT ' + tests.length + ' ' + fail);
  process.exitCode = fail ? 1 : 0;
};
