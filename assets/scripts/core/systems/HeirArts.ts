/**
 * HeirArts — 子嗣傳承奧義的純規則（不依賴 cc；開關由呼叫端判斷）。
 *
 * - 家學奧義：已啟用的紀錄在讀取時併進 inheritedUltimates，不寫回存檔。
 * - 學府結業：先擲覺醒（與培育同一套父母奧義＋綠色因子候選），再依評級贈送一招家傳奧義。
 * - 亂數由孩子與奧義 id 派生，不動 session 的亂數序。係數在 data/heir-arts-rules.json（暫定）。
 */
import type { FamilyArtRecord } from '../shared-base/SharedBaseTypes';
import { createSeededRng } from '../economy/GeneralTradeDecision';
import { childUltimateCandidates, unlockInheritedUltimate, type InheritedUltimate } from './ChildUltimateAwaken';
import rulesRaw from '../../../resources/data/heir-arts-rules.json';
import ultimatesRaw from '../../../resources/data/master/ultimate-definitions.json';

export const HEIR_ARTS_RULES = rulesRaw;

const DEFINITIONS = (ultimatesRaw.data as Array<{ id: string; inheritanceGeneId?: string }>)
    .map((d) => ({ ultimateId: d.id, inheritanceGeneId: d.inheritanceGeneId ?? '' }));

const GRADE_ORDER = ['D', 'C', 'B', 'A', 'S'];

export interface HeirArtsGeneral {
    id: string;
    fatherId?: string | null;
    motherId?: string | null;
    genes?: ReadonlyArray<{ id?: string; type?: string; level?: number }>;
    ultimateSlots?: ReadonlyArray<{ slot: number; ultimateId: string }>;
    inheritedUltimates?: readonly InheritedUltimate[];
}

/** 已啟用的家學奧義併進 inheritedUltimates；沒有、未啟用或已持有時原物件回傳 */
export function withFamilyArt<T extends object>(general: T, record: FamilyArtRecord | undefined): T {
    if (!record?.activated) return general;
    const owned = (general as HeirArtsGeneral).inheritedUltimates ?? [];
    const { list, added } = unlockInheritedUltimate(owned, record.artId, record.fromParentIds[0] ?? '');
    return added ? { ...general, inheritedUltimates: list } : general;
}

export function academyAwakenProbability(greenGeneLevel: number): number {
    const t = HEIR_ARTS_RULES.academyAwaken;
    const level = Number.isFinite(greenGeneLevel) && greenGeneLevel > 0 ? greenGeneLevel : 0;
    return Math.min(t.cap, t.baseRate + level * t.perGreenLevel);
}

export interface AcademyHeirArtsResult {
    inheritedUltimates: InheritedUltimate[];
    /** 覺醒到的奧義 */
    awakened: Array<{ ultimateId: string; fromFather: boolean }>;
    /** 畢業贈送的家傳奧義；沒送為 null */
    giftUltimateId: string | null;
}

/**
 * 學府結業的覺醒與贈送。父母只看本身的奧義欄位（與培育覺醒同一來源）。
 * 贈送順序：父母欄位由前到後（同欄位父先）；已持有的跳過。
 */
export function academyHeirArts(
    child: Readonly<HeirArtsGeneral>,
    roster: ReadonlyArray<Readonly<HeirArtsGeneral>>,
    grade: string,
): AcademyHeirArtsResult {
    const parents = [child.fatherId, child.motherId]
        .map((pid) => (pid ? roster.find((g) => g.id === pid) : undefined))
        .filter((p): p is Readonly<HeirArtsGeneral> => p !== undefined)
        .map((p) => ({
            parentUid: p.id,
            ultimateIds: [...(p.ultimateSlots ?? [])].sort((a, b) => a.slot - b.slot).map((s) => s.ultimateId)
                .filter((id) => DEFINITIONS.some((d) => d.ultimateId === id)),
        }));
    const genes = (child.genes ?? []).map((g) => ({ id: g.id ?? '', type: g.type ?? '', level: g.level ?? 0 }));
    const candidates = childUltimateCandidates({ genes }, parents, DEFINITIONS);
    let owned = [...(child.inheritedUltimates ?? [])];
    const awakened: AcademyHeirArtsResult['awakened'] = [];
    for (const c of candidates) {
        if (owned.some((u) => u.ultimateId === c.ultimateId)) continue;
        if (!(createSeededRng(`heir-academy|${child.id}|${c.ultimateId}`)() < academyAwakenProbability(c.greenGeneLevel))) continue;
        owned = unlockInheritedUltimate(owned, c.ultimateId, c.sourceParentUid).list;
        awakened.push({ ultimateId: c.ultimateId, fromFather: c.sourceParentUid === child.fatherId });
    }
    let giftUltimateId: string | null = null;
    if (GRADE_ORDER.indexOf(grade) >= GRADE_ORDER.indexOf(HEIR_ARTS_RULES.graduationGift.minGrade)) {
        // 保守取招：欄位最低的先（同欄位父先於母），不因因子對得上就跳送高階招
        const pool = parents
            .flatMap((p) => p.ultimateIds.map((id, order) => ({ id, from: p.parentUid, order })))
            .sort((a, b) => a.order - b.order);
        const gift = pool.find((x) => !owned.some((u) => u.ultimateId === x.id));
        if (gift) {
            owned = unlockInheritedUltimate(owned, gift.id, gift.from).list;
            giftUltimateId = gift.id;
        }
    }
    return { inheritedUltimates: owned, awakened, giftUltimateId };
}
