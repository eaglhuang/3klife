/**
 * LifeLinePicker — 依「參數表」從武將既有台詞庫（affinity-lines）挑一句（純邏輯，不依賴 cc、不寫台詞）
 *
 *  - 參數（性格、心情、和主公好感、和在場人物關係、時段、季節、天氣、地點、正在做的事、最近大事…）由呼叫端放進 context。
 *  - 規則在 data/life-line-pick-rules.json：參數全命中才加權；context 沒有的參數就不命中（忽略）。
 *  - 同一人避免連續重複；挑不到就回 null（呼叫端不說話，不露 key、不畫空泡泡）。
 */
import type { AffinityLineKind, AffinityLinePick } from '../dialogue/AffinityLineService';

/** 參數名 → 值；一個參數可有多個值（例：最近大事） */
export type LinePickContext = Readonly<Record<string, string | readonly string[] | null | undefined>>;

export interface LinePickRule {
    readonly when: Readonly<Record<string, readonly string[]>>;
    readonly add: Readonly<Partial<Record<AffinityLineKind, number>>>;
}

export interface LinePickRules {
    readonly base: Readonly<Partial<Record<AffinityLineKind, number>>>;
    readonly rules: readonly LinePickRule[];
}

export type LinePickSource = (kind: AffinityLineKind, lastLineId: string | null) => AffinityLinePick | null;

export interface PickedLine { readonly kind: AffinityLineKind; readonly lineId: string; readonly text: string }

function ruleHits(rule: LinePickRule, ctx: LinePickContext): boolean {
    return Object.keys(rule.when).every((param) => {
        const have = ctx[param];
        if (have === null || have === undefined) return false;
        const list: readonly string[] = typeof have === 'string' ? [have] : have;
        return list.some((v) => rule.when[param].indexOf(v) >= 0);
    });
}

/** 各類台詞目前的權重（只回大於 0 的） */
export function lineWeights(table: LinePickRules, ctx: LinePickContext): { kind: AffinityLineKind; weight: number }[] {
    const sum: Partial<Record<AffinityLineKind, number>> = { ...table.base };
    for (const rule of table.rules) {
        if (!ruleHits(rule, ctx)) continue;
        for (const k of Object.keys(rule.add) as AffinityLineKind[]) sum[k] = (sum[k] ?? 0) + (rule.add[k] ?? 0);
    }
    return (Object.keys(sum) as AffinityLineKind[])
        .filter((kind) => (sum[kind] ?? 0) > 0)
        .map((kind) => ({ kind, weight: sum[kind] as number }));
}

/** 依權重抽類別再取句；那一類沒句（或只剩上一句）就換別類；全都沒有回 null（只有上一句可說時也回 null） */
export function pickLifeLine(
    table: LinePickRules,
    ctx: LinePickContext,
    source: LinePickSource,
    last: PickedLine | null,
    rng: () => number = Math.random,
): PickedLine | null {
    const pool = lineWeights(table, ctx);
    while (pool.length > 0) {
        let roll = rng() * pool.reduce((s, p) => s + p.weight, 0);
        let at = 0;
        while (at < pool.length - 1 && roll >= pool[at].weight) { roll -= pool[at].weight; at++; }
        const { kind } = pool[at];
        pool.splice(at, 1);
        const got = source(kind, last && last.kind === kind ? last.lineId : null);
        const text = got?.text.trim() ?? '';
        if (!got || !text || text.indexOf('life.') === 0) continue;
        if (last && text === last.text) continue;
        return { kind, lineId: got.lineId, text };
    }
    return null;
}
