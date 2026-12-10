// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12、§12.1 世家頁（PROG-2-10649）
/**
 * LineageHouseModel — 武將介紹頁「世家」頁的資料層 ViewModel（純邏輯，不依賴 cc，不碰 UI 節點）。
 *
 * 世家頁版面：父母（上）、本人與配偶（中，多配偶可左右捲）、子女含義子與家臣子（下，可捲動）；不顯示世家姓（12/05 撤回）。
 * 輸出只含 i18n key 與參數，不寫死顯示字串。所有欄位皆可缺省，缺值給保守預設、不拋錯。
 * 子嗣清單來源尚未接上（見 PROG-2-10649 缺口），目前由呼叫端傳入；沒有資料時給空狀態 key。
 */

export interface LineageHousePersonInput {
    id: string;
    name: string;
    gender?: string | null;
}

/** 子女來源：親生（宗族生世）、義子、家臣子嗣。 */
export type LineageHouseChildKind = 'biological' | 'godchild' | 'retainer';

export interface LineageHouseChildInput extends LineageHousePersonInput {
    kind: LineageHouseChildKind;
}

export interface LineageHouseInput {
    self: LineageHousePersonInput;
    /** 父母（最多兩位）；缺一格即顯示該格空狀態。 */
    parents?: readonly [LineageHousePersonInput | null | undefined, LineageHousePersonInput | null | undefined] | null;
    /** 配偶，可多位。 */
    spouses?: readonly (LineageHousePersonInput | null | undefined)[] | null;
    /** 子女，含義子與家臣子。 */
    children?: readonly (LineageHouseChildInput | null | undefined)[] | null;
}

export interface LineageHouseText {
    key: string;
    params?: Readonly<Record<string, string | number>>;
}

export interface LineageHousePersonView {
    id: string;
    name: string;
    gender: 'male' | 'female';
}

export interface LineageHouseChildView extends LineageHousePersonView {
    kind: LineageHouseChildKind;
    /** 子女來源的顯示字 key（親生／義子／家臣子）。 */
    kindLabel: LineageHouseText;
}

export interface LineageHouseViewModel {
    title: LineageHouseText;
    /** 父母固定兩格；空格為 null，UI 顯示「父母未知」。 */
    parents: readonly [LineageHousePersonView | null, LineageHousePersonView | null];
    parentsEmpty: LineageHouseText | null;
    self: LineageHousePersonView;
    spouses: readonly LineageHousePersonView[];
    spousesEmpty: LineageHouseText | null;
    children: readonly LineageHouseChildView[];
    childrenEmpty: LineageHouseText | null;
}

function genderOf(value: string | null | undefined): 'male' | 'female' {
    return value === 'female' || value === '女' ? 'female' : 'male';
}

function personOf(input: LineageHousePersonInput | null | undefined): LineageHousePersonView | null {
    if (!input || typeof input.id !== 'string') return null;
    return { id: input.id, name: typeof input.name === 'string' ? input.name : '', gender: genderOf(input.gender) };
}

const KIND_KEYS: Readonly<Record<LineageHouseChildKind, string>> = {
    biological: 'lineage.house.kind.biological',
    godchild: 'lineage.house.kind.godchild',
    retainer: 'lineage.house.kind.retainer',
};

/** 由輸入組出世家頁 ViewModel；輸入為 null 或缺欄位時仍回傳完整結構。 */
export function buildLineageHouseViewModel(input: Readonly<LineageHouseInput> | null | undefined): LineageHouseViewModel {
    const self: LineageHousePersonView = personOf(input?.self) ?? { id: '', name: '', gender: 'male' };

    const parentPair = input?.parents ?? [null, null];
    const parents = [personOf(parentPair[0]), personOf(parentPair[1])] as const;

    const spouses = (input?.spouses ?? [])
        .map((spouse) => personOf(spouse))
        .filter((spouse): spouse is LineageHousePersonView => spouse !== null);

    const children: LineageHouseChildView[] = [];
    for (const child of input?.children ?? []) {
        const person = personOf(child);
        if (!person || !child) continue;
        const kind: LineageHouseChildKind = child.kind === 'godchild' || child.kind === 'retainer' ? child.kind : 'biological';
        children.push({ ...person, kind, kindLabel: { key: KIND_KEYS[kind] } });
    }

    return {
        title: { key: 'lineage.house.title' },
        parents,
        parentsEmpty: parents.every((p) => p === null) ? { key: 'lineage.house.parentsUnknown' } : null,
        self,
        spouses,
        spousesEmpty: spouses.length === 0 ? { key: 'lineage.house.spouseEmpty' } : null,
        children,
        childrenEmpty: children.length === 0 ? { key: 'lineage.house.childEmpty' } : null,
    };
}

/** 名冊上與世家頁有關的欄位（只讀）。 */
export interface LineageHouseRosterEntry {
    id: string;
    name: string;
    gender?: string | null;
    /** 父、母武將 id（名冊欄位，生子時寫入）。 */
    fatherId?: string | null;
    motherId?: string | null;
}

/** 家族登記表成員（FamilyService.members() 的形狀，只取世家頁需要的欄位）。 */
export interface LineageHouseFamilyMember {
    personId: string;
    kind: 'spouse' | 'biological' | 'adopted' | 'retainerChild';
}

const FAMILY_CHILD_KIND: Readonly<Record<'biological' | 'adopted' | 'retainerChild', LineageHouseChildKind>> = {
    biological: 'biological',
    adopted: 'godchild',
    retainerChild: 'retainer',
};

/**
 * 由名冊與家族登記表組出世家頁輸入（純函式）。
 * - 父母：名冊 fatherId／motherId；名冊找不到的父母視為未知。
 * - 配偶：家族登記表 kind = spouse，依入族順序。
 * - 子女：家族登記表非配偶成員（親生／義子／家臣子），再加上名冊上 fatherId 或 motherId 指向本人、但未登記者（視為親生）。
 * 不含世家姓（12/05 PM 裁定撤回 houseSurnames；傳承頁改稱道場）。
 * 本人不在名冊時回傳 null。
 */
export function lineageHouseInputFromRoster(
    selfId: string,
    roster: readonly LineageHouseRosterEntry[],
    familyMembers: readonly LineageHouseFamilyMember[],
): LineageHouseInput | null {
    const byId = new Map<string, LineageHouseRosterEntry>();
    for (const entry of roster) {
        if (entry && typeof entry.id === 'string' && !byId.has(entry.id)) byId.set(entry.id, entry);
    }
    const self = byId.get(selfId);
    if (!self) return null;

    const toPerson = (id: string | null | undefined, fallbackGender?: 'male' | 'female'): LineageHousePersonInput | null => {
        if (!id || id === selfId) return null;
        const entry = byId.get(id);
        if (!entry) return null;
        return { id: entry.id, name: entry.name, gender: entry.gender ?? fallbackGender ?? null };
    };

    const parents: [LineageHousePersonInput | null, LineageHousePersonInput | null] = [
        toPerson(self.fatherId, 'male'),
        toPerson(self.motherId, 'female'),
    ];

    const spouses: LineageHousePersonInput[] = [];
    const children: LineageHouseChildInput[] = [];
    const seenChild = new Set<string>();
    for (const member of familyMembers) {
        if (!member || member.personId === selfId) continue;
        if (member.kind === 'spouse') {
            const spouse = toPerson(member.personId);
            if (spouse) spouses.push(spouse);
            continue;
        }
        const child = toPerson(member.personId);
        if (!child || seenChild.has(child.id)) continue;
        seenChild.add(child.id);
        children.push({ ...child, kind: FAMILY_CHILD_KIND[member.kind] ?? 'biological' });
    }
    for (const entry of roster) {
        if (!entry || entry.id === selfId || seenChild.has(entry.id)) continue;
        if (entry.fatherId !== selfId && entry.motherId !== selfId) continue;
        seenChild.add(entry.id);
        children.push({ id: entry.id, name: entry.name, gender: entry.gender ?? null, kind: 'biological' });
    }

    return {
        self: { id: self.id, name: self.name, gender: self.gender ?? null },
        parents,
        spouses,
        children,
    };
}

/** 家族登記表成員（含父母 id），逐位武將篩選用。 */
export interface LineageHouseFamilyMemberWithParents extends LineageHouseFamilyMember {
    parentIds?: readonly string[] | null;
}

/**
 * 組「某一位武將」的道場頁輸入（純函式）。
 * 家族登記表記的是整個家族，不能整張套給任何一位武將：
 * - 子女：登記表非配偶成員中 parentIds 含本人者，加上名冊 fatherId／motherId 指向本人者。
 * - 配偶：只認這些子女的另一位父母（登記表的配偶欄沒有記對象，不拿來推）。
 * 本人不在名冊時回傳 null。
 */
export function lineageHouseInputForGeneral(
    selfId: string,
    roster: readonly LineageHouseRosterEntry[],
    familyMembers: readonly LineageHouseFamilyMemberWithParents[],
): LineageHouseInput | null {
    const own = familyMembers.filter((m) => m.kind !== 'spouse' && (m.parentIds ?? []).includes(selfId));
    const childIds = new Set(own.map((m) => m.personId));
    for (const entry of roster) {
        if (entry.fatherId === selfId || entry.motherId === selfId) childIds.add(entry.id);
    }
    const coParents = new Set<string>();
    const addCoParent = (id: string | null | undefined): void => {
        if (id && id !== selfId) coParents.add(id);
    };
    for (const entry of roster) {
        if (!childIds.has(entry.id)) continue;
        addCoParent(entry.fatherId);
        addCoParent(entry.motherId);
    }
    for (const member of own) (member.parentIds ?? []).forEach(addCoParent);
    const spouses: LineageHouseFamilyMember[] = Array.from(coParents).map((personId) => ({ personId, kind: 'spouse' }));
    return lineageHouseInputFromRoster(selfId, roster, [...spouses, ...own]);
}
