/**
 * SeasonShowGrading — 季末天下演出：事件分級（PROG-2-12208，docs/season-turn-world-show.md §4）
 *
 * 純邏輯，不依賴 cc。規則由資料檔 season-show-grading.json 的 grading 區塊決定（依序比對、先中先得）：
 * kind × involvesPlayer × 事發城與玩家持有關係。保底：每季至少一則 S 或 A，否則從 B 取規模最大的一件升級。
 */
import type { GradedEvent, PlayerHoldings, ShowEventInput, ShowGrade } from './SeasonShowTypes';

export interface GradingWhen {
    kinds?: string[];
    involvesPlayer?: boolean;
    needsChoice?: boolean;
    atOwnedCity?: boolean;
    atEarCity?: boolean;
    subjectInCircle?: boolean;
    actorIsAllyOrRival?: boolean;
    holdsGoods?: boolean;
    magnitudeAtLeast?: number;
}

export interface GradingRule {
    id: string;
    grade: ShowGrade;
    when: GradingWhen;
}

export interface GradingRules {
    defaultGrade: ShowGrade;
    rules: GradingRule[];
    guarantee?: { headlineGrades: ShowGrade[]; promoteFrom: ShowGrade; promoteTo: ShowGrade };
}

export interface GradingContext {
    holdings: PlayerHoldings;
    /** 城 → 州；有提供時，事發州與耳目所在州相同也算耳目所及（「商舖所在州」） */
    provinceOfCity?: (cityId: string) => string | undefined;
}

const GRADES: readonly ShowGrade[] = ['S', 'A', 'B', 'C', 'D'];
const WHEN_KEYS = [
    'kinds', 'involvesPlayer', 'needsChoice', 'atOwnedCity', 'atEarCity',
    'subjectInCircle', 'actorIsAllyOrRival', 'holdsGoods', 'magnitudeAtLeast',
];

/** 從資料檔 JSON 的 grading 區塊（或整份檔）解析並驗證；壞資料丟出含路徑的錯誤 */
export function parseGradingRules(json: unknown): GradingRules {
    const root = json as { grading?: unknown } | null;
    const g = (root && typeof root === 'object' && 'grading' in root ? root.grading : json) as Record<string, unknown> | null;
    if (!g || typeof g !== 'object') throw new Error('season-show-grading: grading 區塊缺失');
    if (!GRADES.includes(g.defaultGrade as ShowGrade)) throw new Error('season-show-grading: grading.defaultGrade 不合法');
    if (!Array.isArray(g.rules)) throw new Error('season-show-grading: grading.rules 必須是陣列');
    const ids = new Set<string>();
    const rules: GradingRule[] = (g.rules as Record<string, unknown>[]).map((r, i) => {
        const p = `grading.rules[${i}]`;
        if (typeof r.id !== 'string' || !r.id) throw new Error(`season-show-grading: ${p}.id 缺失`);
        if (ids.has(r.id)) throw new Error(`season-show-grading: ${p}.id 重複 ${r.id}`);
        ids.add(r.id);
        if (!GRADES.includes(r.grade as ShowGrade)) throw new Error(`season-show-grading: ${p}.grade 不合法`);
        const when = r.when as Record<string, unknown> | undefined;
        if (!when || typeof when !== 'object') throw new Error(`season-show-grading: ${p}.when 缺失`);
        for (const k of Object.keys(when)) {
            if (!WHEN_KEYS.includes(k)) throw new Error(`season-show-grading: ${p}.when 未知條件 ${k}`);
        }
        return { id: r.id, grade: r.grade as ShowGrade, when: when as GradingWhen };
    });
    const gu = g.guarantee as GradingRules['guarantee'] | undefined;
    return { defaultGrade: g.defaultGrade as ShowGrade, rules, guarantee: gu };
}

/** 耳目所在城集合（不含自家領地；領地屬 S） */
function earCitySet(h: PlayerHoldings): Set<string> {
    const s = new Set<string>();
    for (const list of [h.retainerCityIds, h.swornCityIds, h.studentCityIds, h.shopCityIds]) {
        for (const c of list ?? []) s.add(c);
    }
    return s;
}

function matches(when: GradingWhen, e: ShowEventInput, ctx: GradingContext, ears: Set<string>): boolean {
    const h = ctx.holdings;
    if (when.kinds && !when.kinds.includes(e.kind)) return false;
    if (when.involvesPlayer !== undefined && !!e.involvesPlayer !== when.involvesPlayer) return false;
    if (when.needsChoice !== undefined && !!e.needsChoice !== when.needsChoice) return false;
    if (when.atOwnedCity !== undefined) {
        const own = !!e.cityId && h.ownedCityIds.includes(e.cityId);
        if (own !== when.atOwnedCity) return false;
    }
    if (when.atEarCity !== undefined) {
        let hit = !!e.cityId && ears.has(e.cityId);
        if (!hit && e.provinceId && ctx.provinceOfCity) {
            for (const c of ears) {
                if (ctx.provinceOfCity(c) === e.provinceId) { hit = true; break; }
            }
        }
        if (hit !== when.atEarCity) return false;
    }
    if (when.subjectInCircle !== undefined) {
        const circle = h.circleGeneralIds ?? [];
        const hit = (e.subjectIds ?? []).some((id) => circle.includes(id));
        if (hit !== when.subjectInCircle) return false;
    }
    if (when.actorIsAllyOrRival !== undefined) {
        const lords = [...(h.allyLordIds ?? []), ...(h.rivalLordIds ?? [])];
        const hit = (e.actorIds ?? []).some((id) => lords.includes(id));
        if (hit !== when.actorIsAllyOrRival) return false;
    }
    if (when.holdsGoods !== undefined) {
        const hit = !!e.goodsId && (h.heldGoodsIds ?? []).includes(e.goodsId);
        if (hit !== when.holdsGoods) return false;
    }
    if (when.magnitudeAtLeast !== undefined && (e.magnitude ?? 0) < when.magnitudeAtLeast) return false;
    return true;
}

/** 單一事件分級（不含季內保底） */
export function gradeEvent(e: ShowEventInput, rules: GradingRules, ctx: GradingContext): GradedEvent {
    return gradeWithEars(e, rules, ctx, earCitySet(ctx.holdings));
}

function gradeWithEars(e: ShowEventInput, rules: GradingRules, ctx: GradingContext, ears: Set<string>): GradedEvent {
    for (const r of rules.rules) {
        if (matches(r.when, e, ctx, ears)) return { event: e, grade: r.grade, ruleId: r.id };
    }
    return { event: e, grade: rules.defaultGrade, ruleId: 'default' };
}

/** 整季事件分級並套用保底；回傳順序同輸入 */
export function gradeSeasonEvents(events: readonly ShowEventInput[], rules: GradingRules, ctx: GradingContext): GradedEvent[] {
    const ears = earCitySet(ctx.holdings);
    const out = events.map((e) => gradeWithEars(e, rules, ctx, ears));
    const gu = rules.guarantee;
    if (gu && out.length > 0 && !out.some((g) => gu.headlineGrades.includes(g.grade))) {
        let best: GradedEvent | null = null;
        for (const g of out) {
            if (g.grade !== gu.promoteFrom) continue;
            const m = g.event.magnitude ?? 0;
            const bm = best ? best.event.magnitude ?? 0 : -Infinity;
            if (!best || m > bm || (m === bm && g.event.id < best.event.id)) best = g;
        }
        if (best) {
            best.grade = gu.promoteTo;
            best.promoted = true;
        }
    }
    return out;
}
