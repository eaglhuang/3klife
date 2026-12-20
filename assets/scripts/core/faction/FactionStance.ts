/**
 * FactionStance.ts — 勢力關係判定（線6 第一步，PROG-2-12576）
 * 純邏輯；RelationTier 字串與 core/systems/RivalNations.ts 對齊（不修改該檔）。
 */
import type { RelationTier } from '../systems/RivalNations';
import type { FactionStance } from '../../shared/presentation/FactionPlateColor';

/** 關係階級 → 色票立場：同盟／友好為 ally，中立／冷淡為 neutral，敵對／宿敵為 hostile */
export function stanceFromRelationTier(tier: RelationTier): Exclude<FactionStance, 'self'> {
    switch (tier) {
        case 'ally':
        case 'friendly':
            return 'ally';
        case 'neutral':
        case 'cold':
            return 'neutral';
        case 'hostile':
        case 'nemesis':
            return 'hostile';
    }
}

/** 武將所屬勢力相對玩家勢力的立場：同國為 self，否則依關係階級；查不到階級為 neutral */
export function stanceOfGeneral(
    generalNationId: string,
    playerNationId: string,
    tierOfNation: (nationId: string) => RelationTier | undefined,
): FactionStance {
    if (generalNationId === playerNationId) return 'self';
    const tier = tierOfNation(generalNationId);
    return tier === undefined ? 'neutral' : stanceFromRelationTier(tier);
}
