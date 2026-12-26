#!/usr/bin/env node
/**
 * 天下征戰「雙方都能包圍」規則模擬（提案用，不接遊戲、不寫任何檔）。
 * 用法：node tools_node/sim-conquest-siege.js [每個根據地跑幾局，預設 100]
 * 只讀 world-geo.v1.json、world-city-owner.v1.json、hall-map-events.json。
 * 戰鬥勝負是簡化機率，不是遊戲的戰鬥公式；沒算兵、糧、金錢、武將傷病。
 * 守方開場士氣對勝率的影響是暫定換算（正式規格由戰場專家定），不是另一個戰力倍率功能。
 */
const path = require('path');
const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (f) => require(path.join(DATA, f));
const geo = read('world-geo.v1.json');
const seats = read('hall-map/hall-map-events.json').nationSeats;
const enclaves = read('world-city-owner.v1.json').overrides;
const city = Object.fromEntries(geo.cities.map((c) => [c.id, c]));
const IDS = geo.cities.map((c) => c.id);
const ADJ = Object.fromEntries(IDS.map((i) => [i, new Set()]));
for (const r of geo.roads) { ADJ[r.from].add(r.to); ADJ[r.to].add(r.from); }

const provinceNation = {};
for (const [n, p] of Object.entries(seats)) provinceNation[p] = provinceNation[p] || n;
const BASE = Object.fromEntries(IDS.map((i) => [i, enclaves[i] || provinceNation[city[i].province]]));
// 開局修正（提案）：南蠻寨、廣陵照現有資料會一開局就斷線被圍
BASE.nanzhai = 'liuzhang';
const ORDER = ['famous', 'mid', 'small', 'port', 'pass']; // AI 主城失守後的接替順序
const START = {
    sili: ['luoyang', 'hulao', 'henei'], yu: ['xuchang', 'runan'], yan: ['chenliu', 'puyang'], xu: ['xiapi', 'tan'],
    qing: ['linzi', 'beihai'], ji: ['ye', 'julu'], you: ['jicheng', 'zhuo'], bing: ['jinyang', 'pingyang', 'changzi'],
    liang: ['wuwei', 'anding'], yi: ['chengdu', 'jianguan', 'hanzhong'], jing: ['xiangyang', 'wan'], yang: ['jianye', 'lujiang'], jiao: ['panyu', 'hepu'],
};
const HOMES = {
    dongzhuo: ['luoyang', 'changan'], lvbu: ['jinyang', 'yanmen'], sunjian: ['xuchang', 'shouchun'], gongsunzan: ['jicheng', 'yangle'],
    mateng: ['wuwei', 'jincheng'], liuzhang: ['chengdu', 'jiangzhou'], liubiao: ['xiangyang', 'jiangling'], nanman: ['panyu', 'cangwu'],
    wei: ['chenliu', 'dongping'], yuan: ['ye', 'nanpi'], wu: ['jianye', 'shanyin'], kongrong: ['linzi', 'donglai'], shu: ['xiapi', 'guangling'], taoqian: ['pengcheng'],
};
// 敵方性格：每季宣戰機率、交戰中想出兵的機率（提案值）
const AI = {
    dongzhuo: [0.10, 0.7], lvbu: [0.12, 0.7], wei: [0.08, 0.6], sunjian: [0.08, 0.6], gongsunzan: [0.08, 0.6], yuan: [0.08, 0.6],
    mateng: [0.05, 0.5], nanman: [0.05, 0.5], wu: [0.02, 0.3], taoqian: [0.02, 0.3], shu: [0.02, 0.2], kongrong: [0.02, 0.2],
    liubiao: [0.02, 0.2], liuzhang: [0.02, 0.2],
};
const TIER_DEF = { famous: -0.15, pass: -0.15, mid: -0.05, port: 0, small: 0.05 }; // 攻方勝率修正
/** 模擬用：被圍守方開場士氣低，勝率換算成戰力比 0.75＋士氣÷400（敵我同一個；暫定） */
const siegeMult = (morale) => 0.75 + morale / 400;
/** 雙方戰力各乘 0.8～1.2 亂數（同現有自動迎戰）時，戰力比 r 的攻方勝率 */
function ratioWin(r) { let w = 0; for (let i = 0; i < 200; i++) { const u = 0.8 + 0.4 * (i + 0.5) / 200; w += clamp((1.2 - u / r) / 0.4, 0, 1); } return w / 200; }
const memo = new Map();
function withSiege(p, morale) {
    if (morale >= 100) return p;
    const key = p.toFixed(3) + ':' + morale;
    if (!memo.has(key)) {
        let lo = 0.67, hi = 1.5;
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ratioWin(mid) < p) lo = mid; else hi = mid; }
        memo.set(key, clamp(ratioWin(lo / siegeMult(morale)), 0, 1));
    }
    return memo.get(key);
}
const TIER_FOOD = { famous: 4, mid: 3, small: 2, pass: 5, port: 3 };

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function groups(owners) {
    const left = new Set(IDS); const out = [];
    while (left.size) {
        const s = left.values().next().value; left.delete(s);
        const owner = owners[s]; const cities = [s]; const q = [s];
        while (q.length) for (const y of ADJ[q.pop()]) if (left.has(y) && owners[y] === owner) { left.delete(y); cities.push(y); q.push(y); }
        out.push({ owner, cities });
    }
    return out;
}
/**
 * 敵我共用的唯一判定。同勢力相連的城是一群；群外鄰城只要有願意通商的勢力（結盟或邦交友好）就不算圍。
 * 一般城：這群走不到主城＝被圍。
 * 主城（總PM 12/26 定案「看整群」）：主城這一群含主城不超過 HOME_GROUP_MAX 座、沒有通商對象、
 * 群外每一座鄰城都在交戰中的敵人手上＝被圍。和遊戲端 core/world/SiegeRules.ts 同一套規則。
 * trades(a, b)＝b 願不願意跟 a 通商；war(a, b)＝兩家是否交戰中。
 */
const HOME_GROUP_MAX = 3;
function besiegedCities(owners, homeOf, trades, war) {
    const out = new Set();
    for (const g of groups(owners)) {
        const hasHome = g.cities.includes(homeOf[g.owner]);
        if (hasHome && g.cities.length > HOME_GROUP_MAX) continue;
        const open = g.cities.some((c) => [...ADJ[c]].some((y) => owners[y] !== g.owner && trades(g.owner, owners[y])));
        if (open) continue;
        if (hasHome) {
            const outer = g.cities.flatMap((c) => [...ADJ[c]]).filter((y) => owners[y] !== g.owner);
            if (!outer.length || !outer.every((y) => war(g.owner, owners[y]))) continue;
        }
        out.add(g);
    }
    return out;
}
const citiesOf = (set) => new Set([...set].flatMap((g) => g.cities));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function setup(seat) {
    const owners = { ...BASE };
    if (seat !== 'xu') owners.guangling = 'wu';
    for (const c of START[seat]) owners[c] = 'player';
    const homeOf = { player: START[seat][0] };
    for (const [n, l] of Object.entries(HOMES)) homeOf[n] = l.find((c) => owners[c] === n);
    return { owners, homeOf };
}

function run(seat, seed, o) {
    const r = rng(seed);
    const { owners, homeOf } = setup(seat);
    const atWar = new Set();
    // 模擬裡沒有送禮、結盟，所以預設誰都不通商；neutralTrades＝改成「沒交戰就算通商」的對照組
    const war = (a, b) => (a === 'player' && atWar.has(b)) || (b === 'player' && atWar.has(a)); // 他國之間第一期不互打
    const trades = (a, b) => o.neutralTrades && !war(a, b);
    const besiegedNow = () => besiegedCities(owners, homeOf, trades, war);
    let pending = null; // 12 城後：上一季預警、本季開戰的那一家
    let homeStreak = 0;
    let marks = new Set(); // 上季末就符合被圍條件的「城:城主」；下一季才生效
    const state = Object.fromEntries(IDS.map((i) => [i, { morale: 100, food: TIER_FOOD[city[i].tier] }]));
    const takenAt = {};
    let threats = [];
    const stat = { lost: 0, taken: 0, everBesieged: false, besiegedSeasons: 0, homeSieged: 0, homeLongest: 0, aiHomeSieged: 0, aiBesiegedSeasons: 0, attacks: 0, homeLost: 0, byYear: [0, 0, 0, 0, 0] };
    const mine = () => IDS.filter((i) => owners[i] === 'player');
    const winP = (base, target) => withSiege(clamp(base + TIER_DEF[city[target].tier], 0.05, 0.95), state[target].morale);
    const capture = (target, by) => {
        const from = owners[target]; owners[target] = by; state[target] = { morale: 100, food: TIER_FOOD[city[target].tier] };
        if (target === homeOf.player) stat.homeLost++;
        if (from !== 'player' && homeOf[from] === target) {
            homeOf[from] = IDS.filter((i) => owners[i] === from).sort((a, b) => ORDER.indexOf(city[a].tier) - ORDER.indexOf(city[b].tier) || a.localeCompare(b))[0];
        }
    };
    for (let season = 1; season <= 20; season++) {
        // 1. 玩家回合
        for (let k = 0; k < (o.policy === 'normal' ? o.sorties : 0); k++) {
            const held = mine();
            const targets = [...new Set(held.flatMap((c) => [...ADJ[c]]))].filter((c) => owners[c] !== 'player').sort();
            if (!targets.length) break;
            const besieged = citiesOf(besiegedNow());
            const wars = new Set(targets.map((c) => owners[c]).filter((n) => atWar.has(n))).size;
            const score = (c) => {
                let s = TIER_DEF[city[c].tier] * 4;
                if (threats.some((t) => t.from === c)) s += 3; // 打掉敵軍出發城
                if ([...ADJ[c]].some((y) => besieged.has(y) && owners[y] === 'player')) s += 4; // 解圍
                if (besieged.has(homeOf.player) && ADJ[homeOf.player].has(c)) s += 6; // 先解主城
                if (atWar.has(owners[c])) s += 1; else if (wars >= 2) s -= 5; // 不想同時開太多戰線
                return s + r() * 0.5;
            };
            const best = targets.map((c) => [score(c), c]).sort((a, b) => b[0] - a[0])[0];
            if (best[0] < -3) break;
            const t = best[1];
            atWar.add(owners[t]);
            if (r() < winP(o.playerWin, t)) { capture(t, 'player'); takenAt[t] = season; stat.taken++; }
        }
        // 2. 上一季點名的敵軍到了（出發城被玩家拿走就取消）
        for (const th of threats) {
            if (owners[th.target] !== 'player' || owners[th.from] !== th.by) continue;
            stat.attacks++; stat.byYear[Math.floor((season - 1) / 4)]++;
            if (r() < winP(o.aiWin, th.target)) { capture(th.target, th.by); stat.lost++; }
        }
        threats = [];
        // 3. 敵方宣戰與點名下季目標（第 o.protect 季起）
        const big = o.coalition > 0 && mine().length >= o.coalition; // 玩家坐大：鄰國一起開戰
        if (season >= o.protect) {
            const held = mine();
            const adjacent = [...new Set(held.flatMap((c) => [...ADJ[c]]).map((c) => owners[c]))].filter((n) => n !== 'player').sort();
            // 坐大後：先預警一季，下一季才開戰，一次只多一家（相鄰城最多的那家，同數照 id）；這段期間不另外擲骰宣戰
            if (pending) { atWar.add(pending); pending = null; }
            if (big) {
                const touching = (n) => IDS.filter((c) => owners[c] === n && [...ADJ[c]].some((y) => owners[y] === 'player')).length;
                pending = adjacent.filter((n) => !atWar.has(n)).sort((a, b) => touching(b) - touching(a) || a.localeCompare(b))[0] || null;
            } else for (const n of adjacent) if (!atWar.has(n) && r() < AI[n][0]) atWar.add(n);
            const willing = adjacent.filter((n) => atWar.has(n) && r() < AI[n][1]).map((n) => [r(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
            const now = citiesOf(besiegedNow());
            for (const n of willing) {
                if (threats.length >= o.cap) break;
                const cand = held.filter((c) => c !== homeOf.player && [...ADJ[c]].some((y) => owners[y] === n) && !threats.some((t) => t.target === c));
                if (!cand.length) continue;
                const score = (c) => {
                    const after = { ...owners, [c]: n };
                    const cuts = [...citiesOf(besiegedCities(after, homeOf, trades, war))].filter((x) => after[x] === 'player' && !now.has(x)).length;
                    return cuts * 3 + (now.has(c) ? 2 : 0) + (takenAt[c] && season - takenAt[c] <= 4 ? 2 : 0) + TIER_DEF[city[c].tier] * 10;
                };
                const target = cand.map((c) => [score(c), c]).sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]))[0][1];
                threats.push({ by: n, target, from: [...ADJ[target]].filter((y) => owners[y] === n).sort()[0] });
            }
        }
        // 4. 季末包圍結算（敵我同一支函式、同一套數字；同一受圍群存糧平均）
        const now = [...besiegedNow()];
        const sieges = new Set(now.map((g) => ({ owner: g.owner, cities: g.cities.filter((c) => marks.has(c + ':' + g.owner)) })).filter((g) => g.cities.length));
        marks = new Set(now.flatMap((g) => g.cities.map((c) => c + ':' + g.owner)));
        const hit = citiesOf(sieges);
        if (hit.has(homeOf.player)) { stat.homeSieged++; homeStreak++; stat.homeLongest = Math.max(stat.homeLongest, homeStreak); } else homeStreak = 0;
        stat.aiHomeSieged += Object.entries(homeOf).filter(([n, c]) => n !== 'player' && c && owners[c] === n && hit.has(c)).length;
        for (const g of sieges) {
            const share = Math.floor(g.cities.reduce((n, c) => n + state[c].food, 0) / g.cities.length);
            for (const c of g.cities) state[c].food = share;
        }
        for (const c of IDS) {
            const s = state[c];
            if (hit.has(c)) {
                s.morale = Math.max(20, s.morale - (s.food > 0 ? 15 : 30)); s.food = Math.max(0, s.food - 1);
                if (owners[c] === 'player') { stat.everBesieged = true; stat.besiegedSeasons++; } else stat.aiBesiegedSeasons++;
            } else { s.morale = Math.min(100, s.morale + 20); s.food = Math.min(TIER_FOOD[city[c].tier], s.food + 1); }
        }
    }
    return { ...stat, cities: mine().length, start: START[seat].length };
}

const RUNS = Number(process.argv[2]) || 100;
function summarize(o, seatsList = Object.keys(START)) {
    const all = [];
    seatsList.forEach((seat, si) => { for (let i = 0; i < RUNS; i++) all.push(run(seat, (si + 1) * 100003 + i, o)); });
    const q = (p) => all.map((x) => x.cities).sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(p * all.length))];
    const avg = (k) => (all.reduce((s, x) => s + Number(x[k]), 0) / all.length).toFixed(1);
    return {
        n: all.length, p10: q(0.1), median: q(0.5), p90: q(0.9), min: q(0),
        '只剩主城%': Math.round(100 * all.filter((x) => x.cities === 1).length / all.length), '丟主城': all.reduce((n, x) => n + x.homeLost, 0),
        '曾被圍%': Math.round(100 * all.filter((x) => x.everBesieged).length / all.length),
        '主城曾被圍%': Math.round(100 * all.filter((x) => x.homeSieged > 0).length / all.length), '主城被圍季': avg('homeSieged'), '主城最長連圍': Math.max(...all.map((x) => x.homeLongest)),
        '敵主城被圍季': avg('aiHomeSieged'), '我方被圍城季': avg('besiegedSeasons'), '敵方被圍城季': avg('aiBesiegedSeasons'), '被攻次數': avg('attacks'), '丟城': avg('lost'), '拿城': avg('taken'),
    };
}
// 建議值
const DEFAULT = { policy: 'normal', neutralTrades: false, cap: 2, protect: 5, playerWin: 0.6, aiWin: 0.45, sorties: 2, coalition: 12 };
const show = (title, rows) => { console.log('\n## ' + title); console.table(Object.fromEntries(rows.map(([k, o]) => [k, summarize({ ...DEFAULT, ...o })]))); };
show('建議值（敵全部合計每季最多 2 路、第 5 季起點名、玩家 12 城起每季多一家開戰、先預警一季）', [['不出手', { policy: 'passive' }], ['正常玩', {}]]);
show('通商認定對照', [['不出手 沒交戰就算通商', { policy: 'passive', neutralTrades: true }], ['正常玩 沒交戰就算通商', { neutralTrades: true }]]);
show('雪球煞車', [['沒有坐大開戰', { coalition: 0 }], ['8 城起就逐家開戰', { coalition: 8 }], ['玩家每季只出征 1 次', { sorties: 1 }]]);
show('敵方每季路數與保護期', [
    ['正常玩 1路', { cap: 1 }], ['正常玩 3路', { cap: 3 }], ['正常玩 每家1路不設總上限', { cap: 99 }],
    ['不出手 無保護', { policy: 'passive', protect: 1 }], ['正常玩 無保護', { protect: 1 }],
]);
show('勝率敏感度（正常玩）', [['我弱 0.45／敵強 0.55', { playerWin: 0.45, aiWin: 0.55 }], ['我強 0.75／敵弱 0.35', { playerWin: 0.75, aiWin: 0.35 }]]);
const years = [0, 0, 0, 0, 0]; let count = 0;
Object.keys(START).forEach((seat, si) => { for (let i = 0; i < RUNS; i++) { run(seat, (si + 1) * 100003 + i, DEFAULT).byYear.forEach((v, y) => { years[y] += v; }); count++; } });
console.log('\n## 正常玩：各年每季平均被打次數', years.map((v) => (v / count / 4).toFixed(2)).join(' / '));
console.log('## 開局被圍的城', Object.keys(START).map((seat) => { const { owners, homeOf } = setup(seat); return seat + ':' + [...citiesOf(besiegedCities(owners, homeOf, () => false, () => false))].join(','); }).join(' '));
console.log('## 開局就假設全部交戰（最壞情況）被圍的城', Object.keys(START).map((seat) => { const { owners, homeOf } = setup(seat); return seat + ':' + [...citiesOf(besiegedCities(owners, homeOf, () => false, (a, b) => a !== b))].join(','); }).join(' '));
console.log('## 只有 1 座鄰城的城', IDS.filter((c) => ADJ[c].size === 1).join(',') || '無');
console.log('## 被圍守方士氣 → 原本 45% 的攻方勝率', [100, 85, 70, 55, 20].map((m) => m + '→' + Math.round(100 * withSiege(0.45, m)) + '%').join(' '));
console.log('\n## 各根據地（建議值）');
console.table(Object.fromEntries(Object.keys(START).flatMap((s) => [[s + ' 不出手', summarize({ ...DEFAULT, policy: 'passive' }, [s])], [s + ' 正常玩', summarize(DEFAULT, [s])]])));
