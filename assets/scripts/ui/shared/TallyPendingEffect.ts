// 虎符殼戰法判定（PROG-2-10436）：UI 層唯一的判定入口，判定依據只來自 BattleSkillProfiles.pendingEffect，不在 UI 內另列清單。
import { isBattleSkillImplemented } from '../../battle/skills/BattleSkillProfiles';

/** 綁定的虎符戰法尚未實作效果（殼，TRP-15）：沒有綁定或已實作都回 false */
export function isTallyCardPendingEffect(data: { battleSkillId?: string }): boolean {
    return !!data.battleSkillId && !isBattleSkillImplemented(data.battleSkillId);
}
