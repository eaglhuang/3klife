/**
 * RaidNeighborSim — v66 諸侯來攻玩家的試算（只新增工具，不改遊戲程式、不改存檔）。
 * 換季用真的 WorldRules：planLordSeason / runLordSeason / resolvePlayerDefense；
 * 開局用真的 createRivalWorld + backfillWorldCities；節奏用真的 PlayerWarPace（經 LordOptions 的 playerWarOpen）。
 * 只在「諸侯下令」前，mode=v66 時多過濾一道「打玩家的理由」（見 allowPlayerWar）；mode=base 完全不過濾。
 * 守城勝負：真實戰場在畫面端（BattleUIBridge），無法無頭跑，這裡用 r/(1+r) 當替身，數字只供相對比較。
 * 用法（工作樹根目錄，見 side-session-notes 的 v66 筆記）：
 *   node -r <3KLife>/node_modules/ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/RaidNeighborSim.ts [seeds=40] [mode=v66|base] [S=1] [W=0.6] [bad=-20] [pB=0.35] [pS=0.35] [pt=3000] [pg=400] [care=0] [seat=州id]
 * 輸出一行 JSON：每個出生地（州）的指標與整體平均。
 * v66 州收入：加 income=on（需 rule=neighbor 才會影響評分），輸入檔預設 tests/fixtures/v66-州收入輸入-1228.json，可用 incomeFile=路徑 覆寫；iW=0.2 為每單位收入分數加的機率。
 * 每列另有：lostRate2to5（被打下比率＝第2～5年被攻又失城÷被攻）、battlesY2to5、perYear、moneyCum5y／grainCum5y（錢糧累積，income=on 才有）。
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const path = require('path');

const root = path.resolve('.');
const req = (rel: string): any => require(path.join(root, rel));

const RULES: any = req('assets/resources/data/lord-brain.v1.json');
const GEO: any = req('assets/resources/data/world-geo.v1.json');
const OWNERS: any = req('assets/resources/data/world-city-start-owner.v1.json');
const PROFILES: any = req('assets/resources/data/world-stage/lord-personality.json');
const ROSTERS: any = req('assets/resources/data/rival-rosters.json');
const { buildLordSituation } = req('assets/scripts/shared/lords/LordOptions');
const { decideLordOrders } = req('assets/scripts/shared/lords/RuleBrain');
const { planLordSeason, resolvePlayerDefense, runLordSeason } = req('assets/scripts/shared/lords/WorldRules');
const { createRivalWorld } = req('assets/scripts/core/systems/RivalNations');
const { backfillWorldCities, worldSeed } = req('assets/scripts/core/world/WorldLordSeason');

const args: Record<string, string> = {};
for (const a of process.argv.slice(2)) { const i = a.indexOf('='); if (i > 0) args[a.slice(0, i)] = a.slice(i + 1); }
const SEEDS = Number(args.seeds ?? 40);
const YEARS = 5;
const SEASONS = YEARS * 4;
const BASE = args.mode === 'base';
const S = Number(args.S ?? 1);
const W = Number(args.W ?? 0.6);
const BAD = Number(args.bad ?? -20);
const PB = Number(args.pB ?? 0.35);
const PS = Number(args.pS ?? 0.35);
const PT0 = Number(args.pt ?? 3000);
const PG = Number(args.pg ?? 400);
const CARE = Number(args.care ?? 0);
/** v67 新規則（rule=neighbor）：玩家當一般鄰國評分。A0 基礎、AR 交情（每 -100 加這麼多，好感為負）、AS 兵力比（真兵力 / 玩家兵力 - 1） */
const RULE = args.rule ?? 'legacy';
const A0 = Number(args.a0 ?? 0.2);
const AR = Number(args.aR ?? 0.5);
const AS = Number(args.aS ?? 0.3);
/** v66 州收入（income=on 才啟用；預設 off，預設行為不變）。只在 rule=neighbor 的評分裡加減；IW 為每單位收入分數加多少機率 */
const INCOME_ON = args.income === 'on' || args.income === '1';
const INCOME_FILE = args.incomeFile ?? path.join(root, 'tests/fixtures/v66-州收入輸入-1228.json');
const IW = Number(args.iW ?? 0.2);
/** rule=seat 每季來攻機率的下限與上限 */
const PMIN = Number(args.pMin ?? 0.02);
const PMAX = Number(args.pMax ?? 0.5);

const PLAYER = 'player';
const MAP = { roads: GEO.roads };
const SEATS: string[] = args.seat ? [args.seat] : Object.keys(OWNERS.playerCities);

/** 玩家兵力替身：開局 PT0，每季加 PG（真實兵力在畫面端，這裡只給比較用） */
const playerForce = (season: number, garrison = 0): number => PT0 + PG * season + garrison;

/** 州收入：依輸入檔的公式（人口×係數^0.35 × 商業／土地影響 × 特產乘數）算出相對值，單位只供比較 */
type Income = { pop: number; money: number; grain: number };
function loadIncome(): Record<string, Income> {
    const raw = JSON.parse(require('fs').readFileSync(INCOME_FILE, 'utf8'));
    const out: Record<string, Income> = {};
    for (const st of raw.states) {
        const pop = st.pop_wan_parsed * st.decline;
        const k = Math.pow(pop, 0.35);
        out[st.id] = {
            pop,
            money: k * (1 + (0.3 * (st.commerce - 3)) / 2) * st.gold_mul,
            grain: k * (1 + (0.3 * (st.land - 3)) / 2) * st.food_mul,
        };
    }
    return out;
}
const INCOME: Record<string, Income> = INCOME_ON ? loadIncome() : {};
/** 根據地州的收入分數：人口、錢、糧三者相對全州平均的偏差取平均（> 0 比平均富庶） */
function incomeScoreOf(seat: string): number {
    const me = INCOME[seat];
    if (!me) return 0;
    const ids = Object.keys(INCOME);
    const avg = (k: keyof Income): number => ids.reduce((n, id) => n + INCOME[id][k], 0) / ids.length;
    return ((me.pop / avg('pop') - 1) + (me.money / avg('money') - 1) + (me.grain / avg('grain') - 1)) / 3;
}
/** 目前跑的根據地州的收入分數（runSeat 設定） */
let INCOME_SCORE = 0;

/** 穩定的 0～1 亂數（同一 key 永遠同值） */
function rnd(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

/** 開局：真的 createRivalWorld + backfillWorldCities，諸侯欄位照 stateOf 的對應做 */
function opening(seat: string): any {
    const nations = createRivalWorld().nations;
    const cities = backfillWorldCities(seat, nations);
    const lords: Record<string, any> = {};
    const rulers: Record<string, any> = {};
    for (const n of nations) {
        const officerIds: string[] = ROSTERS.nations[n.id]?.generals ?? [];
        lords[n.id] = {
            id: n.id, troops: Math.max(0, Math.floor(n.troops)), gold: Math.max(0, Math.floor(n.resources?.gold ?? 0)),
            food: Math.max(0, Math.floor(n.resources?.food ?? 0)), officerIds, fallen: false,
            playerRelation: n.relation + CARE, playerAllied: false,
            personality: PROFILES.nations[n.id]?.personality ?? {}, warAnyway: PROFILES.nations[n.id]?.warAnyway === true,
        };
        if (officerIds[0]) rulers[n.id] = { rulerId: officerIds[0], successions: 0 };
    }
    return { season: 0, lords, worldCities: cities, worldRulers: rulers, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {} };
}

/** 和玩家城相鄰、非空、非玩家、沒滅的勢力（照地圖道路） */
function playerNeighborLords(d: any): string[] {
    const mine = new Set(Object.entries(d.worldCities as Record<string, any>).filter(([, c]) => c.ownerId === PLAYER).map(([id]) => id));
    const out = new Set<string>();
    for (const r of GEO.roads as Array<{ from: string; to: string }>) {
        for (const [a, b] of [[r.from, r.to], [r.to, r.from]]) {
            if (!mine.has(a)) continue;
            const o = d.worldCities[b]?.ownerId;
            if (o && o !== PLAYER && d.lords[o] && !d.lords[o].fallen) out.add(o);
        }
    }
    return [...out].sort();
}

/** v67 新評分（可替換模組的預設之外的一種）：機率 = A0 + AR×(-交情/100) + AS×(真兵力比-1)，夾在 0～1；固定種子擲骰 */
function acceptNeighbor(d: any, lordId: string, seed: number, season: number): boolean {
    const L = d.lords[lordId];
    const ratio = L.troops / playerForce(season);
    const inc = INCOME_ON ? IW * INCOME_SCORE : 0;
    const p = Math.min(1, Math.max(0, A0 + AR * (-L.playerRelation / 100) + AS * (ratio - 1) + inc));
    return rnd(`${seed}|${season}|${lordId}|nb`) < p;
}

/**
 * v66 打玩家的理由（只在 mode=v66 用）：
 *  - 相對強：此家兵力 ≥ S × 「同一出生地其他鄰國」平均兵力（跟四周鄰國比，不是固定倍數）；
 *  - 關係差：交情 ≤ BAD；
 *  - 兩者都要先過「打得贏」：此家兵力 ≥ W × 玩家兵力（弱小鄰國即使關係差，也不來）。
 * 過了理由再擲骰（種子固定）。節奏上限仍由引擎的 playerWarOpen 另核。
 */
function allowPlayerWar(d: any, lordId: string, seed: number, season: number): boolean {
    const L = d.lords[lordId];
    const canWin = L.troops >= W * playerForce(season);
    if (!canWin) return false;
    const others = playerNeighborLords(d).filter((id) => id !== lordId);
    const mean = others.length > 0 ? others.reduce((n, id) => n + d.lords[id].troops, 0) / others.length : Infinity;
    const strong = others.length > 0 && L.troops >= S * mean;
    const bad = L.playerRelation <= BAD;
    if (!strong && !bad) return false;
    const p = strong && bad ? 1 - (1 - PS) * (1 - PB) : strong ? PS : PB;
    return rnd(`${seed}|${season}|${lordId}`) < p;
}

function runSeat(seat: string): Record<string, any> {
    let y2to5 = 0;
    const perYear = [0, 0, 0, 0];
    let zero2 = 0;
    let defWins = 0;
    let defLosses = 0;
    let battlesY2to5 = 0;
    let lossY2to5 = 0;
    let moneyCum = 0;
    let grainCum = 0;
    INCOME_SCORE = incomeScoreOf(seat);
    if (INCOME[seat]) {
        // 每季加一次（5 年 = 20 季）；每顆種子同一組值
        moneyCum = INCOME[seat].money * SEASONS;
        grainCum = INCOME[seat].grain * SEASONS;
    }
    const dg = { prop: 0, okp: 0, decl: 0, ratio: 0, rel: 0, pIncl: 0, by: {} as Record<string, number> };
    let nbMax = 0;
    let hostileNb = 0;
    for (let i = 1; i <= SEEDS; i++) {
        let s = opening(seat);
        let attacksY2to5 = 0;
        let zeroTwoYears = true;
        for (let season = 0; season < SEASONS; season++) {
            s = { ...s, season };
            if (season === 0) {
                const nb = playerNeighborLords(s);
                nbMax = Math.max(nbMax, nb.length);
                hostileNb = nb.filter((id) => s.lords[id].playerRelation <= BAD).length;
            }
            const seed = worldSeed(`sim${i}`, season);
            // rule=seat：每季對「這一州」擲一次（基礎＋收入加權），中了才從可宣戰的鄰國挑一家；沒挑中的諸侯本季不打玩家
            const toPlayer = (o: any): boolean => o.kind === 'declareWar' && o.targetLordId === PLAYER;
            const focus = (sit: any): any => ({ ...sit, options: sit.options.filter((o: any) => toPlayer(o) || !['declareWar', 'reinforce', 'garrison'].includes(o.kind)) });
            let chosen: string | null = null;
            if (RULE === 'seat') {
                const cand = Object.keys(s.lords).filter((id) => !s.lords[id].fallen).map((id) => ({ id, sheet: decideLordOrders(focus(buildLordSituation(s, id, MAP, RULES)), RULES) }))
                    .filter((c) => c.sheet.orders.some(toPlayer))
                    .map((c) => ({ id: c.id, w: Math.max(0.1, 1 + AR * (-s.lords[c.id].playerRelation / 100) + AS * (s.lords[c.id].troops / playerForce(season) - 1)) }));
                if (season >= 4) { dg.prop += cand.length > 0 ? 1 : 0; for (const c of cand) dg.by[c.id] = (dg.by[c.id] ?? 0) + 1; }
                const p = Math.min(PMAX, Math.max(PMIN, A0 + (INCOME_ON ? IW * INCOME_SCORE : 0)));
                if (cand.length > 0 && rnd(`${seed}|${season}|seat`) < p) {
                    let x = rnd(`${seed}|${season}|pick`) * cand.reduce((n, c) => n + c.w, 0);
                    chosen = cand[cand.length - 1].id;
                    for (const c of cand) { x -= c.w; if (x < 0) { chosen = c.id; break; } }
                }
            }
            const decide = (d: any, lordId: string): any => {
                if (RULE === 'seat') {
                    const sit = buildLordSituation(d, lordId, MAP, RULES);
                    return decideLordOrders(lordId === chosen ? focus(sit) : { ...sit, options: sit.options.filter((o: any) => !toPlayer(o)) }, RULES);
                }
                const sheet = decideLordOrders(buildLordSituation(d, lordId, MAP, RULES), RULES);
                if (BASE) return sheet;
                const gate = RULE === 'neighbor' ? (x: any, y: any, z: any, w: any) => acceptNeighbor(x, y, z, w) : allowPlayerWar;
                const orders = sheet.orders.filter((o: any) => {
                    if (!(o.kind === 'declareWar' && o.targetLordId === PLAYER)) return true;
                    const ok = gate(d, lordId, seed, season);
                    if (season >= 4) { dg.prop++; if (ok) dg.okp++; dg.ratio += d.lords[lordId].troops / playerForce(season); dg.rel += d.lords[lordId].playerRelation; dg.by[lordId] = (dg.by[lordId] ?? 0) + 1; }
                    return ok;
                });
                return orders.length === sheet.orders.length ? sheet : { ...sheet, orders };
            };
            const sheets = planLordSeason(s, decide, MAP, RULES, seed);
            const r = runLordSeason(s, sheets, MAP, RULES, seed);
            s = r.state;
            const declared = r.events.filter((e: any) => e.kind === 'warDeclared' && e.targetLordId === PLAYER).length;
            if (season >= 4) attacksY2to5 += declared;
            if (season >= 4) perYear[Math.floor(season / 4) - 1] += declared;
            if (season >= 4 && season < 12 && declared > 0) zeroTwoYears = false;
            // 守城：替身勝負（r/(1+r)），結算走真的 resolvePlayerDefense（守城不丟城）
            for (const w of s.worldWars.filter((q: any) => q.outcome === undefined && q.defenderId === PLAYER)) {
                const garrison = s.worldCities[w.cityId]?.garrison ?? 0;
                const att = Math.max(1, w.attackerTroops + w.allies.reduce((n: number, a: any) => n + a.troops, 0));
                const ratio = playerForce(season, garrison) / att;
                const won = rnd(`${i}|${season}|def|${w.warId}`) < ratio / (1 + ratio);
                if (won) defWins++; else defLosses++;
                if (season >= 4) { battlesY2to5++; if (!won) lossY2to5++; }
                s = resolvePlayerDefense(s, w.warId, won, Math.round(att * 0.3), RULES, 0, true).state;
            }
        }
        y2to5 += attacksY2to5;
        if (zeroTwoYears) zero2++;
    }
    const defTotal = defWins + defLosses;
    const r2 = (x: number): number => Math.round(x * 1000) / 1000;
    return {
        total2to5: r2(y2to5 / SEEDS),
        perYear: perYear.map((x) => r2(x / SEEDS)),
        zeroRateYear2and3: r2(zero2 / SEEDS),
        defWinRate: defTotal > 0 ? r2(defWins / defTotal) : -1,
        /** 被打下比率：第 2～5 年被攻又失城（守城敗，替身）÷ 被攻次數；keepCity=true 時城不真的丟，只計數 */
        lostRate2to5: battlesY2to5 > 0 ? r2(lossY2to5 / battlesY2to5) : -1,
        lostY2to5: r2(lossY2to5 / SEEDS),
        battlesY2to5: r2(battlesY2to5 / SEEDS),
        /** 錢糧累積（5 年，未扣戰損；income=on 才有值） */
        incomeScore: r2(INCOME_SCORE),
        moneyCum5y: INCOME_ON ? r2(moneyCum) : null,
        grainCum5y: INCOME_ON ? r2(grainCum) : null,
        diag: { prop: dg.prop / SEEDS, ok: dg.okp / SEEDS, ratio: r2(dg.ratio / Math.max(1, dg.prop)), rel: Math.round(dg.rel / Math.max(1, dg.prop)), by: dg.by }, nbList: playerNeighborLords(opening(seat)).map((id) => { const o = opening(seat); return `${id}:${o.lords[id].troops}/${o.lords[id].playerRelation}`; }),
        neighbors: nbMax,
        hostileNeighbors: hostileNb,
    };
}

const rows: Record<string, any> = {};
for (const seat of SEATS) rows[seat] = runSeat(seat);
const vals = Object.values(rows) as any[];
const mean = (k: string, pick: any[] = vals): number => Math.round((pick.reduce((n, v) => n + v[k], 0) / pick.length) * 1000) / 1000;
console.log(JSON.stringify({
    params: { mode: BASE ? 'base' : 'v66', rule: RULE, seeds: SEEDS, S, W, bad: BAD, pB: PB, pS: PS, pt: PT0, pg: PG, care: CARE, a0: A0, aR: AR, aS: AS, income: INCOME_ON ? 'on' : 'off', iW: IW },
    rows,
    overall: { total2to5: mean('total2to5'), zeroRateYear2and3: mean('zeroRateYear2and3'), defWinRate: mean('defWinRate', vals.filter((v) => v.defWinRate >= 0)), lostRate2to5: mean('lostRate2to5', vals.filter((v) => v.lostRate2to5 >= 0)) },
}));
