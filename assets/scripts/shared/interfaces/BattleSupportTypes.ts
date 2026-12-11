/**
 * 戰場輔助將領排的共用型別與常數（純型別＋常數，零依賴）。
 * 自 core/systems/BattleSupportRow 搬出，讓 shared 介面層可引用而不反向依賴 core；
 * BattleSupportRow 以重新匯出保留原有引用路徑（零行為變更）。
 */

export const SUPPORT_ROLES = ['strategist', 'staff', 'logistics', 'reserve'] as const;
export type SupportRole = (typeof SUPPORT_ROLES)[number];

/** 彈卡與槽共用的武將資料（呼叫端由名冊或戰場武將組出，本檔不碰 cc 與 session） */
export interface SupportGeneralInfo {
    id: string;
    name: string;
    /** 稀有度字樣（SR／SSR…），沒有就不顯示 */
    rarity?: string;
    str?: number;
    lea?: number;
    int?: number;
    pol?: number;
    /** 戰法顯示名（已查表） */
    tactics?: readonly string[];
    /** 目前狀態（含剩餘回合），沒有給空陣列 */
    buffs?: readonly string[];
}

/** 主動技冷卻；total 為 0 代表沒有主動技 */
export interface SupportCooldown {
    remaining: number;
    total: number;
}

export interface SupportSlotInput {
    role: SupportRole;
    general?: SupportGeneralInfo | null;
    /** 軍師槽放的是我方主將（戰場沒有獨立軍師）：職稱顯示「主將」，不沿用「軍師」 */
    commander?: boolean;
    /** 參謀官：計謀點上限／開局加成 */
    tacticCapBonus?: number;
    tacticStartBonus?: number;
    /** 後勤官：軍糧上限加成 */
    foodCapBonus?: number;
    /** 軍師：環境加成百分點摘要與推薦對策缺口 */
    environmentText?: string;
    gaps?: readonly string[];
    cooldown?: SupportCooldown | null;
    /** 主動技名稱（彈卡顯示；沒有主動技不填） */
    activeSkillName?: string | null;
    /** 失能原因（i18n 文字）；有值即失能 */
    disabledReason?: string | null;
}
