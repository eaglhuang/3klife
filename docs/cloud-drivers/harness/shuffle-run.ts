// 用法：shuffle-run.ts --seed=N --out=檔 [--cases] [--only=a,b] [--order=檔]
const path = require('path'); const fs = require('fs');
const repo = process.cwd();
const { TestRunner } = require(path.join(repo, 'tests/TestRunner'));
const { createDeprecatedApiSuite } = require(path.join(repo, 'tests/DeprecatedApiScanner'));
const arg = (k: string) => { const a = process.argv.find((x: string) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : undefined; };
const seed = Number(arg('seed') || 0); const out = arg('out')!; const cases = process.argv.includes('--cases');
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const r = rng(seed * 7919 + 1);
const sh = <T>(a: T[]) => { if (!seed) return a; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
(async () => {
  const t0 = Date.now(); let files: string[] = [];
  for (const d of ['', 'ucuf', 'mission', 'world', 'unit/life']) for (const f of fs.readdirSync(path.join(repo, 'tests', d)).sort())
    if (f.endsWith('.test.ts') && !f.startsWith('atm-lang-')) files.push((d ? d + '/' : '') + f.replace(/\.test\.ts$/, ''));
  const order = arg('order'); const only = arg('only');
  if (order) files = fs.readFileSync(order, 'utf8').split('\n').filter(Boolean);
  else if (only) { const s = new Set(only.split(',')); files = files.filter(f => s.has(f)); }
  if (!order) sh(files);
  const suites: any[] = []; const loadErr: any[] = [];
  for (const k of files) { if (k === '@deprecated') continue;
    try { const m = require(path.join(repo, 'tests', k + '.test.ts'));
      for (const e of Object.keys(m).filter(x => /^create.*Suite$/.test(x) && typeof m[x] === 'function')) { const s = m[e](); s.__f = k; suites.push(s); }
    } catch (e) { loadErr.push({ k, e: String((e as Error).stack).slice(0, 800) }); } }
  if (!order && !only) { const s = createDeprecatedApiSuite({ scanRoots: ['assets/scripts', 'extensions', 'tools'].map(x => path.join(repo, x)), relativeBase: repo }); s.__f = '@deprecated'; suites.push(s); }
  if (!order) sh(suites);
  const loadMs = Date.now() - t0;
  const res: any[] = []; const log = console.log; const mute = () => {}; 
  if (!process.argv.includes('--verbose')) { console.log = mute; console.info = mute; console.warn = mute; console.error = mute; console.debug = mute; }
  for (const s of suites) { if (cases) sh(s.cases); for (const x of await s.run()) res.push({ f: s.__f, s: x.suiteName, c: x.caseName, p: x.passed, e: x.error, ms: x.durationMs }); }
  const fail = res.filter(x => !x.p && !x.c.startsWith('[SKIP]')); const pass = res.filter(x => x.p && !x.c.startsWith('[SKIP]')).length;
  fs.writeFileSync(out, JSON.stringify({ seed, cases, loadMs, totalMs: Date.now() - t0, pass, failN: fail.length, fail, loadErr, order: suites.map(s => s.__f), ms: res.map(x => [x.f, x.c, x.ms]) }));
  log(`seed=${seed} cases=${cases} load=${loadMs} total=${Date.now() - t0} pass=${pass} fail=${fail.length} loadErr=${loadErr.length}`);
  for (const x of fail) log(`  X ${x.f} :: ${x.c} :: ${String(x.e).slice(0, 200)}`);
  for (const x of loadErr) log('  LOADERR', x.k, x.e.slice(0, 300));
  process.exit(0);
})();
process.on('exit', () => { if (!fs.existsSync(out)) fs.writeSync(2, `seed=${seed} 沒走到報告就結束\n`); });
