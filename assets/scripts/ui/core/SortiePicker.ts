// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §10 候選
/**
 * SortiePicker — 「換將」頭像列的資料規則（純函式，不依賴 cc、不寫入編制）。
 * 三種版型共用：誰可以選、誰已上陣、怎麼排序。
 */
export type SortiePickRole = 'commander' | 'strategist' | 'deputy';
/** recommend＝位置加成＋兵種適性、power＝武將頁同一個戰力、rank＝官階（遊戲沒有武將等級） */
export type SortiePickSort = 'recommend' | 'power' | 'rank';
export const SORTIE_PICK_SORTS: readonly SortiePickSort[] = ['recommend', 'power', 'rank'];

export interface SortiePickCandidate {
    readonly id: string;
    readonly name: string;
    readonly lea: number;
    readonly str: number;
    readonly int: number;
    readonly pol: number;
    /** 兵種（小寫）→ 適性等級 */
    readonly aptitude: Readonly<Record<string, string>>;
    /** 武將頁顯示的戰力（shared/StatPower）；算不出來當 0 */
    readonly power: number;
    readonly rank: number;
    readonly eligible: boolean;
    readonly reasonText: string | null;
}

export interface SortiePickCell extends SortiePickCandidate {
    /** 目前在哪個位置；沒上陣為 null */
    readonly assignedRole: SortiePickRole | null;
    /** 就是這個位置現在的人 */
    readonly selected: boolean;
    readonly pickable: boolean;
}

export interface SortieLineupIds { readonly commander: string | null; readonly strategist: string | null; readonly deputy: string | null }

const GRADE_ORDER = ['S', 'A', 'B', 'C', 'D'];

/** 最擅長兵種的適性分數：S 為 5，沒有資料為 0 */
function bestGrade(c: SortiePickCandidate): number {
    return Math.max(0, ...Object.values(c.aptitude).map((grade) => {
        const index = GRADE_ORDER.indexOf(String(grade).toUpperCase());
        return index < 0 ? 0 : GRADE_ORDER.length - index;
    }));
}

/** 參謀官、後勤官的權重與 SortieDeploy 的加成公式一致；主將看統率與武力智力較高的一項。適性每級再加 3% */
function recommendScore(role: SortiePickRole, c: SortiePickCandidate): number {
    const base = role === 'strategist' ? c.int * 0.7 + c.pol * 0.5
        : role === 'deputy' ? c.lea + c.pol * 0.6
            : c.lea + Math.max(c.str, c.int);
    return base * (1 + bestGrade(c) * 0.03);
}

export function sortieAssignedRole(id: string, lineup: SortieLineupIds): SortiePickRole | null {
    if (id === lineup.commander) return 'commander';
    if (id === lineup.strategist) return 'strategist';
    return id === lineup.deputy ? 'deputy' : null;
}

/** 現任排第一，不能出戰的排最後，其餘照選定方式由高到低；同分照名冊順序 */
export function buildSortiePickCells(role: SortiePickRole, candidates: readonly SortiePickCandidate[], lineup: SortieLineupIds, sort: SortiePickSort = 'recommend'): SortiePickCell[] {
    const score = (c: SortiePickCandidate): number => (sort === 'recommend' ? recommendScore(role, c) : c[sort]);
    const cells = candidates.map((c) => {
        const assignedRole = sortieAssignedRole(c.id, lineup);
        // 主將不能兼任支援；要換主將得先從主將那格換
        const pickable = c.eligible && !(role !== 'commander' && assignedRole === 'commander');
        return { ...c, assignedRole, selected: assignedRole === role, pickable };
    });
    return cells
        .map((cell, index) => ({ cell, index }))
        .sort((a, b) => Number(b.cell.selected) - Number(a.cell.selected)
            || Number(b.cell.pickable) - Number(a.cell.pickable)
            || score(b.cell) - score(a.cell)
            || a.index - b.index)
        .map((x) => x.cell);
}

/**
 * 把某人放進某個位置後的陣容；id 為 null 是清空。
 * 參謀官與後勤官互選時直接對調；主將不能清空、也不能被選去當支援，這兩種回傳 null。
 */
export function lineupAfterPick(role: SortiePickRole, id: string | null, lineup: SortieLineupIds): SortieLineupIds | null {
    if (role === 'commander') {
        if (id === null) return null;
        return { commander: id, strategist: lineup.strategist === id ? null : lineup.strategist, deputy: lineup.deputy === id ? null : lineup.deputy };
    }
    if (id !== null && id === lineup.commander) return null;
    const other = role === 'strategist' ? 'deputy' : 'strategist';
    return { ...lineup, [role]: id, [other]: id !== null && lineup[other] === id ? lineup[role] : lineup[other] };
}
