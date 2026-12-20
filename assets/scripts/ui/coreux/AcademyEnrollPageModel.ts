// @spec-source → 學府入學選人與傳承者選擇（派工 12/17 15:40 傳承組裁決）
/**
 * AcademyEnrollPageModel — 入學選人＋傳承者頁的純資料轉換（不依賴 cc）。
 *
 * 輸入是「現有存檔整理好的資料」（孩子清單、雙親、祖父母），輸出是 AcademyEnrollLayout 要的 view。
 * 規則（裁決）：
 *   - 來源沿用現有傳承池（雙親＋祖父母），本檔不新增規則、不改數值。
 *   - 進頁時預選雙親（最多 2 位）；祖父母列為候選可換。
 *   - 不足兩位就照實顯示一位，不湊假資料。
 *   - 「帶來什麼」由現有因子資料算出（取前兩個因子名），沒有因子就寫「尚無因子」。
 *   - 入學選人的候選列＝目前可入學的孩子；只有一位就只顯示一位。
 */
import type { AcademyCandidate, AcademyEnrollView, AcademyLineageView } from './AcademyEnrollLayout';

export interface EnrollPageChild {
    id: string;
    name: string;
    age: number;
}

/** 傳承來源（雙親或祖父母）。factorNames 為現有因子資料的顯示名，已由呼叫端轉好 */
export interface EnrollPageLineageSource {
    id: string;
    name: string;
    factorNames: readonly string[];
}

export interface EnrollPageInput {
    /** 目前可入學的孩子；沒有時 children 為空陣列 */
    children: readonly EnrollPageChild[];
    /** 目前焦點孩子的索引 */
    childIndex: number;
    /** 雙親（進頁預選） */
    parents: readonly EnrollPageLineageSource[];
    /** 祖父母（候選可換） */
    grandparents: readonly EnrollPageLineageSource[];
    /** 目前已選傳承者 id（最多 2 個） */
    chosenIds: readonly string[];
    /** 控制器判定可否入學（年齡、入學令、教官都已算入） */
    canEnroll: boolean;
}

export const ENROLL_PAGE_LINEAGE_MAX = 2;

export function defaultLineageChosenIds(parents: readonly EnrollPageLineageSource[]): string[] {
    return parents.slice(0, ENROLL_PAGE_LINEAGE_MAX).map((p) => p.id);
}

/** 傳承池：雙親在前、祖父母在後，同 id 只留第一次出現 */
export function lineagePool(input: Pick<EnrollPageInput, 'parents' | 'grandparents'>): EnrollPageLineageSource[] {
    const seen = new Set<string>();
    const out: EnrollPageLineageSource[] = [];
    for (const src of [...input.parents, ...input.grandparents]) {
        if (seen.has(src.id)) continue;
        seen.add(src.id);
        out.push(src);
    }
    return out;
}

/** 點一下傳承候選：已選就取消，未選且未滿就加入；滿了不動 */
export function toggleLineageChoice(chosenIds: readonly string[], id: string): string[] {
    if (chosenIds.includes(id)) return chosenIds.filter((x) => x !== id);
    if (chosenIds.length >= ENROLL_PAGE_LINEAGE_MAX) return [...chosenIds];
    return [...chosenIds, id];
}

/** 「帶來什麼」：取前兩個因子名，沒有因子就寫明尚無 */
export function lineageNoteOf(src: EnrollPageLineageSource): string {
    const names = src.factorNames.slice(0, 2);
    return names.length > 0 ? `帶來：${names.join('、')}` : '帶來：尚無因子';
}

function toCandidate(src: EnrollPageLineageSource, picked: boolean, focus: boolean): AcademyCandidate {
    return { id: src.id, name: src.name, note: lineageNoteOf(src), picked, focus };
}

/** 入學選人畫面：候選是可入學的孩子，焦點是 childIndex */
export function enrollPageView(input: EnrollPageInput): AcademyEnrollView {
    const pool = lineagePool(input);
    const chosen = pool.filter((p) => input.chosenIds.includes(p.id));
    const focusIdx = input.children.length > 0 ? Math.min(Math.max(0, input.childIndex), input.children.length - 1) : -1;
    const hero = focusIdx >= 0 ? input.children[focusIdx] : null;
    return {
        candidates: input.children.map((c, i) => ({ id: c.id, name: c.name, note: `${c.age} 歲`, picked: false, focus: i === focusIdx })),
        heroName: hero ? hero.name : '',
        heroId: hero ? hero.id : '',
        lineageNames: chosen.map((c) => c.name),
        enrollLabel: '入學',
        enrollEnabled: hero !== null && input.canEnroll,
    };
}

/** 傳承者畫面：上方是已選（最多 2），下方是其餘傳承池 */
export function lineagePageView(input: EnrollPageInput): AcademyLineageView {
    const pool = lineagePool(input);
    const chosen = pool.filter((p) => input.chosenIds.includes(p.id)).slice(0, ENROLL_PAGE_LINEAGE_MAX);
    const chosenSet = new Set(chosen.map((c) => c.id));
    const rest = pool.filter((p) => !chosenSet.has(p.id));
    return {
        title: '傳承者',
        subtitle: pool.length === 0 ? '沒有可選的傳承者' : `入學時選 ${Math.min(ENROLL_PAGE_LINEAGE_MAX, pool.length)} 位`,
        chosen: chosen.map((c) => toCandidate(c, true, false)),
        candidates: rest.map((c) => toCandidate(c, false, false)),
        noteTitle: '注意',
        noteLines: ['入學後不能換；會把上面寫的效果帶給學子'],
        confirmLabel: `確定傳承者（已選 ${chosen.length} / ${ENROLL_PAGE_LINEAGE_MAX}）`,
        confirmEnabled: chosen.length >= 1,
        resetLabel: '重選',
    };
}
