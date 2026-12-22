/**
 * 生活圈 200 市民 × 100 天模擬（PROG-2-12626）。只讀遊戲程式與資料，不改任何遊戲檔。
 *
 * 直接呼叫真實模組：StreetNeedBook／pickNeedVenue（四需求）、LifeEnergyVenueBias.pickRestBias、LifeEnergyBook、
 * LifeScheduleModel.scheduledSceneFor（作息）、StreetShopEnterModel.planShopVisit（進店機率）、ShopConsume.consumeAtShop（雜貨／茶館消費）。
 * 個性選場所 pickPersonaVenue 取自 PR #5205（分支 life-persona-venue @734c495db8），
 * 以唯讀複製放在本檔下方與 tools_node/sim-life-citizens-persona.json（來源註明於檔內）。
 *
 * 用法（專案根目錄）：
 *   node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/sim-life-citizens.ts [--seeds=50] [--procs=N] [--small] [--core] [--out=檔.json]
 * 環境變數 TS_NODE_PROJECT=tsconfig.test.json（本檔會自行補上）。
 * 子程序以 PRIORITY_LOW 優先權啟動、同時最多核心數一半，結束後檢查全數退出；只管理自己啟動的程序。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fork, ChildProcess } from 'child_process';
import { StreetNeedBook, pickNeedVenue, NEED_KEYS, DEFAULT_STREET_NEED } from '../assets/scripts/ui/life/StreetNeedBook';
import type { NeedKey } from '../assets/scripts/ui/life/StreetNeedBook';
import { pickRestBias } from '../assets/scripts/core/life/LifeEnergyVenueBias';
import { DEFAULT_LIFE_ENERGY, LifeEnergyBook } from '../assets/scripts/core/life/LifeEnergy';
import { scheduledSceneFor } from '../assets/scripts/ui/life/LifeScheduleModel';
import type { LifeScheduleFile } from '../assets/scripts/ui/life/LifeScheduleModel';
import { slotOfSeq } from '../assets/scripts/core/life/LifeClock';
import { resolveProfile } from '../assets/scripts/core/life/LifeFactors';
import { planShopVisit } from '../assets/scripts/ui/life/StreetShopEnterModel';
import { hash01 } from '../assets/scripts/shared/presentation/symbol/QSymbolSystem';
import { consumeAtShop } from '../assets/scripts/core/life/ShopConsume';
import type { ShopConsumeRule } from '../assets/scripts/core/life/ShopConsume';

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'resources', 'data');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));

// ───────────────────────── 取自 PR #5205（唯讀複製） ─────────────────────────
interface PersonaVenueConfig { chance: number; default: Record<string, number>; generals: Record<string, Record<string, number>> }
/** 來源：origin/life-persona-venue @734c495db8 assets/scripts/ui/life/StreetPersonaVenue.ts（未改邏輯）。 */
function pickPersonaVenue(generalId: string, candidates: string[], rng: () => number, config: PersonaVenueConfig): string | undefined {
    if (candidates.length === 0) return undefined;
    const table = config.generals[generalId] ?? config.default;
    const weighted = candidates.map((k) => ({ k, w: typeof table[k] === 'number' && table[k] > 0 ? table[k] : 0 })).filter((x) => x.w > 0);
    if (weighted.length === 0) return undefined;
    const gate = Math.min(1, Math.max(0, config.chance));
    if (!(rng() < gate)) return undefined;
    const total = weighted.reduce((s, x) => s + x.w, 0);
    const target = Math.min(0.999999999, Math.max(0, rng())) * total;
    let acc = 0;
    for (const x of weighted) { acc += x.w; if (target < acc) return x.k; }
    return weighted[weighted.length - 1].k;
}

// ───────────────────────── 設定與假設 ─────────────────────────
const STREET = readJson('street-qhead-proto.json');
const PROFILE_FILE = readJson('life-profile.json');
const SCHEDULE = readJson('life-schedule-config.json') as LifeScheduleFile;
const SCENES: any[] = readJson('life-scenes.json').scenes;
const CONSUME_RULES: Record<string, ShopConsumeRule & { kind: string }> = readJson('life-shop-consume.json').shops;
const PERSONA: PersonaVenueConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'sim-life-citizens-persona.json'), 'utf8'));
const NEED_CFG = DEFAULT_STREET_NEED;
const VENUE_KEYS: string[] = Object.keys(STREET.venues);
const ROLE_POOL: string[] = (STREET.cast as any[]).map((c) => c.role || 'stroller'); // 真實 cast 的角色比例
const SEEDED_PERSONAS = Object.keys(PERSONA.generals);

export const DAYS = 100;
export const CITIZENS = 200;
const SLOTS_PER_DAY = 7;
const SLOT_SEC = 90;
/** 假設：一季 30 個生活日（現有程式無此常數；只影響作息抽籤種子的季數與雜貨／茶館每季次數上限）。 */
const DAYS_PER_QUARTER = 30;
const WARMUP_DAYS = 5;

export type Mode = 'faithful' | 'nosched' | 'nosched-nopersona';
export interface EconScenario { name: string; goodsRetailPerDay: number; priceMul: number }
/** 假設：市民收入（每日產出之零售價值，賣給商家）與消費金額（需求店進店價）。現有程式無此定義。 */
export const ECON: Record<string, EconScenario> = {
    low: { name: '緊縮（收入低、物價高）', goodsRetailPerDay: 20, priceMul: 1.5 },
    mid: { name: '基準', goodsRetailPerDay: 40, priceMul: 1.0 },
    high: { name: '寬鬆（收入高、物價低）', goodsRetailPerDay: 80, priceMul: 0.7 },
};
/** 使用者裁定：收購價＝賣價 60%、市場交易稅 5%。 */
const BUY_BACK_RATE = 0.6;
const TAX_RATE = 0.05;
const START_GOLD = 100;
/** 假設：只有「滿足四需求的店」收費；其他店免費（會低估支出）。雜貨／茶館用真實 life-shop-consume.json。 */
const ASSUMED_PRICE: Record<string, number> = { mkt_tavern: 12, mkt_inn: 8, mkt_bath: 8, mkt_bookshop: 12, mkt_guild: 4 };
const BROKE_BELOW = 20; // 金幣 < 20 視為「付不起一般消費」

export interface RunSpec { mode: Mode; econ: string; visits: number; seed: number }

// ───────────────────────── 單次模擬 ─────────────────────────
interface Citizen { id: string; tpl: string; role: string; persona: boolean; chrono: any; affinity: Record<string, number>; venue: string }

function buildCitizens(seed: number): Citizen[] {
    const tplPool = Object.keys(PROFILE_FILE.generals);
    const out: Citizen[] = [];
    for (let i = 0; i < CITIZENS; i++) {
        // 前 14 位固定為有個性表的武將，其餘從 275 份喜好資料抽
        const tpl = i < SEEDED_PERSONAS.length ? SEEDED_PERSONAS[i] : tplPool[Math.floor(hash01(`${seed}:tpl:${i}`) * tplPool.length)];
        const role = ROLE_POOL[Math.floor(hash01(`${seed}:role:${i}`) * ROLE_POOL.length)];
        const prof = resolveProfile(PROFILE_FILE, tpl);
        out.push({ id: `s${seed}c${i}`, tpl, role, persona: tpl in PERSONA.generals, chrono: prof.chronotype, affinity: prof.affinityScene, venue: STREET.plazaVenue });
    }
    return out;
}

function pct(sorted: number[], p: number): number { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0; }

export function runOne(spec: RunSpec): Record<string, number> {
    const econ = ECON[spec.econ];
    const cits = buildCitizens(spec.seed);
    const needBook = new StreetNeedBook(NEED_CFG);
    const energy = new LifeEnergyBook(DEFAULT_LIFE_ENERGY);
    const wallet = new Map<string, number>(); // 單位：分（整數，確保守恆）
    const season = new Map<string, number>(); // `${id}|${shop}|${quarter}` → 次數
    let till = 0, tax = 0; // 商家（可為負）、稅庫
    cits.forEach((c) => wallet.set(c.id, START_GOLD * 100));
    const initialTotal = START_GOLD * 100 * CITIZENS;
    const R: Record<string, number> = {};
    const add = (k: string, v: number) => { R[k] = (R[k] ?? 0) + v; };

    // 每位市民的累計
    const nCount = cits.length;
    const cnt = {
        zero: NEED_KEYS.map(() => new Array(nCount).fill(0)), low: NEED_KEYS.map(() => new Array(nCount).fill(0)), full: NEED_KEYS.map(() => new Array(nCount).fill(0)),
        sum: NEED_KEYS.map(() => new Array(nCount).fill(0)), sat: NEED_KEYS.map(() => new Array(nCount).fill(0)),
        socVenueVisits: new Array(nCount).fill(0), visitsAll: new Array(nCount).fill(0), entries: new Array(nCount).fill(0), brokeDays: new Array(nCount).fill(0),
    };
    const venueEntries: Record<string, number> = {};
    const venueVisits: Record<string, number> = {};
    let poorRefusals = 0, purchases = 0, limitRefusals = 0, satisfiedWhileBroke = 0;
    let prevSum = initialTotal, maxRel = 0, relSum = 0;
    const SAMPLE_DAYS = [0, 9, 29, 59, 99];
    let sampledSlots = 0;

    for (let d = 0; d < DAYS; d++) {
        const quarter = 1 + Math.floor(d / DAYS_PER_QUARTER);
        const dayInQ = d % DAYS_PER_QUARTER;
        for (let s = 0; s < SLOTS_PER_DAY; s++) {
            const slotSeq = dayInQ * SLOTS_PER_DAY + s;
            const slot = slotOfSeq(slotSeq);
            const gSlot = d * SLOTS_PER_DAY + s;
            for (let ci = 0; ci < nCount; ci++) {
                const a = cits[ci];
                for (let v = 0; v < spec.visits; v++) {
                    const elapsed = gSlot * SLOT_SEC + v * (SLOT_SEC / spec.visits);
                    // ── pickVenue（與 StreetQHeadProto.pickVenue 同順序；nosched 模式略過作息）
                    let venue: string | undefined;
                    if (spec.mode === 'faithful') {
                        const sc = scheduledSceneFor(SCHEDULE, { generalId: a.id, quarter, slotSeq, slot, affinityScene: a.affinity });
                        if (sc) venue = STREET.venues[sc] ? sc : STREET.plazaVenue;
                    }
                    if (!venue) {
                        const keys = VENUE_KEYS.filter((k) => k !== a.venue);
                        const r = hash01(`${a.id}:${Math.floor(elapsed * 3)}`);
                        const low = needBook.lowest(a.id, NEED_CFG);
                        venue = low ? pickNeedVenue(low.need, keys, () => r, NEED_CFG) : undefined;
                        if (!venue && spec.mode !== 'nosched-nopersona') {
                            let seq = 0;
                            const pr = () => hash01(`${a.id}:persona:${Math.floor(elapsed * 3)}:${seq++}`);
                            venue = pickPersonaVenue(a.tpl, keys, pr, PERSONA);
                        }
                        if (!venue) venue = pickRestBias(keys, energy.level(a.id), () => r, DEFAULT_LIFE_ENERGY);
                    }
                    a.venue = venue;
                    cnt.visitsAll[ci]++;
                    venueVisits[venue] = (venueVisits[venue] ?? 0) + 1;
                    if (NEED_CFG.needScenes.social.indexOf(venue) >= 0) cnt.socVenueVisits[ci]++;
                    // ── enterShop
                    const stay = planShopVisit(STREET, a.id, venue, a.role, Math.floor(elapsed));
                    if (stay === null) continue;
                    cnt.entries[ci]++;
                    venueEntries[venue] = (venueEntries[venue] ?? 0) + 1;
                    NEED_KEYS.forEach((k, ki) => {
                        if (NEED_CFG.needScenes[k].indexOf(venue as string) >= 0) { needBook.satisfy(a.id, k, NEED_CFG.satisfyAmount, NEED_CFG); cnt.sat[ki][ci]++; }
                    });
                    // ── 消費（假設）
                    let price = 0; // 分
                    const rule = CONSUME_RULES[venue];
                    if (rule) {
                        const key = `${a.id}|${venue}|${quarter}`;
                        const w = wallet.get(a.id) as number;
                        const scaled: ShopConsumeRule = { ...rule, goldCost: Math.round(rule.goldCost * econ.priceMul) };
                        const taxFee = Math.round(scaled.goldCost * 100 * TAX_RATE);
                        // 真實 consumeAtShop 做上限與餘額檢查（餘額含稅）
                        const res = consumeAtShop({
                            rule: scaled, countSoFar: season.get(key) ?? 0, mood: 0,
                            wallet: { balance: () => (w - taxFee) / 100, spend: () => true },
                        });
                        if (res.ok) { price = scaled.goldCost * 100; season.set(key, (season.get(key) ?? 0) + 1); }
                        else if (res.reason === 'limit') limitRefusals++;
                        else if (res.reason === 'poor') poorRefusals++;
                    } else if (ASSUMED_PRICE[venue]) {
                        const p = Math.round(ASSUMED_PRICE[venue] * econ.priceMul * 100);
                        const w = wallet.get(a.id) as number;
                        if (w >= p + Math.round(p * TAX_RATE)) price = p; else poorRefusals++;
                    }
                    if (price > 0) {
                        const t = Math.round(price * TAX_RATE);
                        wallet.set(a.id, (wallet.get(a.id) as number) - price - t);
                        till += price; tax += t; purchases++;
                    } else if (ASSUMED_PRICE[venue] || rule) satisfiedWhileBroke++; // 需求被滿足但沒付錢（沒錢或超次數）
                }
                // 一天一次：賣出當日產出（收購價 60%，賣方付 5% 稅）
                if (s === 2) {
                    const gross = Math.round(econ.goodsRetailPerDay * 100 * BUY_BACK_RATE);
                    const t = Math.round(gross * TAX_RATE);
                    wallet.set(a.id, (wallet.get(a.id) as number) + gross - t);
                    till -= gross; tax += t;
                }
                // 時段結算（StreetQHeadProto.settleEnergy）
                const sc = SCENES.find((x) => x.id === a.venue);
                if (sc) energy.applySlot(a.id, sc, slot, a.chrono);
                needBook.tick(a.id, 1, NEED_CFG);
                if (d >= WARMUP_DAYS) {
                    const nv = needBook.get(a.id);
                    NEED_KEYS.forEach((k, ki) => {
                        const x = nv[k];
                        cnt.sum[ki][ci] += x;
                        if (x <= 0) cnt.zero[ki][ci]++;
                        if (x < NEED_CFG.lowThreshold) cnt.low[ki][ci]++;
                        if (x >= 70) cnt.full[ki][ci]++;
                    });
                }
            }
            if (d >= WARMUP_DAYS) sampledSlots++;
        }
        // ── 日結：守恆、分位數
        let sumW = 0; const ws: number[] = [];
        cits.forEach((c, ci) => { const w = wallet.get(c.id) as number; sumW += w; ws.push(w); if (d >= WARMUP_DAYS && w < BROKE_BELOW * 100) cnt.brokeDays[ci]++; });
        if (sumW + till + tax !== initialTotal) throw new Error(`守恆失敗 seed=${spec.seed} day=${d}: ${sumW}+${till}+${tax} != ${initialTotal}`);
        const rel = Math.abs(sumW - prevSum) / Math.max(1, prevSum);
        maxRel = Math.max(maxRel, rel); relSum += rel; prevSum = sumW;
        if (SAMPLE_DAYS.indexOf(d) >= 0) {
            ws.sort((x, y) => x - y);
            R[`money.d${d + 1}.sum`] = sumW / 100; R[`money.d${d + 1}.p10`] = pct(ws, 0.1) / 100; R[`money.d${d + 1}.p50`] = pct(ws, 0.5) / 100;
            R[`money.d${d + 1}.p90`] = pct(ws, 0.9) / 100; R[`money.d${d + 1}.max`] = ws[ws.length - 1] / 100; R[`money.d${d + 1}.broke`] = ws.filter((x) => x < BROKE_BELOW * 100).length / nCount;
            R[`money.d${d + 1}.till`] = till / 100; R[`money.d${d + 1}.tax`] = tax / 100;
        }
    }
    R['money.maxDailyRelChange'] = maxRel; R['money.meanDailyRelChange'] = relSum / DAYS;
    R['money.chronicBrokeFrac'] = cnt.brokeDays.filter((x) => x >= 0.5 * (DAYS - WARMUP_DAYS)).length / nCount;
    R['money.conserved'] = 1;
    R['eco.poorRefusals'] = poorRefusals; R['eco.limitRefusals'] = limitRefusals; R['eco.purchases'] = purchases; R['eco.satisfiedWithoutPaying'] = satisfiedWhileBroke;

    // ── 需求統計（每位市民比例，再統計）
    const slotsPerCit = sampledSlots;
    const STUCK = 0.8; // 長期卡死：≥80% 取樣時段
    NEED_KEYS.forEach((k, ki) => {
        const z = cnt.zero[ki].map((x) => x / slotsPerCit), l = cnt.low[ki].map((x) => x / slotsPerCit), f = cnt.full[ki].map((x) => x / slotsPerCit);
        R[`need.${k}.mean`] = cnt.sum[ki].reduce((p, x) => p + x, 0) / (slotsPerCit * nCount);
        R[`need.${k}.zeroSlotFrac`] = z.reduce((p, x) => p + x, 0) / nCount;
        R[`need.${k}.lowSlotFrac`] = l.reduce((p, x) => p + x, 0) / nCount;
        R[`need.${k}.fullSlotFrac`] = f.reduce((p, x) => p + x, 0) / nCount;
        R[`need.${k}.stuckZeroCitFrac`] = z.filter((x) => x >= STUCK).length / nCount;
        R[`need.${k}.stuckLowCitFrac`] = l.filter((x) => x >= STUCK).length / nCount;
        R[`need.${k}.stuckFullCitFrac`] = f.filter((x) => x >= STUCK).length / nCount;
        R[`need.${k}.satPerDay`] = cnt.sat[ki].reduce((p, x) => p + x, 0) / nCount / DAYS;
    });
    R['need.anyStuckZeroCitFrac'] = cits.filter((_, ci) => NEED_KEYS.some((_k, ki) => cnt.zero[ki][ci] / slotsPerCit >= STUCK)).length / nCount;
    // ── 分組：角色、個性、晝夜型
    const groups: Record<string, number[]> = {};
    cits.forEach((c, ci) => {
        (groups[`role.${c.role}`] ??= []).push(ci);
        (groups[`chrono.${c.chrono}`] ??= []).push(ci);
        if (c.persona) (groups[`persona.${c.tpl}`] ??= []).push(ci);
        if (c.role === 'stroller') {
            // 只看會進店的角色，排除 drinker／jumper 永遠不進店的干擾
            (groups[`S.chrono.${c.chrono}`] ??= []).push(ci);
            (groups[`S.tavernAffinity.${c.affinity['mkt_tavern'] ? 'yes' : 'no'}`] ??= []).push(ci);
            if (c.persona) (groups[`S.persona.${c.tpl}`] ??= []).push(ci);
        }
    });
    Object.keys(groups).forEach((g) => {
        const idx = groups[g];
        R[`grp.${g}.n`] = idx.length;
        NEED_KEYS.forEach((k, ki) => {
            R[`grp.${g}.${k}.zeroFrac`] = idx.reduce((p, ci) => p + cnt.zero[ki][ci] / slotsPerCit, 0) / idx.length;
            R[`grp.${g}.${k}.lowFrac`] = idx.reduce((p, ci) => p + cnt.low[ki][ci] / slotsPerCit, 0) / idx.length;
            R[`grp.${g}.${k}.mean`] = idx.reduce((p, ci) => p + cnt.sum[ki][ci] / slotsPerCit, 0) / idx.length;
        });
        R[`grp.${g}.entriesPerDay`] = idx.reduce((p, ci) => p + cnt.entries[ci], 0) / idx.length / DAYS;
        R[`grp.${g}.socVenueVisitFrac`] = idx.reduce((p, ci) => p + cnt.socVenueVisits[ci] / Math.max(1, cnt.visitsAll[ci]), 0) / idx.length;
        R[`grp.${g}.socialStuckZeroFrac`] = idx.filter((ci) => cnt.zero[NEED_KEYS.indexOf('social')][ci] / slotsPerCit >= STUCK).length / idx.length;
    });
    // 場所佔比（造成誰名望低的線索）
    const totV = Object.keys(venueVisits).reduce((p, k) => p + venueVisits[k], 0);
    const totE = Object.keys(venueEntries).reduce((p, k) => p + venueEntries[k], 0);
    Object.keys(venueVisits).forEach((k) => { R[`venue.${k}.visitFrac`] = venueVisits[k] / totV; R[`venue.${k}.entryFrac`] = (venueEntries[k] ?? 0) / Math.max(1, totE); });
    return R;
}

// ───────────────────────── 多程序排程 ─────────────────────────
const NODE_FLAGS = ['-r', 'ts-node/register/transpile-only', '-r', path.join(ROOT, 'tests', 'register-cc-test-stub.js'), '-r', path.join(ROOT, 'tests', 'register-tsconfig-test-paths.js')];

function stats(xs: number[]): { min: number; p5: number; med: number; p95: number; max: number; mean: number } {
    const s = xs.slice().sort((a, b) => a - b);
    return { min: s[0], p5: pct(s, 0.05), med: pct(s, 0.5), p95: pct(s, 0.95), max: s[s.length - 1], mean: s.reduce((a, b) => a + b, 0) / s.length };
}

async function main(): Promise<void> {
    const arg = (n: string, d?: string) => { const m = process.argv.find((x) => x.startsWith(`--${n}=`)); return m ? m.split('=')[1] : d; };
    const small = process.argv.includes('--small');
    const core = process.argv.includes('--core'); // 只跑基準經濟、每時段 3 次的三種模式（150 次）
    const nSeeds = Number(arg('seeds', small ? '3' : '50'));
    // 同時最多 2 個子程序（協調者上限），優先權 PRIORITY_LOW（讓路給測試與合併）
    const procs = Math.max(1, Math.min(Number(arg('procs', '2')), 2));
    const seeds = Array.from({ length: nSeeds }, (_, i) => 1001 + i * 37); // 固定種子表
    const specs: RunSpec[] = [];
    const modes: Mode[] = ['faithful', 'nosched', 'nosched-nopersona'];
    for (const mode of modes) for (const econ of core ? ['mid'] : Object.keys(ECON)) for (const seed of seeds) specs.push({ mode, econ, visits: 3, seed });
    // 每時段拜訪次數敏感度（只跑基準經濟）
    if (!core) for (const mode of ['faithful', 'nosched'] as Mode[]) for (const visits of [2, 5]) for (const seed of seeds) specs.push({ mode, econ: 'mid', visits, seed });
    const chunks: RunSpec[][] = Array.from({ length: Math.min(procs, specs.length) }, () => []);
    specs.forEach((sp, i) => chunks[i % chunks.length].push(sp));

    const results: Array<{ spec: RunSpec; r: Record<string, number> }> = [];
    const children: ChildProcess[] = [];
    const t0 = Date.now();
    await Promise.all(chunks.map((chunk) => new Promise<void>((resolve, reject) => {
        const child = fork(__filename, ['--worker'], { execArgv: NODE_FLAGS, env: { ...process.env, TS_NODE_PROJECT: path.join(ROOT, 'tsconfig.test.json') } });
        children.push(child);
        try { if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW); } catch { /* 無權限就維持預設 */ }
        child.on('message', (m: any) => { if (m.done) { child.disconnect(); } else if (m.error) reject(new Error(m.error)); else results.push(m); });
        child.on('exit', () => resolve());
        child.on('error', reject);
        child.send({ chunk });
    })));
    // 確認自己啟動的子程序都已退出
    const alive = children.filter((c) => c.pid && (() => { try { process.kill(c.pid as number, 0); return true; } catch { return false; } })());
    console.error(`子程序 ${children.length} 個，結束後仍存活 ${alive.length} 個；${results.length}/${specs.length} 次完成，用時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
    if (results.length !== specs.length) throw new Error('有模擬未完成');

    // 彙整：每個設定（mode|econ|visits）對所有種子取範圍
    const byCfg: Record<string, Array<Record<string, number>>> = {};
    results.forEach(({ spec, r }) => (byCfg[`${spec.mode}|${spec.econ}|v${spec.visits}`] ??= []).push(r));
    const agg: Record<string, Record<string, ReturnType<typeof stats>>> = {};
    Object.keys(byCfg).forEach((cfg) => {
        const keys = new Set<string>(); byCfg[cfg].forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
        agg[cfg] = {};
        keys.forEach((k) => { agg[cfg][k] = stats(byCfg[cfg].map((r) => r[k] ?? 0)); });
    });
    const out = arg('out');
    const payload = { seeds, days: DAYS, citizens: CITIZENS, agg };
    if (out) fs.writeFileSync(out, JSON.stringify(payload));
    else console.log(JSON.stringify(payload));
}

if (process.argv.includes('--worker')) {
    process.on('message', (m: any) => {
        try {
            const outRes: any[] = [];
            for (const spec of m.chunk as RunSpec[]) { const r = runOne(spec); process.send!({ spec, r }); outRes.push(1); }
            process.send!({ done: true });
        } catch (e: any) { process.send!({ error: String(e && e.stack || e) }); }
    });
} else if (require.main === module) {
    main().catch((e) => { console.error(e); process.exit(1); });
}
