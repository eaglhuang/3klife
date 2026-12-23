// @spec-source → 學府培育心情季事件與期中達標規格書 §8 外出遇到其他武將（相遇候選名單）
/**
 * AcademyOutingCandidates — 正式外出時產生相遇候選名單（純邏輯，不依賴 cc、不改存檔欄位）。
 *
 * 候選來源：玩家已有的武將（名冊）＋這位學員的宿敵（呼叫端傳入）。
 * 排除：學員自己、已過世、被俘或查無此人（不在場）。
 * 結果去重並以 codepoint 排序、取前 ACADEMY_OUTING_CANDIDATE_CAP 位（宿敵排在前面，優先保留），
 * 與名冊順序、Set 順序無關；同輸入必得同輸出。
 * 抽選本身仍由 rollAcademyOutingEncounter 以該局種子決定，這裡不抽。
 */

/** 候選名單長度上限（名冊很大時避免存檔膨脹；宿敵優先保留） */
export const ACADEMY_OUTING_CANDIDATE_CAP = 60;

export interface AcademyOutingCandidateSource {
    readonly id: string;
    readonly status?: string;
    readonly captivity?: unknown;
}

export interface AcademyOutingCandidateInput {
    /** 學員自己的武將 id（排除） */
    readonly selfId: string;
    /** 玩家已有的武將名冊 */
    readonly roster: readonly AcademyOutingCandidateSource[];
    /** 學員的宿敵武將 id；沒有宿敵資料就傳空陣列 */
    readonly rivalIds?: readonly string[];
    /** 查宿敵目前狀態；回 null 或 undefined＝不在場。沒傳則只認名冊裡找得到的宿敵 */
    readonly lookup?: (id: string) => AcademyOutingCandidateSource | null | undefined;
}

function present(g: AcademyOutingCandidateSource | null | undefined): g is AcademyOutingCandidateSource {
    if (!g || typeof g.id !== 'string' || g.id === '') return false;
    if ((g.status ?? '').toLowerCase() === 'dead') return false;
    return !g.captivity;
}

function byCodepoint(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/** 產生外出相遇候選名單（已去重、已排序、已截上限）；沒有人選回空陣列＝不相遇。 */
export function buildAcademyOutingCandidates(input: Readonly<AcademyOutingCandidateInput>): string[] {
    const byId = new Map<string, AcademyOutingCandidateSource>();
    for (const g of input.roster) if (g && typeof g.id === 'string') byId.set(g.id, g);
    const rivals = new Set<string>();
    for (const id of input.rivalIds ?? []) {
        if (id === input.selfId) continue;
        const g = input.lookup ? input.lookup(id) : byId.get(id);
        if (present(g)) rivals.add(g.id);
    }
    const others = new Set<string>();
    for (const g of byId.values()) {
        if (g.id === input.selfId || rivals.has(g.id)) continue;
        if (present(g)) others.add(g.id);
    }
    const ordered = [...Array.from(rivals).sort(byCodepoint), ...Array.from(others).sort(byCodepoint)];
    return ordered.slice(0, ACADEMY_OUTING_CANDIDATE_CAP).sort(byCodepoint);
}
