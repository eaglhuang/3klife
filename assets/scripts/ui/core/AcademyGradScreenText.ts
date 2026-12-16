// @spec-source → 學府缺口稽核 A7（結業後畫面群）；畫面稿 72／74／75／76；PROG-2-11605
/**
 * AcademyGradScreenText — 結業後畫面群共用的文字查表（純邏輯，不依賴 cc）。
 *
 * 五個畫面元件（典禮、成績單、因子抽取、天賦覺醒、傳承入口）的新文案都以 ui.academy.gradscr.* 為前綴，
 * 語系檔還沒載入時退回這裡的繁中後備字（與 i18n/parts/GRADSCR.zh-TW.json 一致，測試會對照）。
 * 既有文案（ui.academy.ceremony.*、factordraw.*、lineageentry.*、awakenview.*）直接走語系查表。
 */
import { academyTextOf, type AcademyFlowTextLookup } from './AcademyFlowView';

const K = 'ui.academy.gradscr.';

export const GRAD_SCREEN_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}ceremony.step_info`]: '第 {0}／{1} 段',
    [`${K}ceremony.next`]: '下一段',
    [`${K}ceremony.finish`]: '領取成績單',
    [`${K}ceremony.prayer_row`]: '{0}　{1} → {2}（+{3}）',
    [`${K}ceremony.prayer_none`]: '這一年沒有祈禱紀錄',
    [`${K}ceremony.rating_score`]: '評價分 {0}',
    [`${K}ceremony.rating_before`]: '扣分前 {0} 分',
    [`${K}ceremony.no_gratitude`]: '尚未結下師恩',
    [`${K}report.title`]: '成績單',
    [`${K}report.name`]: '{0} 的成績單',
    [`${K}report.grade`]: '評級 {0}',
    [`${K}report.score`]: '評價分 {0}',
    [`${K}report.total`]: '五維合計 {0}',
    [`${K}report.seasons`]: '修業第 {0}～{1} 季',
    [`${K}report.keep`]: '收下成績單',
    [`${K}report.kept`]: '已收下',
    [`${K}report.next`]: '下一步',
    [`${K}factor.next`]: '下一步',
    [`${K}factor.finish`]: '完成',
    [`${K}factor.step_info`]: '第 {0}／{1} 步',
    [`${K}factor.inherit.ok`]: '可傳給下一代',
    [`${K}factor.inherit.color`]: '綠因子只留給本人，不傳承',
    [`${K}factor.inherit.stars`]: '未滿 {0} 星，不傳承',
    [`${K}talent.name`]: '{0} 的天賦覺醒',
    [`${K}talent.none`]: '這次修業沒有天賦覺醒',
    [`${K}talent.stat`]: '主修{0} +{1}',
    [`${K}talent.skill`]: '學識點 +{0}',
    [`${K}talent.train`]: '訓練收益 +{0}%',
    [`${K}talent.next`]: '下一步',
    [`${K}lineage.kaimeng_btn`]: '開蒙',
    [`${K}lineage.factor_btn`]: '寫回因子',
    [`${K}lineage.family_btn`]: '啟用家學奧義',
    [`${K}lineage.close`]: '稍後再說',
    [`${K}lineage.factor_line`]: '{0}　{1}　{2}　{3}',
};

/** 查語系並代入 {0}{1}…；語系查無時依序退回本檔後備字、AcademyFlowView 後備字，最後才顯示 key */
export function gradTextOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const fallback = GRAD_SCREEN_FALLBACK_ZH_TW[key];
    const withFallback: AcademyFlowTextLookup = (k) => {
        const localized = lookup(k);
        return localized === k ? (fallback ?? k) : localized;
    };
    return academyTextOf(withFallback, key, ...args);
}

/** 完整 key（ui.academy.gradscr.<name>）的簡寫 */
export function gradKey(name: string): string {
    return K + name;
}
