/**
 * AcademyInheritedOugi.ts — 孩子結業傳承父母一招專屬奧義（使用者 12/22 裁定，PROG-2-12508）
 *
 * 純邏輯，不依賴 cc。規則：
 *   - 評級門檻與武將結業送奧義相同（FINAL_ALLOC_OUGI_MIN_GRADE 以上）。
 *   - 候選＝父母「已經開了」的專屬奧義；孩子已經傳承過的不再選。
 *   - 父母各有時取稀有度高的一方；同級取轉數要求較高的那招；再相同以奧義 id 排序（不偏父系也不擲骰）。
 *   - 寫進孩子的 inheritedUltimates（既有欄位，等級 1）；父母都沒有就回 null，由呼叫端走固有技能升級。
 *   - 同一次結業只傳一次，標記與武將結業送奧義共用學識點帳本的 0 點明細。
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import { inferRarityTier } from '../../gacha/GachaRarity';
import { unlockInheritedUltimate, type InheritedUltimate } from '../ChildUltimateAwaken';
import { rarityRankOf } from '../GeneralSkillTemplates';
import { isUltimateSlotUnlocked } from '../UltimateSlotUnlock';
import type { AcademyGrade } from './AcademyGraduation';
import { ougiGrantAllowed } from './AcademyFinalAllocation';
import { hasOugiGrantMarker, withOugiGrantMarker } from './AcademyFinalAllocApply';

type ChildGeneral = GeneralConfig & { fatherId?: string; motherId?: string; inheritedUltimates?: InheritedUltimate[] };

export interface InheritedOugiPick {
    readonly ultimateId: string;
    readonly sourceParentUid: string;
}

/** 選出這次結業要傳承的一招；不是孩子、評級不夠、已傳過、父母都沒有可傳的都回 null */
export function pickInheritedOugi(
    child: Readonly<GeneralConfig>,
    grade: AcademyGrade,
    parentOf: (id: string) => Readonly<GeneralConfig> | undefined,
): InheritedOugiPick | null {
    if (!ougiGrantAllowed(grade) || hasOugiGrantMarker(child)) return null;
    const kid = child as Readonly<ChildGeneral>;
    const owned = new Set((kid.inheritedUltimates ?? []).map((u) => u.ultimateId));
    const candidates = [kid.fatherId, kid.motherId].flatMap((id) => {
        const parent = id ? parentOf(id) : undefined;
        if (!parent) return [];
        const rank = rarityRankOf(inferRarityTier(parent as GeneralConfig));
        return (parent.ultimateSlots ?? [])
            .filter((s) => s.isExclusive && !!s.ultimateId && !owned.has(s.ultimateId) && isUltimateSlotUnlocked(s, parent.rebirthCount))
            .map((s) => ({ ultimateId: s.ultimateId, sourceParentUid: parent.id, rank, rebirth: s.unlockReincarnation }));
    });
    candidates.sort((a, b) => b.rank - a.rank || b.rebirth - a.rebirth || (a.ultimateId < b.ultimateId ? -1 : a.ultimateId > b.ultimateId ? 1 : 0));
    const best = candidates[0];
    return best ? { ultimateId: best.ultimateId, sourceParentUid: best.sourceParentUid } : null;
}

/** 把選好的一招寫進孩子並記下本次結業已傳；不改輸入 */
export function applyInheritedOugi(child: Readonly<GeneralConfig>, pick: InheritedOugiPick): GeneralConfig {
    if (hasOugiGrantMarker(child)) return child as GeneralConfig;
    const { list, added } = unlockInheritedUltimate((child as Readonly<ChildGeneral>).inheritedUltimates ?? [], pick.ultimateId, pick.sourceParentUid);
    if (!added) return child as GeneralConfig;
    return withOugiGrantMarker({ ...child, inheritedUltimates: list } as GeneralConfig);
}

/** 語系還沒收錄時的繁中後備字（i18n-requests/PROG-2-12508-ougi.json） */
export const INHERITED_OUGI_TEXT_KEY = 'ui.academy.finalalloc.ougi.inherited';
export const INHERITED_OUGI_TEXT_FALLBACK = '傳承{parent}的奧義：{name}';

export function inheritedOugiLine(parentName: string, ultimateName: string, lookup: (key: string) => string): string {
    const got = lookup(INHERITED_OUGI_TEXT_KEY);
    const template = got && got !== INHERITED_OUGI_TEXT_KEY ? got : INHERITED_OUGI_TEXT_FALLBACK;
    const params: Record<string, string> = { parent: parentName, name: ultimateName };
    return template.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m);
}
