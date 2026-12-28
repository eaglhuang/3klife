// @spec-source → 子嗣十歲歷練四路大富翁與職業屬性規格書 §5.2–5.5（路線）、§6.1–6.6（盤面、擲骰、控骰、機率、終點）、§7.1–7.3（產出）、§4.4（固定種子）
/**
 * TenYearTrialEngine — 十歲歷練大富翁的純邏輯引擎（不依賴 cc、不含 UI、不寫存檔）。
 *
 * - 所有隨機都走 DeterministicRngSession（shared/foundation），狀態只有 (seedHex, stepIndex)。
 * - 每個函式都回傳新的 state（深拷貝），失敗時回傳原 state 與 reason，不會半途改壞資料。
 * - 事件格的結果以「效果」物件回傳（result.effects），不直接改 UI。
 * - 不做價格、不做存檔欄位、不接既有系統。
 */
import { DeterministicRngSession, RngSessionState, isValidSeedHex } from '../../shared/foundation/DeterministicRng';
import {
    TenYearTrialConfig, TrialCellType, TrialRouteId, TrialStat, TRIAL_ROUTE_IDS, TRIAL_STATS,
} from './TenYearTrialConfig';

export type TrialPhase = 'roll' | 'fork' | 'event' | 'ending' | 'done';
export type TrialBranch = 'risky' | 'safe';

export interface TrialTrackCell {
    type: TrialCellType;
    /** 主線格序號（0~23）；分岔段格為 null */
    trunk: number | null;
    branch: TrialBranch | null;
}

export interface TrialMoveRecord { from: number; to: number; counted: boolean }

export interface TrialState {
    version: 1;
    path: TrialRouteId;
    rng: RngSessionState;
    /** 已計入的回合數（bonus roll 不計） */
    turn: number;
    /** 目前所在 track 索引 */
    pos: number;
    track: TrialTrackCell[];
    phase: TrialPhase;
    pendingEventId: string | null;
    pendingRisky: boolean;
    bonusRoll: boolean;
    lastMove: TrialMoveRecord | null;
    /** 職業屬性點數，四路各 0~100；本趟只有 path 那一路會大量累積 */
    attr: Record<TrialRouteId, number>;
    /** 專長點數（key 為 config.specialty.names 的 key） */
    specialties: Record<string, number>;
    /** 已獲得的寶物 id（依序） */
    treasures: string[];
    /** 寶物帶來的學府事件旗標（去重、依序） */
    flags: string[];
    controlStock: Record<string, number>;
    controlUsed: number;
    refundTokens: number;
    refundGranted: number;
    forkChoices: TrialBranch[];
    childStats: Record<TrialStat, number>;
    birthGiftRoute: TrialRouteId | null;
    /** 結算後才有：S／A／B／C */
    grade: string | null;
    routeTitle: string | null;
}

export interface TrialStartInput {
    path: TrialRouteId;
    seedHex: string;
    childStats: Record<TrialStat, number>;
    /** 出生禮路引指定的路線（沒有則 null） */
    birthGiftRoute?: TrialRouteId | null;
    /** 開局持有的控骰道具（例如路引附的 1 張） */
    startItems?: Partial<Record<string, number>>;
}

export interface TrialActionResult {
    ok: boolean;
    reason?: string;
    state: TrialState;
    roll?: number;
    from?: number;
    to?: number;
    cellType?: TrialCellType;
    /** 事件格或機緣格等即時效果的描述（純資料） */
    effects?: TrialEffect[];
}

/** 事件與格子結算的效果（純資料，UI 自行呈現） */
export type TrialEffect =
    | { kind: 'attr'; route: TrialRouteId; points: number }
    | { kind: 'specialty'; key: string; points: number }
    | { kind: 'treasure'; id: string; rarity: number }
    | { kind: 'flag'; flag: string }
    | { kind: 'controlItem'; id: string }
    | { kind: 'refundToken' }
    | { kind: 'bonusRoll' }
    /** 事件「搏」的結果（勝／敗）；穩取不會有這個效果 */
    | { kind: 'eventGamble'; won: boolean }
    | { kind: 'trialResult'; success: boolean; checkNumerator: number; denominator: number };

// ───────────────────────── 建立 ─────────────────────────

function clone<T>(v: T): T {
    return JSON.parse(JSON.stringify(v)) as T;
}

function fail(state: TrialState, reason: string): TrialActionResult {
    return { ok: false, reason, state };
}

function buildTrack(config: TenYearTrialConfig, path: TrialRouteId): TrialTrackCell[] {
    return config.paths[path].cells.map((type, i) => ({ type, trunk: i, branch: null }));
}

/** 建立一趟歷練的初始 state；設定或輸入不合法時回傳 ok:false */
export type TrialCreateResult = { ok: true; state: TrialState } | { ok: false; reason: string };

export function createTrial(config: TenYearTrialConfig, input: TrialStartInput): TrialCreateResult {
    if (TRIAL_ROUTE_IDS.indexOf(input.path) < 0) return { ok: false, reason: 'bad-path' };
    if (!isValidSeedHex(input.seedHex)) return { ok: false, reason: 'bad-seed' };
    for (const s of TRIAL_STATS) {
        const v = input.childStats ? input.childStats[s] : undefined;
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return { ok: false, reason: `bad-stat:${s}` };
    }
    const attr = { martial: 0, leader: 0, civil: 0, mentor: 0 } as Record<TrialRouteId, number>;
    const specialties: Record<string, number> = {};
    for (const k of Object.keys(config.specialty.names)) specialties[k] = 0;
    const stock: Record<string, number> = {};
    for (const it of config.controlItems.items) stock[it.id] = 0;
    const startItems = input.startItems || {};
    for (const k of Object.keys(startItems)) {
        const n = startItems[k];
        if (stock[k] === undefined || typeof n !== 'number' || !Number.isInteger(n) || n < 0) {
            return { ok: false, reason: `bad-start-item:${k}` };
        }
        stock[k] = n;
    }
    const state: TrialState = {
        version: 1,
        path: input.path,
        rng: { seedHex: input.seedHex, stepIndex: 0 },
        turn: 0,
        pos: 0,
        track: buildTrack(config, input.path),
        phase: 'roll',
        pendingEventId: null,
        pendingRisky: false,
        bonusRoll: false,
        lastMove: null,
        attr,
        specialties,
        treasures: [],
        flags: [],
        controlStock: stock,
        controlUsed: 0,
        refundTokens: 0,
        refundGranted: 0,
        forkChoices: [],
        childStats: { str: input.childStats.str, int: input.childStats.int, lea: input.childStats.lea, cha: input.childStats.cha, pol: input.childStats.pol },
        birthGiftRoute: input.birthGiftRoute ?? null,
        grade: null,
        routeTitle: null,
    };
    return { ok: true, state };
}

// ───────────────────────── 擲骰 ─────────────────────────

/**
 * 擲骰並移動一步（一回合）。opts.item 為控骰道具（先扣庫存再擲骰）；
 * opts.fixValue 只用於定骰符；opts.refund 使用回補券，讓上一次移動作廢後重擲。
 */
export function takeTurn(
    config: TenYearTrialConfig,
    state: TrialState,
    opts: { item?: string; fixValue?: number; refund?: boolean } = {},
): TrialActionResult {
    if (state.phase !== 'roll') return fail(state, 'wrong-phase');
    const s = clone(state);
    const rng = DeterministicRngSession.restore(s.rng);
    const effects: TrialEffect[] = [];

    if (opts.refund) {
        if (!s.lastMove || s.refundTokens <= 0) return fail(state, 'no-refund-token');
        s.refundTokens -= 1;
        s.pos = s.lastMove.from;
        if (s.lastMove.counted) s.turn -= 1;
        s.lastMove = null;
    }

    // 道具檢查（扣庫存與擲骰在同一筆）
    let itemDef: { id: string; kind: string } | null = null;
    if (opts.item !== undefined) {
        itemDef = config.controlItems.items.find(it => it.id === opts.item) || null;
        if (!itemDef) return fail(state, 'unknown-item');
        if (s.controlUsed >= config.controlItems.maxPerTrip) return fail(state, 'item-limit');
        if ((s.controlStock[itemDef.id] || 0) < 1) return fail(state, 'no-stock');
        if (itemDef.kind === 'fix') {
            const v = opts.fixValue;
            if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > config.board.die.faces) {
                return fail(state, 'bad-fix-value');
            }
        }
    }

    let roll: number;
    if (itemDef) {
        s.controlStock[itemDef.id] -= 1;
        s.controlUsed += 1;
    }
    if (itemDef && itemDef.kind === 'fix') {
        roll = opts.fixValue as number;
    } else if (itemDef && itemDef.kind === 'double') {
        const a = rng.nextInt(config.board.die.faces, 'roll.a') + 1;
        const b = rng.nextInt(config.board.die.faces, 'roll.b') + 1;
        roll = Math.max(a, b);
    } else if (itemDef && itemDef.kind === 'd3') {
        roll = rng.nextInt(3, 'roll.d3') + 1;
    } else {
        roll = rng.nextInt(config.board.die.faces, 'roll') + 1;
    }

    const from = s.pos;
    const last = s.track.length - 1;
    const to = Math.min(from + roll, last);
    let counted = true;
    if (s.bonusRoll) {
        counted = false;
        s.bonusRoll = false;
    }
    if (counted) s.turn += 1;
    s.pos = to;
    s.lastMove = { from, to, counted };

    if (to === last) {
        s.phase = 'ending';
        s.rng = rng.snapshot();
        return { ok: true, state: s, roll, from, to, cellType: 'end', effects };
    }

    const cell = s.track[to];
    settleCell(config, s, cell, rng, effects);
    if (s.phase === 'roll') applyTurnLimit(config, s);
    s.rng = rng.snapshot();
    return { ok: true, state: s, roll, from, to, cellType: cell.type, effects };
}

/** 第 maxTurns 回合結算後仍未到終點：直接移到終點（途中不結算，只觸發終點大事件） */
function applyTurnLimit(config: TenYearTrialConfig, s: TrialState): void {
    if (!s.bonusRoll && s.turn >= config.board.maxTurns) {
        s.pos = s.track.length - 1;
        s.phase = 'ending';
    }
}

// ───────────────────────── 格子結算 ─────────────────────────

function settleCell(config: TenYearTrialConfig, s: TrialState, cell: TrialTrackCell, rng: DeterministicRngSession, effects: TrialEffect[]): void {
    const route = s.path;
    switch (cell.type) {
        case 'attr': {
            const weights = cell.branch === 'risky' ? config.riskyTierWeights : config.attrTiers.map(t => t.weight);
            const idx = rng.pickWeighted(weights, 'attr.tier');
            gainAttr(config, s, route, config.attrTiers[idx].points, rng, effects);
            break;
        }
        case 'event': {
            const pool = config.paths[route].events;
            const idx = rng.nextInt(pool.length, 'event.pick');
            s.pendingEventId = pool[idx].id;
            s.pendingRisky = cell.branch === 'risky';
            s.phase = 'event';
            break;
        }
        case 'treasure':
            drawTreasure(config, s, rng, effects);
            break;
        case 'trial':
            resolveTrial(config, s, rng, effects);
            break;
        case 'noble':
            if (s.birthGiftRoute === route) {
                drawTreasure(config, s, rng, effects);
            } else {
                gainAttr(config, s, route, config.noble.mismatchPoints, rng, effects);
            }
            break;
        case 'chance':
            resolveChance(config, s, rng, effects);
            break;
        case 'fork':
            s.phase = 'fork';
            break;
        case 'scenery':
        case 'start':
        case 'end':
            break;
    }
}

function resolveChance(config: TenYearTrialConfig, s: TrialState, rng: DeterministicRngSession, effects: TrialEffect[]): void {
    const c = config.chance;
    const idx = rng.pickWeighted([c.rerollWeight, c.controlItemWeight, c.refundWeight], 'chance.outcome');
    if (idx === 0) {
        s.bonusRoll = true;
        effects.push({ kind: 'bonusRoll' });
    } else if (idx === 1) {
        const pool = config.controlItems.chanceGrantPool;
        const id = pool[rng.nextInt(pool.length, 'chance.item')];
        s.controlStock[id] = (s.controlStock[id] || 0) + 1;
        effects.push({ kind: 'controlItem', id });
    } else if (s.refundGranted < c.refundPerTripMax) {
        s.refundTokens += 1;
        s.refundGranted += 1;
        effects.push({ kind: 'refundToken' });
    } else {
        // 回補已用完：規格只寫限 1 次，本版改為再擲一次（自訂）
        s.bonusRoll = true;
        effects.push({ kind: 'bonusRoll' });
    }
}

function resolveTrial(config: TenYearTrialConfig, s: TrialState, rng: DeterministicRngSession, effects: TrialEffect[]): void {
    const stats = config.paths[s.path].mainStats;
    // 試煉用該路主屬性（mainStats 第一項）
    const main = s.childStats[stats[0]];
    const t = config.trial;
    const num = Math.min(t.maxNumerator, Math.max(t.minNumerator, t.baseNumerator + main));
    const success = rng.chance(num, t.denominator, 'trial.check');
    effects.push({ kind: 'trialResult', success, checkNumerator: num, denominator: t.denominator });
    if (success) {
        gainAttr(config, s, s.path, t.successPoints, rng, effects);
        if (rng.chance(t.successTreasureChancePct, 100, 'trial.treasure')) drawTreasure(config, s, rng, effects);
    } else {
        gainAttr(config, s, s.path, t.failPoints, rng, effects);
    }
}

function gainAttr(config: TenYearTrialConfig, s: TrialState, route: TrialRouteId, points: number, rng: DeterministicRngSession, effects: TrialEffect[]): void {
    if (points <= 0) return;
    s.attr[route] = Math.min(100, s.attr[route] + points);
    effects.push({ kind: 'attr', route, points });
    // 專長：獲得主屬性時，同步獲得 floor(點數 × 0.5)；兩個專長中隨機擇一（規格未給各格標籤，見 JSON notes）
    const sp = config.paths[route].specialties;
    const key = sp[rng.nextInt(sp.length, 'specialty.pick')];
    const amount = Math.floor((points * config.specialty.gainNumerator) / config.specialty.gainDenominator);
    if (amount > 0) {
        s.specialties[key] = Math.min(config.specialty.cap, (s.specialties[key] || 0) + amount);
        effects.push({ kind: 'specialty', key, points: amount });
    }
}

function drawTreasure(config: TenYearTrialConfig, s: TrialState, rng: DeterministicRngSession, effects: TrialEffect[]): void {
    const weights = config.treasureRarity.map(r => r.weight);
    const rarity = config.treasureRarity[rng.pickWeighted(weights, 'treasure.rarity')].rarity;
    const pool = config.paths[s.path].treasures.filter(t => t.rarity === rarity);
    if (pool.length === 0) return;
    const t = pool[rng.nextInt(pool.length, 'treasure.pick')];
    s.treasures.push(t.id);
    effects.push({ kind: 'treasure', id: t.id, rarity: t.rarity });
    for (const f of t.flags) {
        if (s.flags.indexOf(f) < 0) {
            s.flags.push(f);
            effects.push({ kind: 'flag', flag: f });
        }
    }
}

// ───────────────────────── 岔路 ─────────────────────────

/** 落在岔路格後選險路（3 格、高報酬有風險）或穩路（5 格、穩定）；兩條分支在下一主線格合流 */
export function chooseFork(config: TenYearTrialConfig, state: TrialState, branch: TrialBranch): TrialActionResult {
    if (state.phase !== 'fork') return fail(state, 'wrong-phase');
    if (branch !== 'risky' && branch !== 'safe') return fail(state, 'bad-branch');
    const s = clone(state);
    const cell = s.track[s.pos];
    const fork = cell && cell.trunk !== null
        ? config.paths[s.path].forks.find(f => f.atCell === cell.trunk)
        : undefined;
    if (!fork) return fail(state, 'no-fork-here');
    const cells = branch === 'risky' ? fork.risky.cells : fork.safe.cells;
    const inserted: TrialTrackCell[] = cells.map(type => ({ type, trunk: null, branch }));
    s.track.splice(s.pos + 1, 0, ...inserted);
    s.forkChoices.push(branch);
    s.phase = 'roll';
    applyTurnLimit(config, s);
    return { ok: true, state: s, cellType: 'fork' };
}

// ───────────────────────── 事件（二選一） ─────────────────────────

/** 事件格的兩個選項：steady＝穩（必得屬性），gamble＝搏（高低二擇一，另有寶物與跨路判定） */
export function resolveEvent(config: TenYearTrialConfig, state: TrialState, choice: 'steady' | 'gamble'): TrialActionResult {
    if (state.phase !== 'event' || !state.pendingEventId) return fail(state, 'wrong-phase');
    if (choice !== 'steady' && choice !== 'gamble') return fail(state, 'bad-choice');
    const s = clone(state);
    const rng = DeterministicRngSession.restore(s.rng);
    const effects: TrialEffect[] = [];
    const route = s.path;
    const ev = config.event;

    if (choice === 'steady') {
        gainAttr(config, s, route, ev.steadyPoints, rng, effects);
    } else {
        const lose = s.pendingRisky ? ev.riskyLoseWeight : ev.gambleLoseWeight;
        const win = s.pendingRisky ? ev.riskyWinWeight : ev.gambleWinWeight;
        const won = rng.pickWeighted([win, lose], 'event.gamble') === 0;
        effects.push({ kind: 'eventGamble', won });
        gainAttr(config, s, route, won ? ev.gambleWinPoints : ev.gambleLosePoints, rng, effects);
        if (rng.chance(ev.gambleExtraTreasureChancePct, 100, 'event.gamble.treasure')) {
            drawTreasure(config, s, rng, effects);
        }
    }

    // 每次事件格有 crossRouteChancePct 機率，另一條路的屬性 +crossRoutePoints
    if (rng.chance(ev.crossRouteChancePct, 100, 'event.cross')) {
        const others = TRIAL_ROUTE_IDS.filter(r => r !== route);
        const other = others[rng.nextInt(others.length, 'event.cross.pick')];
        gainAttr(config, s, other, ev.crossRoutePoints, rng, effects);
    }

    s.pendingEventId = null;
    s.pendingRisky = false;
    s.phase = 'roll';
    applyTurnLimit(config, s);
    s.rng = rng.snapshot();
    return { ok: true, state: s, cellType: 'event', effects };
}

// ───────────────────────── 終點大事件與評級 ─────────────────────────

/** 終點三選一方針：加上選項點數，依該路累計屬性判定評級 */
export function resolveEnding(config: TenYearTrialConfig, state: TrialState, optionIndex: number): TrialActionResult {
    if (state.phase !== 'ending') return fail(state, 'wrong-phase');
    const options = config.paths[state.path].ending.options;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) return fail(state, 'bad-option');
    const s = clone(state);
    const rng = DeterministicRngSession.restore(s.rng);
    const effects: TrialEffect[] = [];
    gainAttr(config, s, s.path, options[optionIndex].points, rng, effects);
    const g = gradeFor(config, s.attr[s.path]);
    s.grade = g.id;
    s.routeTitle = g.routeTitle ? config.paths[s.path].careerAttrTitle : null;
    s.phase = 'done';
    s.rng = rng.snapshot();
    return { ok: true, state: s, cellType: 'end', effects };
}

/** 依累計點數判定評級（門檻由設定 grades 遞減排列） */
export function gradeFor(config: TenYearTrialConfig, points: number): { id: string; routeTitle: boolean } {
    for (const g of config.grades) {
        if (points >= g.min) return { id: g.id, routeTitle: g.routeTitle === true };
    }
    const last = config.grades[config.grades.length - 1];
    return { id: last.id, routeTitle: false };
}

export function isTrialFinished(state: TrialState): boolean {
    return state.phase === 'done';
}
