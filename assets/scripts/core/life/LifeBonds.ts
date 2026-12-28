/**
 * LifeBonds — 生活圈武將之間「好感→知己→結親→生子」（PROG-2-12616），純邏輯，不依賴 cc。
 *
 * - 好感沿用武將配對友誼（FriendshipService.getPair），本檔不另存好感值。
 * - 存檔只有兩個選填欄位：lifeBonds（每一對最多一筆，結親後由 confidant 改為 married）、lifeChildren。
 *   空陣列不寫；舊檔缺值視為空；壞資料丟棄。
 * - 子嗣只進「道場候補名單」（dojoCandidatesOf），不進武將名冊、不可招募。
 * 門檻在 resources/data/life-bonds.json（初版數值）。
 * 玩家自己的姻緣（LifeMarriage／家眷名冊）是另一條線，本檔不碰。
 */
import { ADULT_ONLY_AGE, isAtLeast } from '../../shared/rules/AgeGate';
import lifeBondsData from '../../../resources/data/life-bonds.json';
import lifeBondsKinData from '../../../resources/data/life-bonds-kin.json';

/** widowed＝配偶已過世；seasonIndex 改記過世那一季 */
export type LifeBondKind = 'confidant' | 'married' | 'widowed';

export interface LifeBond {
    /** a、b 依字串排序（a < b），同一對只有一種寫法 */
    a: string;
    b: string;
    kind: LifeBondKind;
    /** 成為知己／結親當下的季序；widowed 時為配偶過世的季序 */
    seasonIndex: number;
}

export interface LifeChild {
    parentA: string;
    parentB: string;
    childId: string;
    /** 出生季序 */
    seasonIndex: number;
}

/** 道場候補名單的一筆（唯讀）；不是可招募武將 */
export interface DojoCandidate {
    readonly childId: string;
    readonly parentA: string;
    readonly parentB: string;
    readonly bornSeasonIndex: number;
}

export interface LifeBondsConfig {
    confidantMinFriendship: number;
    marriageMinAge: number;
    firstChildMinSeasonsMarried: number;
    childIntervalSeasons: number;
    maxChildrenPerCouple: number;
    /** 喪偶後要隔幾季才能再婚（從過世那一季起算） */
    remarryWaitSeasons: number;
    /**
     * 功能旗標（預設 false）。關閉時：不新增知己／結親／生子、不把兩個存檔欄位送上雲端同步；
     * 已存在本機存檔的資料照常讀回、照常寫回本機，不清掉。
     * 開啟條件：伺服器白名單（sync06-patch-whitelist 的 lifeBonds、lifeChildren）已部署到正式環境之後。
     */
    bondsEnabled?: boolean;
}

export const LIFE_BONDS_CONFIG: LifeBondsConfig = { ...(lifeBondsData as Omit<LifeBondsConfig, 'marriageMinAge'>), marriageMinAge: ADULT_ONLY_AGE };

/** 兩個選填存檔欄位（頂層鍵名）；旗標關閉時只留本機、不上傳 */
export const LIFE_BONDS_SAVE_ROOTS: readonly string[] = ['lifeBonds', 'lifeChildren'];

let enabledOverride: boolean | null = null;

/** 功能旗標：預設讀 life-bonds.json 的 bondsEnabled（缺值＝關）；測試或遠端設定可用 setLifeBondsEnabled 覆寫，傳 null 還原 */
export function isLifeBondsEnabled(): boolean {
    return enabledOverride ?? LIFE_BONDS_CONFIG.bondsEnabled === true;
}

export function setLifeBondsEnabled(value: boolean | null): void {
    enabledOverride = value;
}

/** 旗標關閉時，同步層要留在本機、不送出的頂層欄位；旗標開啟回空 */
export function lifeBondsHeldBackRoots(): readonly string[] {
    return isLifeBondsEnabled() ? [] : LIFE_BONDS_SAVE_ROOTS;
}

/** 判定用的人物資料，由呼叫端從名冊取 */
export interface LifeBondPerson {
    id: string;
    age?: number;
    female: boolean;
    fatherId?: string;
    motherId?: string;
    /** 走不了這條線：暫停成親名單、已是玩家家眷配偶 */
    unavailable?: boolean;
}

export type LifeBondReason =
    | 'invalidPair' | 'unavailable' | 'kin' | 'lowFriendship' | 'alreadyConfidant' | 'notConfidant'
    | 'alreadyMarried' | 'mourning' | 'sameGender' | 'underage' | 'notMarried' | 'tooSoon' | 'childCap' | 'disabled';

export type LifeBondResult = { ok: true; bonds: LifeBond[] } | { ok: false; reason: LifeBondReason };
export type LifeChildResult = { ok: true; children: LifeChild[]; child: LifeChild } | { ok: false; reason: LifeBondReason };

function ordered(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
}

export function lifeBondOf(bonds: readonly LifeBond[], a: string, b: string): LifeBond | null {
    const [x, y] = ordered(a, b);
    return bonds.find((bond) => bond.a === x && bond.b === y) ?? null;
}

export function lifeSpouseOf(bonds: readonly LifeBond[], id: string): string | null {
    const bond = bonds.find((it) => it.kind === 'married' && (it.a === id || it.b === id));
    return bond ? (bond.a === id ? bond.b : bond.a) : null;
}

/**
 * 配偶過世：把 married 改成 widowed，季序改記過世那一季（死者會被移出名冊，事後推不出來，所以要當下記）。
 * 已是 widowed 的不再改，重複呼叫安全；沒有變動時回傳原陣列。
 */
export function widowLifeBonds(bonds: readonly LifeBond[], isDead: (id: string) => boolean, seasonIndex: number): readonly LifeBond[] {
    if (!bonds.some((b) => b.kind === 'married' && (isDead(b.a) || isDead(b.b)))) return bonds;
    return bonds.map((b): LifeBond => (b.kind === 'married' && (isDead(b.a) || isDead(b.b)) ? { ...b, kind: 'widowed', seasonIndex } : b));
}

/** 喪偶後還在等待期內（多次喪偶以最近一次為準） */
export function isLifeMourning(bonds: readonly LifeBond[], id: string, seasonIndex: number, cfg: LifeBondsConfig = LIFE_BONDS_CONFIG): boolean {
    return bonds.some((b) => b.kind === 'widowed' && (b.a === id || b.b === id) && seasonIndex < b.seasonIndex + cfg.remarryWaitSeasons);
}

interface KinData {
    parentChild: ReadonlyArray<{ parent: string; child: string }>;
    extra: ReadonlyArray<{ kind: string; a: string; b: string }>;
}

let kinPairs: Set<string> | null = null;

/** 史書記載的一等、二等親（親子、兄弟姊妹、祖孫、叔姑甥姪）；由 life-bonds-kin.json 推得，只算一次 */
function knownKinPairs(): Set<string> {
    if (kinPairs) return kinPairs;
    const data = lifeBondsKinData as KinData;
    const pairs = new Set<string>();
    const parentsOf = new Map<string, string[]>();
    const siblings = new Map<string, Set<string>>();
    const add = (x: string, y: string): void => { if (x !== y) pairs.add(ordered(x, y).join('|')); };
    const link = (x: string, y: string): void => {
        if (x === y) return;
        if (!siblings.has(x)) siblings.set(x, new Set<string>());
        if (!siblings.has(y)) siblings.set(y, new Set<string>());
        siblings.get(x)!.add(y);
        siblings.get(y)!.add(x);
    };
    data.parentChild.forEach((r) => {
        add(r.parent, r.child);
        parentsOf.set(r.child, [...(parentsOf.get(r.child) ?? []), r.parent]);
    });
    parentsOf.forEach((parents, child) => {
        // 同父或同母：同一位家長的子女互為手足
        data.parentChild.forEach((r) => {
            if (parents.indexOf(r.parent) >= 0 && r.child !== child) link(child, r.child);
        });
    });
    data.extra.forEach((r) => {
        if (r.kind === 'sibling') link(r.a, r.b);
        else if (r.kind === 'grandparent' || r.kind === 'uncle') add(r.a, r.b);
    });
    siblings.forEach((set, x) => { set.forEach((y) => add(x, y)); });
    // 祖孫：父母的父母；叔姑甥姪：父母的手足
    parentsOf.forEach((parents, child) => {
        parents.forEach((parent) => {
            (parentsOf.get(parent) ?? []).forEach((grand) => add(grand, child));
            siblings.get(parent)?.forEach((uncle) => add(uncle, child));
        });
    });
    kinPairs = pairs;
    return pairs;
}

/** 史書明載的近親（資料表）；測試與外部檢查用 */
export function isKnownKinPair(idA: string, idB: string): boolean {
    return knownKinPairs().has(ordered(idA, idB).join('|'));
}

/** 親子、同父或同母視為近親；內建武將沒有 fatherId／motherId，另查近親對照表 */
function isKin(a: LifeBondPerson, b: LifeBondPerson): boolean {
    return isKnownKinPair(a.id, b.id) || a.fatherId === b.id || a.motherId === b.id || b.fatherId === a.id || b.motherId === a.id
        || (!!a.fatherId && a.fatherId === b.fatherId) || (!!a.motherId && a.motherId === b.motherId);
}

export function becomeConfidants(
    bonds: readonly LifeBond[],
    a: LifeBondPerson,
    b: LifeBondPerson,
    friendship: number,
    seasonIndex: number,
    cfg: LifeBondsConfig = LIFE_BONDS_CONFIG,
): LifeBondResult {
    if (!a.id || !b.id || a.id === b.id) return { ok: false, reason: 'invalidPair' };
    if (lifeBondOf(bonds, a.id, b.id)) return { ok: false, reason: 'alreadyConfidant' };
    if (!(friendship >= cfg.confidantMinFriendship)) return { ok: false, reason: 'lowFriendship' };
    const [x, y] = ordered(a.id, b.id);
    return { ok: true, bonds: [...bonds, { a: x, b: y, kind: 'confidant', seasonIndex }] };
}

/** 結親：先是知己、好感仍達標、雙方成年、一男一女、非近親、雙方都未婚（喪偶者須過了等待期） */
export function marryConfidants(
    bonds: readonly LifeBond[],
    a: LifeBondPerson,
    b: LifeBondPerson,
    friendship: number,
    seasonIndex: number,
    cfg: LifeBondsConfig = LIFE_BONDS_CONFIG,
): LifeBondResult {
    if (!a.id || !b.id || a.id === b.id) return { ok: false, reason: 'invalidPair' };
    const bond = lifeBondOf(bonds, a.id, b.id);
    if (!bond) return { ok: false, reason: 'notConfidant' };
    if (lifeSpouseOf(bonds, a.id) || lifeSpouseOf(bonds, b.id)) return { ok: false, reason: 'alreadyMarried' };
    if (bond.kind !== 'confidant') return { ok: false, reason: 'notConfidant' };
    if (isLifeMourning(bonds, a.id, seasonIndex, cfg) || isLifeMourning(bonds, b.id, seasonIndex, cfg)) return { ok: false, reason: 'mourning' };
    if (a.unavailable || b.unavailable) return { ok: false, reason: 'unavailable' };
    // 年齡不明一律不放行
    if (!(isAtLeast(a.age, cfg.marriageMinAge) && isAtLeast(b.age, cfg.marriageMinAge))) return { ok: false, reason: 'underage' };
    if (a.female === b.female) return { ok: false, reason: 'sameGender' };
    if (isKin(a, b)) return { ok: false, reason: 'kin' };
    if (!(friendship >= cfg.confidantMinFriendship)) return { ok: false, reason: 'lowFriendship' };
    return { ok: true, bonds: bonds.map((it) => (it === bond ? { ...it, kind: 'married', seasonIndex } : it)) };
}

function childReadyAt(bond: LifeBond, own: readonly LifeChild[], cfg: LifeBondsConfig): number {
    return own.length === 0
        ? bond.seasonIndex + cfg.firstChildMinSeasonsMarried
        : Math.max(...own.map((c) => c.seasonIndex)) + Math.max(1, cfg.childIntervalSeasons);
}

export function haveLifeChild(
    bonds: readonly LifeBond[],
    children: readonly LifeChild[],
    a: string,
    b: string,
    seasonIndex: number,
    cfg: LifeBondsConfig = LIFE_BONDS_CONFIG,
    isActive?: (id: string) => boolean,
): LifeChildResult {
    const bond = lifeBondOf(bonds, a, b);
    if (!bond || bond.kind !== 'married') return { ok: false, reason: 'notMarried' };
    // 雙方任一位死亡、退役或不在名冊就不再生子
    if (isActive && !(isActive(bond.a) && isActive(bond.b))) return { ok: false, reason: 'unavailable' };
    const own = children.filter((c) => c.parentA === bond.a && c.parentB === bond.b);
    if (own.length >= cfg.maxChildrenPerCouple) return { ok: false, reason: 'childCap' };
    const readyAt = childReadyAt(bond, own, cfg);
    if (seasonIndex < readyAt) return { ok: false, reason: 'tooSoon' };
    if (own.some((c) => c.seasonIndex === seasonIndex)) return { ok: false, reason: 'tooSoon' };
    const child: LifeChild = { parentA: bond.a, parentB: bond.b, childId: `lifechild:${bond.a}:${bond.b}:${own.length + 1}`, seasonIndex };
    return { ok: true, children: [...children, child], child };
}

/** 換季結算：這次新出生的孩子 */
export interface LifeBirth {
    parentA: string;
    parentB: string;
    childId: string;
    /** 出生季序（補生時為到期的那一季，不一定是現在） */
    seasonIndex: number;
}

/**
 * 換季結算生子：每對已結親、雙方都在世且在名冊的夫妻，到期就生；一次跳多季會補齊，
 * 出生季用到期的那一季。首胎婚後 firstChildMinSeasonsMarried 季、之後每隔 childIntervalSeasons 季、最多 maxChildrenPerCouple 個。
 * 純函式，不寫存檔；呼叫端把回傳的 children 收下即可。
 */
export function settleLifeBirths(
    bonds: readonly LifeBond[],
    children: readonly LifeChild[],
    currentSeason: number,
    isActive: (id: string) => boolean,
    cfg: LifeBondsConfig = LIFE_BONDS_CONFIG,
): { children: LifeChild[]; births: LifeBirth[] } {
    let all: LifeChild[] = Array.from(children);
    const births: LifeBirth[] = [];
    bonds.forEach((bond) => {
        if (bond.kind !== 'married' || !isActive(bond.a) || !isActive(bond.b)) return;
        let own = all.filter((c) => c.parentA === bond.a && c.parentB === bond.b);
        while (own.length < cfg.maxChildrenPerCouple) {
            const readyAt = childReadyAt(bond, own, cfg);
            if (currentSeason < readyAt) break;
            const child: LifeChild = { parentA: bond.a, parentB: bond.b, childId: `lifechild:${bond.a}:${bond.b}:${own.length + 1}`, seasonIndex: readyAt };
            all = [...all, child];
            own = [...own, child];
            births.push({ parentA: bond.a, parentB: bond.b, childId: child.childId, seasonIndex: readyAt });
        }
    });
    return { children: all, births };
}

export function dojoCandidatesOf(children: readonly LifeChild[]): DojoCandidate[] {
    return children.map((c) => ({ childId: c.childId, parentA: c.parentA, parentB: c.parentB, bornSeasonIndex: c.seasonIndex }));
}

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isSeason = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

const BOND_KIND_RANK: Readonly<Record<LifeBondKind, number>> = { confidant: 0, married: 1, widowed: 2 };

/** 讀檔整理：同一對只留一筆（widowed > married > confidant） */
export function normalizeLifeBonds(raw: unknown): LifeBond[] {
    if (!Array.isArray(raw)) return [];
    const byPair = new Map<string, LifeBond>();
    for (const item of raw as Array<Partial<LifeBond> | null>) {
        if (!item || !isId(item.a) || !isId(item.b) || item.a === item.b || !isSeason(item.seasonIndex)) continue;
        if (item.kind !== 'confidant' && item.kind !== 'married' && item.kind !== 'widowed') continue;
        const [a, b] = ordered(item.a, item.b);
        const key = `${a}|${b}`;
        const kept = byPair.get(key);
        if (kept && kept.kind !== 'confidant' && BOND_KIND_RANK[kept.kind] >= BOND_KIND_RANK[item.kind]) continue;
        byPair.set(key, { a, b, kind: item.kind, seasonIndex: item.seasonIndex });
    }
    return Array.from(byPair.values());
}

/** 讀檔整理：childId 重複只留第一筆 */
export function normalizeLifeChildren(raw: unknown): LifeChild[] {
    if (!Array.isArray(raw)) return [];
    const byId = new Map<string, LifeChild>();
    for (const item of raw as Array<Partial<LifeChild> | null>) {
        if (!item || !isId(item.parentA) || !isId(item.parentB) || !isId(item.childId) || !isSeason(item.seasonIndex)) continue;
        if (!byId.has(item.childId)) byId.set(item.childId, { parentA: item.parentA, parentB: item.parentB, childId: item.childId, seasonIndex: item.seasonIndex });
    }
    return Array.from(byId.values());
}
