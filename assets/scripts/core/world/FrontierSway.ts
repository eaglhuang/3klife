/**
 * FrontierSway — 邊疆部族剪影隨季末事件變動的純邏輯（不依賴 cc，可單元測試）。
 * 規格：docs/season-turn-world-show.md §14。只動顯示，不影響勢力勝負、數值與存檔，不新增事件類型。
 *
 * 判定（每季每族，同族多事件取最高等級，同級取事件 id 字母序小者，結果穩定）：
 * - 涉事（actorIds／subjectIds 含部族 id、有事發城且找得到座標）：往事發城移動 approachRatio 比例並亮一下。
 * - 被攻（同上，但 outcome === 'lose'，即部族這方落敗）：留在原地、變淡一季。
 * - 其他：原地輕微晃動。
 * 沒有座標或沒有事發城＝視為沒事件（不動、不報錯）。
 */
export interface SwayPt { x: number; y: number }

export interface FrontierSwayParams {
    /** 涉事時走到「原地→事發城」距離的比例（0..0.9） */
    approachRatio: number;
    /** 走過去的秒數 */
    approachSec: number;
    /** 亮一下的秒數 */
    pulseSec: number;
    /** 亮一下的增益（0..1，透明度乘 1+gain 後夾在 1） */
    pulseGain: number;
    /** 回原地的秒數 */
    returnSec: number;
    /** 被攻變淡時的透明度（0..1） */
    fadedAlpha: number;
    /** 晃動幅度（像素） */
    swayPx: number;
    /** 晃動週期（秒） */
    swayPeriodSec: number;
    /** 剪影整體放大倍數（肉眼看得出動作） */
    iconScale: number;
    /** 被擊退時向地圖外退走的距離（像素） */
    retreatPx: number;
    /** 涉事／被擊退標記的大小倍數 */
    markScale: number;
    /** 被擊退退走所花秒數（越長越看得到） */
    retreatSec: number;
    /** 部族剪影整體往地圖內縮的距離（像素），讓貼邊部族退走時不被地圖框切掉 */
    edgeInsetPx: number;
    /** 部族名字字級（比照城名 15，手機看得到） */
    nameFontPx: number;
    /** 來犯箭頭（指向被打的城）的不透明度 0..1 */
    arrowAlpha: number;
    /** 各部族平常位置微調（地圖寬高的比例，沿邊拉開避免重疊）：{ 部族id: { dx, dy } } */
    tribeOffsets: Readonly<Record<string, { dx: number; dy: number }>>;
}

export const DEFAULT_SWAY_PARAMS: FrontierSwayParams = {
    approachRatio: 0.35, approachSec: 1.2, pulseSec: 0.8, pulseGain: 0.5, returnSec: 1.0, fadedAlpha: 0.45, swayPx: 3, swayPeriodSec: 4,
    iconScale: 1.5, retreatPx: 44, markScale: 1.6, retreatSec: 2.2, edgeInsetPx: 44,
    nameFontPx: 15, arrowAlpha: 0.4, tribeOffsets: {},
};

const clampNum = (v: unknown, d: number, lo: number, hi: number): number =>
    (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function normalizeOffsets(raw: unknown): Record<string, { dx: number; dy: number }> {
    const out: Record<string, { dx: number; dy: number }> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
        const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
        out[id] = { dx: clampNum(o.dx, 0, -0.25, 0.25), dy: clampNum(o.dy, 0, -0.25, 0.25) };
    }
    return out;
}

/** 解析 JSON；缺欄位或壞值用預設，並夾在合理範圍（不丟例外）。 */
export function normalizeSwayParams(raw: unknown): FrontierSwayParams {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const d = DEFAULT_SWAY_PARAMS;
    return {
        approachRatio: clampNum(r.approachRatio, d.approachRatio, 0, 0.9),
        approachSec: clampNum(r.approachSec, d.approachSec, 0.1, 10),
        pulseSec: clampNum(r.pulseSec, d.pulseSec, 0.1, 10),
        pulseGain: clampNum(r.pulseGain, d.pulseGain, 0, 1),
        returnSec: clampNum(r.returnSec, d.returnSec, 0.1, 10),
        fadedAlpha: clampNum(r.fadedAlpha, d.fadedAlpha, 0.1, 1),
        swayPx: clampNum(r.swayPx, d.swayPx, 0, 12),
        swayPeriodSec: clampNum(r.swayPeriodSec, d.swayPeriodSec, 0.5, 30),
        iconScale: clampNum(r.iconScale, d.iconScale, 0.5, 3),
        retreatPx: clampNum(r.retreatPx, d.retreatPx, 0, 80),
        markScale: clampNum(r.markScale, d.markScale, 0.5, 3),
        retreatSec: clampNum(r.retreatSec, d.retreatSec, 0.3, 8),
        edgeInsetPx: clampNum(r.edgeInsetPx, d.edgeInsetPx, 0, 120),
        nameFontPx: clampNum(r.nameFontPx, d.nameFontPx, 8, 40),
        arrowAlpha: clampNum(r.arrowAlpha, d.arrowAlpha, 0.05, 1),
        tribeOffsets: normalizeOffsets(r.tribeOffsets),
    };
}

export type TribeSwayState = 'involved' | 'repelled' | 'idle';

export interface FrontierEventLike {
    id: string;
    kind: string;
    cityId?: string;
    actorIds?: readonly string[];
    subjectIds?: readonly string[];
    outcome?: 'win' | 'lose';
}

export interface GradedFrontierEvent { event: FrontierEventLike; grade: string }

export interface TribeSwayPlan {
    tribeId: string;
    state: TribeSwayState;
    /** 涉事時的目標點（原地走向事發城後的點，0..1 地圖座標）；其他狀態為 null */
    target: SwayPt | null;
    /** 涉事時被打的城座標（0..1）；供畫箭頭用，其他狀態為 null */
    cityPoint?: SwayPt | null;
    /** 目標透明度（0..1） */
    alpha: number;
    /** 資訊卡近況：掛在哪座城、哪種行動；沒有為 null */
    recent: { cityId: string; kind: string; repelled: boolean } | null;
}

const GRADE_RANK: Readonly<Record<string, number>> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export interface FrontierSwayInput {
    tribeIds: readonly string[];
    events: readonly GradedFrontierEvent[];
    /** 部族原地（0..1） */
    homePt(tribeId: string): SwayPt | null;
    /** 城座標（0..1）；找不到回 null */
    cityPt(cityId: string): SwayPt | null;
}

export function planFrontierSway(input: FrontierSwayInput, params: FrontierSwayParams = DEFAULT_SWAY_PARAMS): TribeSwayPlan[] {
    return input.tribeIds.map((tribeId): TribeSwayPlan => {
        const idle: TribeSwayPlan = { tribeId, state: 'idle', target: null, alpha: 1, recent: null };
        const home = input.homePt(tribeId);
        if (!home) return idle;
        let best: GradedFrontierEvent | null = null;
        for (const g of input.events) {
            const e = g.event;
            if (!e.cityId) continue;
            const involved = (e.actorIds ?? []).indexOf(tribeId) >= 0 || (e.subjectIds ?? []).indexOf(tribeId) >= 0;
            if (!involved || !input.cityPt(e.cityId)) continue;
            if (!best) { best = g; continue; }
            const dr = (GRADE_RANK[g.grade] ?? 0) - (GRADE_RANK[best.grade] ?? 0);
            if (dr > 0 || (dr === 0 && g.event.id < best.event.id)) best = g;
        }
        if (!best) return idle;
        const cityId = best.event.cityId as string;
        const pt = input.cityPt(cityId) as SwayPt;
        if (best.event.outcome === 'lose') {
            return { tribeId, state: 'repelled', target: null, alpha: params.fadedAlpha, recent: { cityId, kind: best.event.kind, repelled: true } };
        }
        const target = { x: home.x + (pt.x - home.x) * params.approachRatio, y: home.y + (pt.y - home.y) * params.approachRatio };
        return { tribeId, state: 'involved', target, cityPoint: { x: pt.x, y: pt.y }, alpha: 1, recent: { cityId, kind: best.event.kind, repelled: false } };
    });
}

/** 亮一下：到位後 pulseSec 內的透明度倍率（>1 表示更亮，使用端夾在 1）；t<0 或超過視為 1。 */
export function pulseFactor(sinceArriveSec: number, params: FrontierSwayParams = DEFAULT_SWAY_PARAMS): number {
    if (!(sinceArriveSec >= 0) || sinceArriveSec > params.pulseSec) return 1;
    return 1 + params.pulseGain * Math.sin((Math.PI * sinceArriveSec) / params.pulseSec);
}

/** 沒事件時的輕微晃動（像素）；index 錯開相位。 */
export function swayOffset(index: number, tSec: number, params: FrontierSwayParams = DEFAULT_SWAY_PARAMS): SwayPt {
    const a = (2 * Math.PI * tSec) / params.swayPeriodSec + index * 1.7;
    return { x: Math.sin(a) * params.swayPx, y: Math.cos(a * 0.8) * params.swayPx * 0.5 };
}

/** 逐步趨近：current 朝 goal 走，花 sec 秒走完整段 0..1。 */
export function stepToward(current: number, goal: number, dtSec: number, sec: number): number {
    const step = sec > 0 ? dtSec / sec : 1;
    if (current < goal) return Math.min(goal, current + step);
    if (current > goal) return Math.max(goal, current - step);
    return current;
}
