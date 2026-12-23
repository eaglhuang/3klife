/**
 * LifeBondsUiModel — 結親生子畫面的純邏輯（無 Cocos 依賴、無中文字串；PROG-2-12623）
 *
 * 條件一律走 core/life/LifeBonds.ts（數值在 life-bonds.json）；這裡只做「試算可不可以」與整理成畫面要的資料。
 * 真正寫入只透過 GameSession 的 becomeLifeConfidants／marryLifeConfidants／haveLifeBondChild。
 */
import {
    becomeConfidants, lifeBondOf, marryConfidants, LIFE_BONDS_CONFIG,
    type DojoCandidate, type LifeBond, type LifeBondPerson, type LifeBondReason, type LifeBondsConfig,
} from '../../core/life/LifeBonds';

/** 通用符號，不依賴字型 */
export const BOND_BADGE_ICON: Readonly<Record<'confidant' | 'married', string>> = Object.freeze({
    confidant: '☆',
    married: '♥',
});

/** 每組短句的變體數（key 為 <base>.1 … <base>.N） */
export const BOND_LINE_VARIANTS = 3;

/** 依種子穩定挑一句變體 key（同一件事每次一樣，不同事有變化） */
export function pickLineKey(base: string, variants: number, seed: string): string {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return `${base}.${(h % Math.max(1, variants)) + 1}`;
}

export type BondOfferKind = 'confidant' | 'marry';

export interface BondOffer {
    kind: BondOfferKind;
    icon: string;
    /** 目前能不能按 */
    enabled: boolean;
    /** 不能按的原因（給提示用 key 後綴：life.bond.reason.<reason>） */
    reason?: LifeBondReason;
}

export interface BondOfferInput {
    bonds: readonly LifeBond[];
    a: LifeBondPerson;
    b: LifeBondPerson;
    friendship: number;
    seasonIndex: number;
    cfg?: LifeBondsConfig;
}

/**
 * 好感低於此值時完全不顯示知己／結親鈕（避免每次都看到）；達到此值但未到知己門檻（70）時給灰鈕＋原因。
 * 門檻 70 來自 life-bonds.json 的 confidantMinFriendship，這裡只定下限。
 */
export const BOND_HINT_MIN_FRIENDSHIP = 50;

/**
 * 這一對現在能做什麼：已是知己（未結親）→ 只給「結親」；已結親 → 沒有項目；其餘給「知己」。
 * 只試算，不寫入。好感低於 BOND_HINT_MIN_FRIENDSHIP 整組不給；介於其間的項目 enabled 為 false（灰鈕，帶原因）。
 */
export function bondOffersFor(input: BondOfferInput): BondOffer[] {
    const cfg = input.cfg ?? LIFE_BONDS_CONFIG;
    const bond = lifeBondOf(input.bonds, input.a.id, input.b.id);
    if (bond && bond.kind !== 'confidant') return [];
    if (!(input.friendship >= BOND_HINT_MIN_FRIENDSHIP)) return [];
    if (bond) {
        const out = marryConfidants(input.bonds, input.a, input.b, input.friendship, input.seasonIndex, cfg);
        return [{ kind: 'marry', icon: BOND_BADGE_ICON.married, enabled: out.ok, ...(out.ok ? {} : { reason: out.reason }) }];
    }
    const out = becomeConfidants(input.bonds, input.a, input.b, input.friendship, input.seasonIndex, cfg);
    return [{ kind: 'confidant', icon: BOND_BADGE_ICON.confidant, enabled: out.ok, ...(out.ok ? {} : { reason: out.reason }) }];
}

/** 頭上小標記：已結親 ♥ 優先，其次知己 ☆；沒有回 null */
export function bondBadgeOf(bonds: readonly LifeBond[], id: string): { kind: 'confidant' | 'married'; icon: string } | null {
    let kind: 'confidant' | 'married' | null = null;
    for (const b of bonds) {
        if (b.kind === 'widowed' || (b.a !== id && b.b !== id)) continue;
        if (b.kind === 'married') { kind = 'married'; break; }
        kind = 'confidant';
    }
    return kind ? { kind, icon: BOND_BADGE_ICON[kind] } : null;
}

/** 所有有標記的武將 id → 標記圖示（街上一次掃描用） */
export function bondBadgeMap(bonds: readonly LifeBond[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const b of bonds) {
        if (b.kind === 'widowed') continue;
        for (const id of [b.a, b.b]) {
            if (b.kind === 'married' || !out.has(id)) out.set(id, BOND_BADGE_ICON[b.kind]);
        }
    }
    return out;
}

export interface BondBirthHost {
    lifeBonds: readonly LifeBond[];
    haveLifeBondChild(aId: string, bId: string): { ok: boolean; reason?: LifeBondReason; childId?: string };
}

export interface BondBirth {
    parentA: string;
    parentB: string;
    childId: string;
}

/** 季節推進後：逐一檢查已結親的一對，條件到了就生（經 session 方法寫入），回傳這次出生的子嗣 */
export function collectSeasonBirths(host: BondBirthHost): BondBirth[] {
    const out: BondBirth[] = [];
    for (const bond of host.lifeBonds) {
        if (bond.kind !== 'married') continue;
        const r = host.haveLifeBondChild(bond.a, bond.b);
        if (r.ok && r.childId) out.push({ parentA: bond.a, parentB: bond.b, childId: r.childId });
    }
    return out;
}

/** 出生泡泡：頭上冒在父方（a）頭上；文字由呼叫端翻譯，{0}＝母或另一方的名字 */
export function birthBubbleOf(birth: BondBirth, t: (key: string) => string, nameOf: (id: string) => string): { actorId: string; text: string } | null {
    const template = t(pickLineKey('life.bond.born', BOND_LINE_VARIANTS, birth.childId));
    if (!template) return null;
    return { actorId: birth.parentA, text: template.split('{0}').join(nameOf(birth.parentB)) };
}

export interface DojoCandidateRow {
    childId: string;
    parentA: string;
    parentB: string;
    parentNames: [string, string];
    /** 出生至今的季數（不小於 0） */
    ageSeasons: number;
}

/** 道場候補名單（唯讀）：最新出生的在前 */
export function dojoCandidateRows(
    candidates: readonly DojoCandidate[],
    nameOf: (id: string) => string,
    currentSeason: number,
): DojoCandidateRow[] {
    return Array.from(candidates)
        .sort((x, y) => y.bornSeasonIndex - x.bornSeasonIndex)
        .map((c) => ({
            childId: c.childId,
            parentA: c.parentA,
            parentB: c.parentB,
            parentNames: [nameOf(c.parentA), nameOf(c.parentB)] as [string, string],
            ageSeasons: Math.max(0, currentSeason - c.bornSeasonIndex),
        }));
}
