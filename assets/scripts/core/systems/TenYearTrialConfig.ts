// @spec-source → 子嗣十歲歷練四路大富翁與職業屬性規格書 §5（選路）、§6（盤面、機率、控骰）、§7（寶物）、§11.1（設定 JSON）
/**
 * TenYearTrialConfig — 十歲歷練設定的型別、驗證與種子推導（純邏輯，不依賴 cc）。
 *
 * - 數值一律來自 assets/resources/data/ten-year-trial.json，程式不寫死。
 * - loadTrialConfig() 驗證整份設定；壞檔回傳 errors 清單，不會默默用預設值補。
 * - deriveTrialSeed() 依 §4.4：HMAC-SHA256(key = WorldSeed, ClanUUID + ChildID + "TRIAL10" + TriggerSeason)。
 */
import { hmacSha256Hex } from '../../shared/foundation/Sha256';

export type TrialRouteId = 'martial' | 'leader' | 'civil' | 'mentor';
export const TRIAL_ROUTE_IDS: readonly TrialRouteId[] = ['martial', 'leader', 'civil', 'mentor'];

/** 五維（規格 §5.3 效果表用語）：str 武力、int 智力、lea 統率、cha 魅力、pol 政治 */
export type TrialStat = 'str' | 'int' | 'lea' | 'cha' | 'pol';
export const TRIAL_STATS: readonly TrialStat[] = ['str', 'int', 'lea', 'cha', 'pol'];

export type TrialCellType = 'start' | 'attr' | 'event' | 'treasure' | 'trial' | 'noble' | 'chance' | 'fork' | 'scenery' | 'end';
export const TRIAL_CELL_TYPES: readonly TrialCellType[] = [
    'start', 'attr', 'event', 'treasure', 'trial', 'noble', 'chance', 'fork', 'scenery', 'end',
];

export type TrialControlItemId = 'ITEM_DICE_FIX' | 'ITEM_DICE_DOUBLE' | 'ITEM_DICE_STEADY';

export interface TrialForkBranchDef { cells: TrialCellType[] }
export interface TrialForkDef { atCell: number; risky: TrialForkBranchDef; safe: TrialForkBranchDef }

export interface TrialEventDef {
    id: string;
    title: string;
    prompt: string;
    steady: { label: string };
    gamble: { label: string };
}

export interface TrialTreasureDef {
    id: string;
    name: string;
    rarity: number;
    effects: Partial<Record<TrialStat, number>>;
    flags: string[];
    extra?: { mentorAffinity?: number; awakenBiasPct?: number };
}

export interface TrialEndingOption { label: string; points: number }

export interface TrialPathDef {
    name: string;
    themeCopy: string;
    careerAttrTitle: string;
    mainStats: [TrialStat, TrialStat];
    specialties: [string, string];
    academyRecommend: string;
    cells: TrialCellType[];
    forks: TrialForkDef[];
    events: TrialEventDef[];
    treasures: TrialTreasureDef[];
    ending: { prompt: string; options: TrialEndingOption[] };
}

export interface TrialTierDef { id: string; name: string; points: number; weight: number }
export interface TrialGradeDef { id: string; name: string; min: number; routeTitle?: boolean }

export interface TenYearTrialConfig {
    version: 1;
    provisional: boolean;
    board: {
        cellsPerPath: number;
        bends: number;
        cellsPerBend: number;
        maxTurns: number;
        die: { faces: number };
        fork: { riskyLength: number; safeLength: number; riskyEventGambleLoseShiftPct: number };
        cellTypes: TrialCellType[];
        middleCounts: Partial<Record<TrialCellType, number>>;
    };
    controlItems: {
        maxPerTrip: number;
        items: { id: TrialControlItemId; name: string; kind: 'fix' | 'double' | 'd3'; zhTW: string }[];
        chanceGrantPool: TrialControlItemId[];
    };
    attrTiers: TrialTierDef[];
    riskyTierWeights: number[];
    treasureRarity: { rarity: number; name: string; weight: number }[];
    chance: { rerollWeight: number; controlItemWeight: number; refundWeight: number; refundPerTripMax: number };
    trial: {
        baseNumerator: number; denominator: number; minNumerator: number; maxNumerator: number;
        successPoints: number; failPoints: number; successTreasureChancePct: number;
    };
    noble: { mismatchPoints: number };
    event: {
        steadyPoints: number;
        gambleWinWeight: number; gambleLoseWeight: number;
        gambleWinPoints: number; gambleLosePoints: number;
        gambleExtraTreasureChancePct: number;
        riskyWinWeight: number; riskyLoseWeight: number;
        crossRouteChancePct: number; crossRoutePoints: number;
    };
    grades: TrialGradeDef[];
    specialty: {
        names: Record<string, string>;
        stat: Record<string, TrialStat>;
        gainNumerator: number; gainDenominator: number; cap: number;
    };
    statNames: Record<TrialStat, string>;
    routeNames: Record<TrialRouteId, string>;
    paths: Record<TrialRouteId, TrialPathDef>;
}

export type TrialConfigLoadResult =
    | { ok: true; config: TenYearTrialConfig }
    | { ok: false; errors: string[] };

/** §4.4 固定種子：HMAC-SHA256(key = WorldSeed, ClanUUID + ChildID + "TRIAL10" + TriggerSeason) */
export function deriveTrialSeed(worldSeed: string, clanUuid: string, childId: string, triggerSeason: number | string): string {
    return hmacSha256Hex(`${clanUuid}${childId}TRIAL10${triggerSeason}`, worldSeed);
}

type Loose = Record<string, any>;

function isObj(v: unknown): v is Loose {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isInt(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v);
}
function isNonEmptyStr(v: unknown): v is string {
    return typeof v === 'string' && v.trim().length > 0;
}

/** 驗證整份十歲歷練設定；回傳所有錯誤（不會只回第一個），避免企劃改一個數字要跑很多次才看到錯 */
export function loadTrialConfig(raw: unknown): TrialConfigLoadResult {
    const errors: string[] = [];
    if (!isObj(raw)) return { ok: false, errors: ['root: 必須是物件'] };
    const d = raw as Loose;

    if (d.version !== 1) errors.push('version: 必須為 1');

    // ── board ──
    const b = isObj(d.board) ? d.board : null;
    if (!b) errors.push('board: 缺少');
    else {
        if (b.cellsPerPath !== 24) errors.push('board.cellsPerPath: 必須為 24（§6.1）');
        if (!isInt(b.maxTurns) || b.maxTurns <= 0) errors.push('board.maxTurns: 必須為正整數');
        if (!isObj(b.die) || b.die.faces !== 6) errors.push('board.die.faces: 必須為 6（§6.3）');
        if (!isObj(b.fork) || !isInt(b.fork.riskyLength) || !isInt(b.fork.safeLength)) {
            errors.push('board.fork: 缺 riskyLength／safeLength');
        } else {
            if (b.fork.riskyLength !== 3) errors.push('board.fork.riskyLength: 規格為 3（§6.1）');
            if (b.fork.safeLength !== 5) errors.push('board.fork.safeLength: 規格為 5（§6.1）');
        }
        if (!isObj(b.middleCounts)) errors.push('board.middleCounts: 缺少');
    }

    // ── control items ──
    const ci = isObj(d.controlItems) ? d.controlItems : null;
    if (!ci) errors.push('controlItems: 缺少');
    else {
        if (!isInt(ci.maxPerTrip) || ci.maxPerTrip <= 0) errors.push('controlItems.maxPerTrip: 必須為正整數');
        if (!Array.isArray(ci.items) || ci.items.length !== 3) {
            errors.push('controlItems.items: 必須正好 3 種');
        } else {
            const ids: string[] = [];
            for (const it of ci.items) {
                if (!isObj(it) || !isNonEmptyStr(it.id) || !isNonEmptyStr(it.name) || !isNonEmptyStr(it.zhTW)) {
                    errors.push('controlItems.items: 欄位缺漏');
                    continue;
                }
                if (ids.indexOf(it.id) >= 0) errors.push(`controlItems.items: id 重複 ${it.id}`);
                ids.push(it.id);
                if (['fix', 'double', 'd3'].indexOf(it.kind) < 0) errors.push(`controlItems.items: kind 不合法 ${it.kind}`);
            }
        }
    }

    // ── probability tables (整數權重，總和必須 100) ──
    const checkWeights = (label: string, arr: unknown, len: number): void => {
        if (!Array.isArray(arr) || arr.length !== len) { errors.push(`${label}: 長度必須為 ${len}`); return; }
        let sum = 0;
        for (const w of arr) {
            if (!isInt(w) || w < 0) { errors.push(`${label}: 權重必須為非負整數`); return; }
            sum += w;
        }
        if (sum !== 100) errors.push(`${label}: 權重總和必須為 100，實際 ${sum}`);
    };
    if (!Array.isArray(d.attrTiers) || d.attrTiers.length !== 4) {
        errors.push('attrTiers: 必須 4 檔');
    } else {
        checkWeights('attrTiers.weight', d.attrTiers.map((t: Loose) => (isObj(t) ? t.weight : NaN)), 4);
        for (const t of d.attrTiers) {
            if (!isObj(t) || !isInt(t.points) || t.points < 0 || !isNonEmptyStr(t.name)) errors.push('attrTiers: 欄位不合法');
        }
    }
    checkWeights('riskyTierWeights', d.riskyTierWeights, 4);
    if (!Array.isArray(d.treasureRarity) || d.treasureRarity.length !== 4) {
        errors.push('treasureRarity: 必須 4 檔');
    } else {
        checkWeights('treasureRarity.weight', d.treasureRarity.map((t: Loose) => (isObj(t) ? t.weight : NaN)), 4);
        const rs = d.treasureRarity.map((t: Loose) => (isObj(t) ? t.rarity : NaN));
        if (JSON.stringify(rs) !== JSON.stringify([1, 2, 3, 4])) errors.push('treasureRarity: rarity 必須依序為 1,2,3,4');
    }
    if (!isObj(d.chance)) {
        errors.push('chance: 缺少');
    } else {
        checkWeights('chance', [d.chance.rerollWeight, d.chance.controlItemWeight, d.chance.refundWeight], 3);
        if (!isInt(d.chance.refundPerTripMax) || d.chance.refundPerTripMax < 0) errors.push('chance.refundPerTripMax: 必須為非負整數');
    }

    // ── trial / noble / event / specialty ──
    const tr = isObj(d.trial) ? d.trial : null;
    if (!tr) errors.push('trial: 缺少');
    else {
        if (!isInt(tr.denominator) || tr.denominator <= 0) errors.push('trial.denominator: 必須為正整數');
        if (!isInt(tr.minNumerator) || !isInt(tr.maxNumerator) || tr.minNumerator > tr.maxNumerator) {
            errors.push('trial.min/maxNumerator: 不合法');
        }
        if (!isInt(tr.baseNumerator)) errors.push('trial.baseNumerator: 必須為整數');
        if (!isInt(tr.successPoints) || !isInt(tr.failPoints)) errors.push('trial.successPoints/failPoints: 必須為整數');
        if (!isInt(tr.successTreasureChancePct) || tr.successTreasureChancePct < 0 || tr.successTreasureChancePct > 100) {
            errors.push('trial.successTreasureChancePct: 必須 0~100');
        }
    }
    if (!isObj(d.noble) || !isInt(d.noble.mismatchPoints)) errors.push('noble.mismatchPoints: 必須為整數');
    const ev = isObj(d.event) ? d.event : null;
    if (!ev) errors.push('event: 缺少');
    else {
        if (ev.gambleWinWeight + ev.gambleLoseWeight !== 100) errors.push('event.gamble 權重總和必須為 100');
        if (ev.riskyWinWeight + ev.riskyLoseWeight !== 100) errors.push('event.risky 權重總和必須為 100');
        if (!isInt(ev.steadyPoints) || !isInt(ev.gambleWinPoints) || !isInt(ev.gambleLosePoints) || !isInt(ev.crossRoutePoints)) {
            errors.push('event: 點數欄位必須為整數');
        }
        if (!isInt(ev.gambleExtraTreasureChancePct) || !isInt(ev.crossRouteChancePct)) errors.push('event: 機率欄位必須為整數百分比');
    }
    const sp = isObj(d.specialty) ? d.specialty : null;
    if (!sp) errors.push('specialty: 缺少');
    else {
        if (!isInt(sp.cap) || sp.cap < 0) errors.push('specialty.cap: 必須為非負整數');
        if (!isInt(sp.gainNumerator) || !isInt(sp.gainDenominator) || sp.gainDenominator <= 0) errors.push('specialty.gain: 不合法');
    }

    // ── grades ──
    if (!Array.isArray(d.grades) || d.grades.length !== 4) {
        errors.push('grades: 必須 4 級');
    } else {
        let prev = Infinity;
        for (const g of d.grades) {
            if (!isObj(g) || !isInt(g.min) || !isNonEmptyStr(g.id)) { errors.push('grades: 欄位不合法'); break; }
            if (g.min >= prev) errors.push('grades: min 必須嚴格遞減');
            prev = g.min;
        }
        if (d.grades[3] && d.grades[3].min !== 0) errors.push('grades: 最低級 min 必須為 0');
    }

    // ── paths ──
    const statSet: string[] = TRIAL_STATS.slice();
    const cellSet: string[] = TRIAL_CELL_TYPES.slice();
    if (!isObj(d.paths)) {
        errors.push('paths: 缺少');
    } else {
        for (const route of TRIAL_ROUTE_IDS) {
            const p = d.paths[route];
            if (!isObj(p)) { errors.push(`paths.${route}: 缺少`); continue; }
            const where = `paths.${route}`;
            if (!isNonEmptyStr(p.name) || !isNonEmptyStr(p.careerAttrTitle)) errors.push(`${where}: 名稱缺漏`);
            if (!Array.isArray(p.mainStats) || p.mainStats.length !== 2 || p.mainStats.some((s: unknown) => statSet.indexOf(s as string) < 0)) {
                errors.push(`${where}.mainStats: 必須為兩個合法五維`);
            }
            if (!Array.isArray(p.specialties) || p.specialties.length !== 2 || p.specialties.some((s: unknown) => !(isObj(sp) && isObj(sp.names) && typeof (sp.names as Loose)[s as string] === 'string'))) {
                errors.push(`${where}.specialties: 必須為兩個已定義專長`);
            }
            validatePathCells(where, p, errors, cellSet, d.board);
            validateEvents(where, p.events, errors);
            validateTreasures(where, p.treasures, errors, statSet);
            if (!isObj(p.ending) || !Array.isArray(p.ending.options) || p.ending.options.length !== 3) {
                errors.push(`${where}.ending.options: 必須 3 個選項`);
            } else {
                for (const o of p.ending.options) {
                    if (!isObj(o) || !isNonEmptyStr(o.label) || !isInt(o.points) || o.points < 0) errors.push(`${where}.ending: 選項不合法`);
                }
            }
        }
    }

    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, config: raw as TenYearTrialConfig };
}

function validatePathCells(where: string, p: Loose, errors: string[], cellSet: string[], board: Loose): void {
    if (!Array.isArray(p.cells) || p.cells.length !== 24) {
        errors.push(`${where}.cells: 必須正好 24 格`);
        return;
    }
    if (p.cells[0] !== 'start' || p.cells[23] !== 'end') errors.push(`${where}.cells: 第 0 格必須 start、第 23 格必須 end`);
    const counts: Record<string, number> = {};
    for (let i = 0; i < p.cells.length; i++) {
        const t = p.cells[i];
        if (cellSet.indexOf(t) < 0) { errors.push(`${where}.cells[${i}]: 未知格子類型 ${String(t)}`); continue; }
        if (i > 0 && i < 23) {
            if (t === 'start' || t === 'end') errors.push(`${where}.cells[${i}]: 中間不可為 ${t}`);
            counts[t] = (counts[t] || 0) + 1;
        }
    }
    const want = isObj(board) && isObj(board.middleCounts) ? board.middleCounts : {};
    for (const k of Object.keys(want)) {
        if ((counts[k] || 0) !== want[k]) errors.push(`${where}.cells: ${k} 應有 ${want[k]} 格，實際 ${counts[k] || 0}`);
    }
    if (!Array.isArray(p.forks) || p.forks.length !== 2) {
        errors.push(`${where}.forks: 必須正好 2 處`);
        return;
    }
    for (const f of p.forks) {
        if (!isObj(f) || !isInt(f.atCell) || f.atCell < 1 || f.atCell > 22 || p.cells[f.atCell] !== 'fork') {
            errors.push(`${where}.forks: atCell 必須指向 fork 格`);
            continue;
        }
        const r = isObj(f.risky) && Array.isArray(f.risky.cells) ? f.risky.cells : null;
        const s = isObj(f.safe) && Array.isArray(f.safe.cells) ? f.safe.cells : null;
        if (!r || r.length !== 3) errors.push(`${where}.forks: 險路必須 3 格`);
        if (!s || s.length !== 5) errors.push(`${where}.forks: 穩路必須 5 格`);
        for (const arr of [r || [], s || []]) {
            for (const t of arr) {
                if (cellSet.indexOf(t) < 0 || t === 'start' || t === 'end' || t === 'fork') errors.push(`${where}.forks: 分岔段格類型不合法 ${String(t)}`);
            }
        }
    }
}

function validateEvents(where: string, events: unknown, errors: string[]): void {
    if (!Array.isArray(events) || events.length < 1) { errors.push(`${where}.events: 至少 1 條`); return; }
    const ids: string[] = [];
    for (const e of events) {
        if (!isObj(e) || !isNonEmptyStr(e.id) || !isNonEmptyStr(e.title) || !isNonEmptyStr(e.prompt)
            || !isObj(e.steady) || !isNonEmptyStr(e.steady.label) || !isObj(e.gamble) || !isNonEmptyStr(e.gamble.label)) {
            errors.push(`${where}.events: 欄位缺漏`);
            continue;
        }
        if (ids.indexOf(e.id) >= 0) errors.push(`${where}.events: id 重複 ${e.id}`);
        ids.push(e.id);
    }
}

function validateTreasures(where: string, treasures: unknown, errors: string[], statSet: string[]): void {
    if (!Array.isArray(treasures) || treasures.length < 1) { errors.push(`${where}.treasures: 至少 1 件`); return; }
    const ids: string[] = [];
    const rarities: number[] = [];
    for (const t of treasures) {
        if (!isObj(t) || !isNonEmptyStr(t.id) || !isNonEmptyStr(t.name) || !isInt(t.rarity) || t.rarity < 1 || t.rarity > 4) {
            errors.push(`${where}.treasures: 欄位不合法`);
            continue;
        }
        if (ids.indexOf(t.id) >= 0) errors.push(`${where}.treasures: id 重複 ${t.id}`);
        ids.push(t.id);
        if (rarities.indexOf(t.rarity) < 0) rarities.push(t.rarity);
        if (!isObj(t.effects)) { errors.push(`${where}.treasures.${t.id}: effects 缺漏`); continue; }
        for (const k of Object.keys(t.effects)) {
            if (statSet.indexOf(k) < 0 || !isInt(t.effects[k]) || t.effects[k] < 0) errors.push(`${where}.treasures.${t.id}: effects 不合法`);
        }
    }
    for (let r = 1; r <= 4; r++) {
        if (rarities.indexOf(r) < 0) errors.push(`${where}.treasures: 缺少稀有度 ${r} 的寶物`);
    }
}
