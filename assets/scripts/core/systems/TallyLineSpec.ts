// @spec-source → 兵種（虎符）系統.md (doc_spec_0012) §G 劇本、§H 字串；PROG-2-1987（TRP-19 呼叫端改讀 Key）
/**
 * TallyLineSpec — 虎符劇本句的 i18n Key＋參數（純邏輯，不依賴 cc，不 import ui）
 *
 * core 只產出 { key, args }；顯示端用 i18n.t(key, ...args) 組字。
 * 查不到 Key（t 回傳 key 本身、或未載入語系）時，退回下方繁中模板，與 zh-TW.json 同文。
 *
 * Unity 對照：LocalizedString 帶 Arguments，表格缺條目時用預設文字。
 */

export interface TallyLine {
    key: string;
    args: string[];
}

export type TallyTranslate = (key: string, ...args: string[]) => string;

/** 退役武將的虎符收回倉庫的提示 */
export const TALLY_RETIRE_RECLAIM_KEY = 'ui.tally.retire.reclaimed';

/** 保底繁中模板（與 assets/resources/i18n/zh-TW.json 同文，測試鎖住） */
const ZH_TW_FALLBACK: Readonly<Record<string, string>> = {
    SCRIPT_TALLY_PRODUCED: '{0} 殞落沙場後留下了【虎符：{1}】，精銳永存！',
    SCRIPT_SPIRIT_CARD_PRODUCED: '{0} 英魂不散，留下了【英靈卡：{0}】，已收入世家陳列室。',
    SCRIPT_SPIRIT_CARD_MERGED: '{0} 的英靈再度歸來，【英靈卡：{0}】的血脈積分累加了。',
    UI_SPIRIT_HERO_FALLEN: '大星隕落，英魂不滅，化作祖靈護佑子孫！',
    UI_DUAL_CARD_SPIRIT_STATS: '{0} 的英靈卡定格：統 {1}／武 {2}／智 {3}／政 {4}／魅 {5}',
    UI_DUAL_CARD_DEED: '功業：{0}',
    UI_DUAL_CARD_TALLY_APTITUDE: '{0} 的虎符：{1}（適性 {2}），已自動歸入國庫虎符池。',
    SCRIPT_TALLY_EQUIP: '{0} 裝備了【{1}】，現可指揮 {2}！',
    SCRIPT_TALLY_UNEQUIP: '{0} 卸下了【{1}】。',
    SCRIPT_TALLY_STAR_UP: '【{0}】升至 {1}★！{2} 戰力大幅提升！',
    SCRIPT_TALLY_LOYALTY_DROP: '{0} 對被拔除虎符一事感到不滿，忠誠度下降。',
    SCRIPT_TALLY_BAI_MA: '白馬如雪、銀槍似霜——白馬義從，天下無敵！',
    SCRIPT_TALLY_XIAN_ZHEN: '陷陣之志，有死無生——高順的鐵軍重現人間！',
    SCRIPT_DUEL_FAME: '{0} 單挑獲勝，名聲 +{1}！',
    SCRIPT_DUEL_FALLEN: '{0} 單挑落敗被斬，戰歿沙場。',
    SCRIPT_CAPTURE_BEHEADED: '{0}被{1}擒獲，遭斬首。',
    SCRIPT_CAPTURE_SURRENDERED: '{0}被{1}擒獲，歸降敵軍。',
    SCRIPT_CAPTURE_IMPRISONED: '{0}被{1}擒獲，遭關押。',
    SCRIPT_CAPTURE_RELEASED: '{0}被{1}擒獲，隨後獲釋。',
    'ui.lobby.lead.replaced': '主將改由{0}擔任。',
    [TALLY_RETIRE_RECLAIM_KEY]: '{0}退役，虎符已收回倉庫。',
    SCRIPT_CAPTIVE_SERVED: '{0}在{1}關滿四季，獲釋歸隊。',
    SCRIPT_CAPTIVE_RANSOMED: '{0}經{1}同意索回，獲釋歸隊。',
};

function fill(template: string, args: readonly string[]): string {
    return template.replace(/\{(\d+)\}/g, (match, index: string) => args[Number(index)] ?? match);
}

/** 用 translate 組字；沒給 translate 或查不到 Key 時用繁中保底 */
export function formatTallyLine(line: TallyLine, translate?: TallyTranslate): string {
    const translated = translate?.(line.key, ...line.args);
    if (translated && translated !== line.key) return translated;
    const template = ZH_TW_FALLBACK[line.key];
    return template ? fill(template, line.args) : line.key;
}
