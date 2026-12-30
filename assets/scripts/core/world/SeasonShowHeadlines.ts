/**
 * SeasonShowHeadlines — 本季三則頭條選取與建議行動（PROG-2-12210，docs/season-turn-world-show.md §7）
 *
 * 純邏輯，不依賴 cc。規則：S 級優先（最多 2 則占位）、其次 A、B；不足補 B；C 級大傳聞最多 1 則；
 * 段 4 剛揭曉的重要傳聞可上頭條；每季至少 1 則來自 S 或 A（無則由最大的 B 補上，靠排序分數保證）。D 級不上頭條。
 * 建議行動只回傳「行動 id＋要帶去的畫面 id」，文字走 i18n，由畫面層處理。
 */
import { GradedEvent, RumorRecord, ShowGrade } from './SeasonShowTypes';

export interface SuggestedAction {
    /** 行動 id（畫面層用來查 i18n key） */
    id: string;
    /** 要帶去的畫面或功能 id */
    target: string;
}

export interface HeadlineTuning {
    count: number;
    maxS: number;
    maxRumor: number;
    gradeScore: Record<ShowGrade, number>;
    revealScore: number;
    revealMinImportance: number;
    bigRumorMagnitude: number;
    magnitudeWeight: number;
}

export interface HeadlineConfig {
    headlines: HeadlineTuning;
    kindActions: Record<string, SuggestedAction[]>;
}

export type HeadlineSource = 'event' | 'rumor' | 'reveal';

export interface Headline {
    /** 事件 id；揭曉類為傳聞 id */
    id: string;
    source: HeadlineSource;
    grade: ShowGrade;
    kind: string;
    cityId?: string;
    /** 揭曉類才有：證或訛 */
    verdict?: 'confirmed' | 'refuted';
    actions: SuggestedAction[];
}

/** 段 4 剛揭曉的傳聞；importance 由呼叫端依事件規模給（≥ revealMinImportance 才有資格上頭條） */
export interface RevealedRumor {
    record: RumorRecord;
    importance: number;
}

export interface HeadlineInput {
    graded: GradedEvent[];
    revealed?: RevealedRumor[];
}

interface Candidate {
    headline: Headline;
    score: number;
    isRumorSlot: boolean;
}

function actionsFor(cfg: HeadlineConfig, kind: string, grade: ShowGrade): SuggestedAction[] {
    // C 級（傳聞）固定給「派人查證」
    const key = grade === 'C' ? 'rumor' : kind;
    const list = cfg.kindActions[key];
    return list ? list.map((a) => ({ id: a.id, target: a.target })) : [];
}

function cmp(a: Candidate, b: Candidate): number {
    if (b.score !== a.score) return b.score - a.score;
    return a.headline.id < b.headline.id ? -1 : a.headline.id > b.headline.id ? 1 : 0;
}

export function selectHeadlines(cfg: HeadlineConfig, input: HeadlineInput): Headline[] {
    const t = cfg.headlines;
    const cands: Candidate[] = [];
    for (const g of input.graded) {
        if (g.grade === 'D') continue;
        const mag = g.event.magnitude ?? 0;
        // C 級只有「大傳聞」才有資格
        if (g.grade === 'C' && !(g.event.isPublic || mag >= t.bigRumorMagnitude)) continue;
        cands.push({
            score: t.gradeScore[g.grade] + mag * t.magnitudeWeight,
            isRumorSlot: g.grade === 'C',
            headline: {
                id: g.event.id, source: g.grade === 'C' ? 'rumor' : 'event', grade: g.grade,
                kind: g.event.kind, cityId: g.event.cityId, actions: actionsFor(cfg, g.event.kind, g.grade),
            },
        });
    }
    for (const r of input.revealed ?? []) {
        if (r.importance < t.revealMinImportance || !r.record.verdict) continue;
        cands.push({
            score: t.revealScore + r.importance * t.magnitudeWeight,
            isRumorSlot: true,
            headline: {
                id: r.record.rumorId, source: 'reveal', grade: 'C', kind: 'rumor_reveal',
                verdict: r.record.verdict, actions: [],
            },
        });
    }
    cands.sort(cmp);

    const picked: Candidate[] = [];
    let sCount = 0;
    let rumorCount = 0;
    for (const c of cands) {
        if (picked.length >= t.count) break;
        if (c.headline.grade === 'S' && c.headline.source === 'event') {
            if (sCount >= t.maxS) continue;
            sCount++;
        }
        if (c.isRumorSlot) {
            if (rumorCount >= t.maxRumor) continue;
            rumorCount++;
        }
        picked.push(c);
    }

    // 保底：S／A 分數高於其他級，且傳聞最多 1 位，故只要有 S／A（無則最大的 B）就一定入選，頭條永遠有料。
    return picked.map((c) => c.headline);
}
