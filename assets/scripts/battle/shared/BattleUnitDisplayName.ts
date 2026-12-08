// @spec-source → 戰場畫面寫死中文稽核 第六批（PROG-2-11111）：兵種名顯示改依兵種／單位翻譯
import { TroopType } from '../../core/config/Constants';
import { buildTallyCardCatalog } from '../../core/config/TallyCardCatalog';
import { resolveTroopDisplayName } from '../../core/models/TroopUnit';

export type BattleUnitNameTranslate = (key: string, fallback: string) => string;

let proper: Map<string, string> | null = null;

/** 虎符目錄的專名（unitName，例如 陷陣營）→ 卡片 id；目錄只建一次 */
function properNameTacticId(name: string): string | null {
    if (!proper) {
        proper = new Map();
        for (const [id, card] of buildTallyCardCatalog()) {
            if (card.unitName && !proper.has(card.unitName)) proper.set(card.unitName, id);
        }
    }
    return proper.get(name) ?? null;
}

/**
 * 戰報／浮出提示用的單位顯示名（不改資料、不改存檔）：
 * - 通用名（等於該兵種的預設中文名，或沒有名字）→ battle.troop.<type>，缺鍵退回繁中。
 * - 專名（虎符卡的 unitName）→ battle.unit.name.<卡片id>；沒有該翻譯鍵就保留專名原文。
 * - 其他（武將名等）→ 原樣。
 */
export function resolveBattleUnitName(type: TroopType, name: string | null | undefined, tr: BattleUnitNameTranslate): string {
    const raw = name?.trim() ?? '';
    const generic = resolveTroopDisplayName(type);
    if (!raw || raw === generic) return tr(`battle.troop.${type}`, generic);
    const id = properNameTacticId(raw);
    return id ? tr(`battle.unit.name.${id}`, raw) : raw;
}
