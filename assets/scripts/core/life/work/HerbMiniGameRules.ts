/**
 * HerbMiniGameRules — 採藥打工小遊戲的純邏輯（不依賴 cc、不碰存檔、不發錢）。
 *
 * 格子（4×3，共 12 格，格號 = row * cols + col）裡會冒出藥草與毒草（外形相近，畫面決定長相）。
 * 每個冒出物停留 lifeMs 毫秒，期間點到藥草就採到、點到毒草就扣分。
 * 連續採到藥草有連擊加分；點錯（毒草、空格）或點空格會斷連擊；過期沒點不扣分。
 * 一共 24 個冒出物（16 藥、8 毒），由種子決定順序與位置，畫面會依 herbSchedule 顯示。
 * 全部冒出物結束或滿 30 秒就結束。
 * 結果 grade：0＝搞砸、1＝普通、2＝很好，對應 LifeWorkDesk 的 flop／ok／great。
 * 工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算。
 */
import { makeRng } from '../LifeSeedRng';
import type { WorkMiniGrade } from './WorkMiniGameRules';

export type HerbKind = 'herb' | 'poison';

export const HERB_RULES = {
    /** 格子欄數、列數 */
    cols: 4,
    rows: 3,
    /** 藥草、毒草各幾個（合計為冒出總數） */
    herbs: 16,
    poisons: 8,
    /** 遊戲上限（毫秒）；超過就結束 */
    timeLimitMs: 30000,
    /** 第一個冒出的時間（毫秒，相對遊戲開始） */
    firstSpawnMs: 1000,
    /** 相鄰兩次冒出的間隔範圍（毫秒） */
    gapMinMs: 700,
    gapMaxMs: 1000,
    /** 冒出物停留時間（毫秒）；過了就縮回去，點了沒用 */
    lifeMs: 1300,
    /** 兩次點擊之間最短間隔，防止連點亂點；太近的忽略 */
    minGapMs: 150,
    /** 採到藥草基本分 */
    pointsHerb: 2,
    /** 連擊加成：連續採到第 comboBonusAt 株（含）起，每株多加 comboBonus */
    comboBonus: 1,
    comboBonusAt: 3,
    /** 點到毒草扣分（合計不低於 0） */
    poisonPenalty: 2,
    /** 合計分數達到門檻才給該等級 */
    grade2Min: 30,
    grade1Min: 16,
} as const;

export const HERB_CELL_COUNT = HERB_RULES.cols * HERB_RULES.rows;
export const HERB_SPAWN_TOTAL = HERB_RULES.herbs + HERB_RULES.poisons;

/** 一株冒出物：atMs 出現時間、cell 格號、kind 藥或毒 */
export interface HerbSpawn {
    readonly atMs: number;
    readonly cell: number;
    readonly kind: HerbKind;
}

/** 操作：tap 點某一格；leave 中途離開（回傳 null，不扣次數） */
export type HerbOp = { readonly t: number; readonly kind: 'tap'; readonly cell: number } | { readonly t: number; readonly kind: 'leave' };

export interface HerbRun {
    readonly spawns: readonly HerbSpawn[];
    /** 本局實際結束時間：滿 30 秒或最後一株縮回去，取較早者 */
    readonly endLimitMs: number;
    score: number;
    combo: number;
    maxCombo: number;
    /** 結束時間（毫秒）；未結束為 null */
    endMs: number | null;
    /** 上一次點擊時間（毫秒）；沒有為 -Infinity */
    lastTapMs: number;
    /** 每株是否已被點掉（採到或點到毒草） */
    readonly taken: boolean[];
}

/** 採到第 k 株藥草（k 從 1 起算）的得分 */
export function herbPoints(combo: number): number {
    return HERB_RULES.pointsHerb + (combo >= HERB_RULES.comboBonusAt ? HERB_RULES.comboBonus : 0);
}

/** 滿分：全部藥草依序採到、沒碰毒草 */
export const HERB_MAX_SCORE = (() => {
    let s = 0;
    for (let k = 1; k <= HERB_RULES.herbs; k++) s += herbPoints(k);
    return s;
})();

/**
 * 由亂數產生冒出順序與位置（可注入 rng 以利測試）。
 * 藥草與毒草先洗牌；位置從「此刻空著的格」隨機挑，同一格不會重疊。
 */
export function buildHerbSchedule(rng: () => number): HerbSpawn[] {
    const kinds: HerbKind[] = [];
    for (let i = 0; i < HERB_RULES.herbs; i++) kinds.push('herb');
    for (let i = 0; i < HERB_RULES.poisons; i++) kinds.push('poison');
    for (let i = kinds.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = kinds[i];
        kinds[i] = kinds[j];
        kinds[j] = tmp;
    }
    const freeAt: number[] = new Array(HERB_CELL_COUNT).fill(-Infinity);
    const span = HERB_RULES.gapMaxMs - HERB_RULES.gapMinMs;
    const out: HerbSpawn[] = [];
    let t = HERB_RULES.firstSpawnMs;
    for (let i = 0; i < kinds.length; i++) {
        if (i > 0) t += Math.round(HERB_RULES.gapMinMs + span * rng());
        const free: number[] = [];
        for (let c = 0; c < HERB_CELL_COUNT; c++) if (freeAt[c] <= t) free.push(c);
        const cell = free.length > 0
            ? free[Math.min(free.length - 1, Math.floor(rng() * free.length))]
            : freeAt.indexOf(Math.min(...freeAt));
        out.push({ atMs: t, cell, kind: kinds[i] });
        freeAt[cell] = t + HERB_RULES.lifeMs;
    }
    return out;
}

/** 由種子決定冒出順序與位置；rng 不給就用種子。同一種子永遠一樣。 */
export function herbSchedule(seed: string, rng?: () => number): HerbSpawn[] {
    return buildHerbSchedule(rng ?? makeRng(`herb|${seed}`));
}

/** 畫面用：時刻 tMs 時仍顯示中的冒出物（atMs ≤ t < atMs + lifeMs） */
export function herbVisibleAt(spawns: readonly HerbSpawn[], tMs: number): HerbSpawn[] {
    return spawns.filter(s => tMs >= s.atMs && tMs < s.atMs + HERB_RULES.lifeMs);
}

export function createHerbRun(spawns: readonly HerbSpawn[]): HerbRun {
    let lastExpiry = 0;
    for (const s of spawns) lastExpiry = Math.max(lastExpiry, s.atMs + HERB_RULES.lifeMs);
    return {
        spawns,
        endLimitMs: Math.min(HERB_RULES.timeLimitMs, lastExpiry),
        score: 0,
        combo: 0,
        maxCombo: 0,
        endMs: null,
        lastTapMs: -Infinity,
        taken: spawns.map(() => false),
    };
}

/** 推進時間：到上限（或最後一株縮回）就結束。已結束則不動。 */
export function tickHerb(run: HerbRun, tMs: number): void {
    if (run.endMs !== null) return;
    if (tMs >= run.endLimitMs) run.endMs = run.endLimitMs;
}

/** 點一格：結束後、間隔太短、超過時間上限都忽略。回傳是否有效。 */
export function tapHerb(run: HerbRun, tMs: number, cell: number): boolean {
    tickHerb(run, tMs);
    if (run.endMs !== null) return false;
    if (tMs - run.lastTapMs < HERB_RULES.minGapMs) return false;
    run.lastTapMs = tMs;
    let hit = -1;
    for (let i = 0; i < run.spawns.length; i++) {
        const s = run.spawns[i];
        if (run.taken[i] || s.cell !== cell) continue;
        if (tMs >= s.atMs && tMs < s.atMs + HERB_RULES.lifeMs) {
            hit = i;
            break;
        }
    }
    if (hit < 0) {
        // 點空格或已縮回去：斷連擊，不扣分
        run.combo = 0;
        return true;
    }
    run.taken[hit] = true;
    if (run.spawns[hit].kind === 'herb') {
        run.combo += 1;
        run.maxCombo = Math.max(run.maxCombo, run.combo);
        run.score += herbPoints(run.combo);
    } else {
        run.combo = 0;
        run.score = Math.max(0, run.score - HERB_RULES.poisonPenalty);
    }
    return true;
}

export function herbGrade(score: number): WorkMiniGrade {
    if (score >= HERB_RULES.grade2Min) return 2;
    if (score >= HERB_RULES.grade1Min) return 1;
    return 0;
}

/**
 * 給定冒出序列與操作序列，回傳結果。
 * 操作依時間排序執行；leave 在遊戲結束前出現就回傳 null；遊戲結束後的操作忽略。
 * 操作序列跑完仍未結束，視同結束（沒點到的藥草不算分）。
 */
export function runHerbSpawns(spawns: readonly HerbSpawn[], ops: readonly HerbOp[]): { grade: WorkMiniGrade } | null {
    const run = createHerbRun(spawns);
    const sorted = ops.slice().sort((a, b) => a.t - b.t);
    for (const op of sorted) {
        if (run.endMs !== null) break;
        if (op.kind === 'leave') {
            if (op.t >= run.endLimitMs) continue;
            return null;
        }
        tapHerb(run, op.t, op.cell);
    }
    tickHerb(run, run.endLimitMs);
    return { grade: herbGrade(run.score) };
}

/** 給定種子（或注入的 rng）與操作序列，回傳結果。 */
export function runHerbRules(seed: string, ops: readonly HerbOp[], rng?: () => number): { grade: WorkMiniGrade } | null {
    return runHerbSpawns(herbSchedule(seed, rng), ops);
}
