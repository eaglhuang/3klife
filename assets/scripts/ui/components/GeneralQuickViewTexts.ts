import { battlePowerText } from '../../core/systems/StatLayers';
// @spec-source → 主戰場UI規格補充_v3.md (doc_ui_0003) §v3-5 主將屬性戰法快覽小窗；PROG-2-1864
/**
 * GeneralQuickViewTexts — 武將快覽小窗各欄位要顯示的文字
 *
 * 不碰節點，只把 GeneralQuickViewData 換成「layout id → 文字」，讓 Composite 一次 setTexts。
 * 敵方的血量與四圍顯示「???」，戰法不足三條補「——」。
 *
 * Unity 對照：Presenter 把 HeroData 轉成 ViewModel 字串，View 只負責 text = 。
 */
/** 快覽彈窗所需的資料結構 */
export interface GeneralQuickViewData {
    /** 武將姓名（如：關羽） */
    name:    string;
    /** 武將稱號（如：武聖） */
    title:   string;
    /** 陣營（如：蜀、魏、吳） */
    faction: string;
    /** 當前 HP */
    hp:      number;
    /** HP 上限 */
    maxHp:   number;
    /** 攻擊 */
    atk:     number;
    /** 防禦 */
    def:     number;
    /** 速度 */
    spd?:    number;
    /** 智力 */
    int?:    number;
    /** 戰法列表（最多顯示 3 個） */
    skills?: string[];
    /** true = 敵方武將（HP/攻/防遮蔽顯示為 ???） */
    isEnemy?: boolean;
    /** 武將 id，用來載入小窗左上的頭像（PROG-2-1865）；沒給就保留版面預設圖 */
    generalId?: string;
    /** 當前 Buff／Debuff 顯示名（含剩餘回合），空陣列顯示「無」（PROG-2-1872） */
    buffs?: string[];
}

/** 快覽小窗的戰法列數（版面 GQSkill1～3） */
export const QUICK_VIEW_SKILL_ROWS = 3;
const ENEMY_MASK = '???';
const EMPTY_SKILL = '——';

/** 快覽最後一列「當前 Buff」（主戰場UI規格書 §4.3，PROG-2-1872）；狀態在戰場上看得到，敵方也照列 */
export function quickViewBuffText(buffs: readonly string[] | undefined): string {
    const shown = (buffs ?? []).filter((b) => b.length > 0);
    return `✨ Buff：${shown.length > 0 ? shown.join('、') : '無'}`;
}

export function generalQuickViewTexts(data: GeneralQuickViewData): Record<string, string> {
    const mask = data.isEnemy ? ENEMY_MASK : null;
    const texts: Record<string, string> = {
        gqName: data.name,
        gqTitle: data.title,
        gqFaction: data.faction,
        gqHpRow: mask ? `❤ HP：${mask}` : `❤ HP：${data.hp.toLocaleString()} / ${data.maxHp.toLocaleString()}`,
        gqAtk: `⚔ 攻：${mask ?? data.atk}`,
        gqDef: `🛡 防：${mask ?? data.def}`,
        gqSpd: data.spd != null ? `🐎 速：${mask ?? data.spd}` : '',
        gqInt: data.int != null ? `🧠 智：${mask ?? battlePowerText(data.int)}` : '',
    };
    const skills = data.skills ?? [];
    for (let i = 0; i < QUICK_VIEW_SKILL_ROWS; i++) texts[`gqSkill${i + 1}`] = skills[i] ?? EMPTY_SKILL;
    texts.gqBuff = quickViewBuffText(data.buffs);
    return texts;
}
