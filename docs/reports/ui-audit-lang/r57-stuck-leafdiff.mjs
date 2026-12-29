// r57-stuck-leafdiff.mjs — 逐葉節點差異（leaf-level diff）
// 用法：node r57-stuck-leafdiff.mjs <讀入前.json> <讀入後.json>
// 計法：
//   1. 遞迴展開成「葉節點」。葉 = 非物件非陣列的值（字串、數字、布林、null），
//      以及空物件 {} / 空陣列 []（整個當一片葉，以 JSON 字串比較）。
//   2. 路徑：物件用 .key；陣列內若元素是物件且有字串 id，用 [id=xxx] 對齊（主計法）；
//      否則用 [索引]。主計法不受陣列順序位移影響（例如 roster 刪一人、末尾加一人）。
//   3. 以路徑對齊兩邊的葉：只在後檔 → 「新增」；只在前檔 → 「刪除」；
//      兩邊都有但 JSON 字串不同（型別不同也算）→ 「改值」。
//   4. 主計法輸出差異清單（依路徑排序）與三類數量、總數。
//      另附「位置對齊」總數（[索引] 版）作對照，只印總數，不列清單。
import { readFileSync } from 'node:fs';

const [, , beforePath, afterPath] = process.argv;
if (!beforePath || !afterPath) {
  console.error('用法：node r57-stuck-leafdiff.mjs <before.json> <after.json>');
  process.exit(2);
}
const before = JSON.parse(readFileSync(beforePath, 'utf8'));
const after = JSON.parse(readFileSync(afterPath, 'utf8'));

const isContainer = (v) => v !== null && typeof v === 'object';
const isEmpty = (v) => isContainer(v) && (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0);

function leaves(value, byId, path = '', out = new Map()) {
  if (!isContainer(value) || isEmpty(value)) {
    out.set(path || '$', JSON.stringify(value));
    return out;
  }
  if (Array.isArray(value)) {
    const ids = value.map((v) => (isContainer(v) && typeof v.id === 'string' ? v.id : null));
    const unique = byId && ids.every((x) => x !== null) && new Set(ids).size === ids.length;
    value.forEach((v, i) => leaves(v, byId, `${path}[${unique ? 'id=' + ids[i] : i}]`, out));
  } else {
    for (const k of Object.keys(value)) leaves(value[k], byId, path ? `${path}.${k}` : k, out);
  }
  return out;
}

function diff(byId) {
  const L1 = leaves(before, byId);
  const L2 = leaves(after, byId);
  const out = [];
  for (const p of new Set([...L1.keys(), ...L2.keys()])) {
    const inB = L1.has(p);
    const inA = L2.has(p);
    if (inB && !inA) out.push({ path: p, before: L1.get(p), after: null, type: '刪除' });
    else if (!inB && inA) out.push({ path: p, before: null, after: L2.get(p), type: '新增' });
    else if (L1.get(p) !== L2.get(p)) out.push({ path: p, before: L1.get(p), after: L2.get(p), type: '改值' });
  }
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { L1, L2, out };
}

const main = diff(true);
const cnt = { 新增: 0, 刪除: 0, 改值: 0 };
for (const d of main.out) cnt[d.type]++;

console.log(`前檔葉節點數：${main.L1.size}`);
console.log(`後檔葉節點數：${main.L2.size}`);
console.log('--- 差異清單（主計法：陣列以 id 對齊）：路徑 | 類型 | 前值 | 後值 ---');
for (const d of main.out) console.log(`${d.path} | ${d.type} | ${d.before ?? '-'} | ${d.after ?? '-'}`);
console.log('--- 總數（主計法）---');
console.log(`新增 ${cnt.新增}，刪除 ${cnt.刪除}，改值 ${cnt.改值}`);
console.log(`總差異數：${main.out.length}`);

const pos = diff(false);
console.log(`--- 對照：位置對齊（陣列以索引）總差異數：${pos.out.length}（新增 ${pos.out.filter((d) => d.type === '新增').length}，刪除 ${pos.out.filter((d) => d.type === '刪除').length}，改值 ${pos.out.filter((d) => d.type === '改值').length}）---`);

// 傅肜→傅彤 改名對照：把後檔 id=fu-tong 的路徑換成 id=fu-shou 再比，看同一筆記錄內真正改了哪些葉
const FU_OLD = 'id=fu-shou', FU_NEW = 'id=fu-tong';
const rn = { 新增: 0, 刪除: 0, 改值: 0 };
const fuList = [];
{
  const L1 = leaves(before, true);
  const L2 = new Map([...leaves(after, true)].map(([p, v]) => [p.replace(FU_NEW, FU_OLD), v]));
  for (const p of new Set([...L1.keys(), ...L2.keys()])) {
    if (!p.includes(FU_OLD) && !p.includes('fu-shou') && !p.includes('fu-tong')) continue;
    const inB = L1.has(p), inA = L2.has(p);
    let t = null;
    if (inB && !inA) t = '刪除'; else if (!inB && inA) t = '新增'; else if (L1.get(p) !== L2.get(p)) t = '改值';
    if (t) { rn[t]++; fuList.push(`${p.replace(FU_OLD, 'fu-*')} | ${t} | ${L1.get(p) ?? '-'} | ${L2.get(p) ?? '-'}`); }
  }
}
console.log(`--- 傅肜→傅彤 同筆記錄內對照（後檔 fu-tong 對回 fu-shou 路徑）：新增 ${rn.新增}，刪除 ${rn.刪除}，改值 ${rn.改值} ---`);
for (const l of fuList) console.log(l);
