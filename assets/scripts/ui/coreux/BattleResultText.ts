// @spec-source → 戰果頁新版型（PROG-2-12455），設計圖 core-ux6 橫式／直式 18～20
/** BattleResultText — 戰果頁的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12455.json 與這張表同值（測試會比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const BATTLE_RESULT_TEXT = Object.freeze({
    'ui.bresult.title.win3': '大勝',
    'ui.bresult.title.win': '勝利',
    'ui.bresult.title.win.exclaim': '戰鬥勝利！',
    'ui.bresult.cause.head': '首功武將：{0}',
    'ui.bresult.cause.line': '勝因：{0}',
    'ui.bresult.title.lose': '這次沒打贏',
    'ui.bresult.title.draw': '平手收兵',
    'ui.bresult.stars': '{0} 顆星',
    'ui.bresult.exp.head': '大家變強了',
    'ui.bresult.exp.more': '另有 {0} 位也有經驗',
    'ui.bresult.exp.gain': '+{0} 經驗',
    'ui.bresult.exp.up': '升級了！',
    'ui.bresult.exp.mvp': '首功',
    'ui.bresult.exp.level': 'Lv{0}',
    'ui.bresult.rewards.head': '帶回來的東西',
    'ui.bresult.rewards.none': '這次沒有帶回東西',
    'ui.bresult.dest.wallet': '進身上的金',
    'ui.bresult.dest.silver': '進銀兩',
    'ui.bresult.dest.treasury': '進府庫',
    'ui.bresult.dest.granary': '進糧倉',
    'ui.bresult.dest.bag': '進背包',
    'ui.bresult.lose.how': '怎麼贏',
    'ui.bresult.lose.where': '這場輸在哪裡',
    'ui.bresult.lose.keep': '還是有收穫',
    'ui.bresult.btn.report': '戰報',
    'ui.bresult.btn.retry': '再打一場',
    'ui.bresult.btn.lobby': '回大廳',
    'ui.bresult.report.title': '戰報',
    'ui.bresult.report.back': '回戰果',
    'ui.bresult.report.sub.win3': '大勝，三顆星',
    'ui.bresult.report.sub.win': '勝利，{0} 顆星',
    'ui.bresult.report.sub.lose': '這次沒打贏',
    'ui.bresult.report.sub.draw': '平手收兵',
    'ui.bresult.report.goals': '三顆星怎麼拿',
    'ui.bresult.report.key': '這場的重點',
    'ui.bresult.report.why.win': '為什麼贏',
    'ui.bresult.report.why.lose': '為什麼輸',
    'ui.bresult.report.why.draw': '為什麼平手',
    'ui.bresult.report.ok': '✓',
    'ui.bresult.report.no': '✗',
    'ui.bresult.fallback.win': '這場打贏了。',
    'ui.bresult.fallback.lose': '這場沒打贏。',
    'ui.bresult.fallback.draw': '這場打成平手。',
} as const);

export type BattleResultTextKey = keyof typeof BATTLE_RESULT_TEXT;
export type BattleResultT = UxT<BattleResultTextKey>;
export function battleResultText(lookup?: UxLookup): BattleResultT { return uxText(BATTLE_RESULT_TEXT, lookup); }
