// @spec-source → 生活技能專屬玩法企劃表；PROG-2-12013
/**
 * SkillPlayRegistry.ts — 生活技能專屬玩法登錄表（skillId → 玩法）
 *
 * 沒登錄的技能沿用舊的 8 種共用機制；之後每實作一項，在 ENTRIES 加一行即可，面板與結算不用改。
 */
import type { PartTint, SkillPlayEntry } from './SkillPlayTypes';
import { ARCHERY_ENTRY } from './games/ArcheryPlay';
import { CHESS_ENTRY } from './games/ChessPlay';
import { COOKING_ENTRY } from './games/CookingPlay';
import { FISH_ENTRY } from './games/FishingPlay';
import { SMITH_ENTRY } from './games/SmithingPlay';
import { TEA_ENTRY } from './games/TeaBrewPlay';
// 第 5 組（醫術與買賣）
import { HERBAL_ENTRY } from './games/HerbalPlay';
import { ACU_ENTRY } from './games/AcupuncturePlay';
import { BONE_ENTRY } from './games/BoneSettingPlay';
import { MIDWIFE_ENTRY } from './games/MidwifePlay';
import { MASSAGE_ENTRY } from './games/MassagePlay';
import { TRADE_ENTRY } from './games/TradingPlay';
import { STALL_ENTRY } from './games/StreetStallPlay';
import { APPRAISE_ENTRY } from './games/AppraisalPlay';

const ENTRIES: readonly SkillPlayEntry[] = [
    TEA_ENTRY, SMITH_ENTRY, FISH_ENTRY, ARCHERY_ENTRY, CHESS_ENTRY, COOKING_ENTRY,
    HERBAL_ENTRY, ACU_ENTRY, BONE_ENTRY, MIDWIFE_ENTRY, MASSAGE_ENTRY, TRADE_ENTRY, STALL_ENTRY, APPRAISE_ENTRY,
];
const BY_SKILL = new Map<string, SkillPlayEntry>(ENTRIES.map((e) => [e.def.skillId, e]));

export function findSkillPlay(skillId: string | null | undefined): SkillPlayEntry | null {
    return (skillId && BY_SKILL.get(skillId)) || null;
}

export function listSkillPlays(): readonly SkillPlayEntry[] {
    return ENTRIES;
}

/** 缺圖清單：所有已登錄玩法中標了 missingArt 的圖案（給美術派工用） */
export function collectMissingArt(): { skillId: string; partId: string; need: string }[] {
    const out: { skillId: string; partId: string; need: string }[] = [];
    for (const e of ENTRIES) for (const a of e.def.art) if (a.missingArt) out.push({ skillId: e.def.skillId, partId: a.id, need: a.missingArt });
    return out;
}

/** 食材色調（烹飪）：給面板配色 */
export const TINT_RGB: Record<PartTint, [number, number, number]> = {
    none: [200, 200, 200], good: [110, 200, 120], ok: [240, 200, 90], bad: [220, 90, 80], hot: [255, 110, 50], cold: [120, 120, 130],
    black: [30, 30, 36], white: [240, 240, 235], green: [130, 200, 100], oolong: [190, 140, 70], black_tea: [90, 50, 40], gold: [240, 190, 80],
    item0: [230, 90, 70], item1: [120, 190, 90], item2: [240, 200, 90], item3: [170, 110, 190], item4: [90, 160, 220],
};
