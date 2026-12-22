/**
 * ChildSkillInheritance — 孩子出生時帶的技能資料（純邏輯，不依賴 cc；PROG-2-12508）
 *
 * 只填既有欄位，不新增存檔格式；舊存檔的孩子沒有這些欄位，讀取端照舊視為沒有。
 * 暫定規則（待總PM 確認，不擲骰、不改變培育的亂數順序）：
 *   - 固有技能：父親的，父親沒有才用母親的。
 *   - 戰法：父母各給一招天生戰法（各自的第一招；重複就改拿母親下一招），來源標為 bloodline。
 *   - 傳承奧義格：出生時是空的，培育覺醒或結業時才寫入。
 */
import type { GeneralConfig, GeneralTacticSlotConfig } from '../models/GeneralUnit';

export type ChildSkillFields = Pick<GeneralConfig, 'skillId' | 'tacticSlots' | 'inheritedUltimates'>;

/** 天生戰法；父母本身也是孩子時，用他從上一代得到的 */
function inbornTacticIds(parent: Readonly<GeneralConfig>): string[] {
    return (parent.tacticSlots ?? []).filter((slot) => (slot.source === 'inborn' || slot.source === 'bloodline') && !!slot.tacticId).map((slot) => slot.tacticId);
}

export function inheritChildSkills(father: Readonly<GeneralConfig>, mother: Readonly<GeneralConfig>): ChildSkillFields {
    const fromFather = inbornTacticIds(father)[0];
    const fromMother = inbornTacticIds(mother).find((id) => id !== fromFather);
    const tacticSlots = [fromFather, fromMother]
        .filter((id): id is string => !!id)
        .map((tacticId, index): GeneralTacticSlotConfig => ({ slotId: `slot-${index + 1}`, tacticId, source: 'bloodline' }));
    const skillId = father.skillId || mother.skillId;
    return {
        ...(skillId ? { skillId } : {}),
        ...(tacticSlots.length > 0 ? { tacticSlots } : {}),
        inheritedUltimates: [],
    };
}
