/**
 * AcademySessionHelp — 學府修業頁右上「？」說明面板的內容（純邏輯，不依賴 cc）。
 *
 * 資料模型沿用 AcademyHelpButton（ACADEMY_HELP_ENTRIES 的 session 一筆，鍵名走 i18n-requests/PROG-2-12624.json）。
 * 內文的數字全部由程式與設定檔現行值帶入：彩圈門檻取引擎 resonance.bondMin，友情訓練倍率取 resonance.bonusPct，
 * 單圈／雙圈門檻取 academy-bond-rings.json。單圈／雙圈訓練加成預設關閉，開關沒開就寫「目前未開放」，不寫成已生效。
 * 語系缺譯時用這裡的中文後備字（同 academyTextOf 的做法）。
 */
import { academyHelpModel, type AcademyHelpPanelModel } from '../core/AcademyHelpButton';
import { academyTextOf, type AcademyFlowTextLookup } from '../core/AcademyFlowView';
import { ACADEMY_BOND_RING_CONFIG } from '../../core/systems/nurture/AcademyBondRing';
import { ACADEMY_BOND_RING_TRAINING } from '../../core/systems/nurture/AcademyBondRingTraining';
import { SAME_SCHOOL_BONUS_PCT, SAME_SCHOOL_BOND_MIN } from '../../core/systems/nurture/AcademySameSchoolTraining';

/** 中文後備字（語系沒有鍵時使用；與 PROG-2-12624.json 的 zhTW 一致） */
export const SESSION_HELP_FALLBACK_ZH: Readonly<Record<string, string>> = {
    'ui.academy.help.session.title': '修業說明',
    'ui.academy.help.session.body': '訓練會讓對應的五維增加，數字條會跟著往上加。心情高低會改變增量的百分比，心情低落時先休息。友情訓練：同門教官羈絆達彩圈（{0}）且站得意課時，該課效果乘以 {1} 倍。羈絆圈：單圈（{2}，銀灰細環）、雙圈（{3}，金色雙環）、彩圈（{0}，五色環）。單圈、雙圈的訓練加成：{4}。',
    'ui.academy.help.session.ring_on': '已開放，依設定計算',
    'ui.academy.help.session.ring_off': '目前未開放，暫無加成',
    'ui.academy.session.train_failed': '訓練失敗，這次沒有成長',
    'ui.academy.session.capped': '已達上限，這次沒有增加',
    'ui.academy.session.help_close': '知道了',
};

/** 等併入主表的新鍵（i18n-requests/academy-focus-tip-1227.json） */
export const SESSION_HELP_PENDING_ZH: Readonly<Record<string, string>> = {
    'ui.academy.help.session.focus_tip': '勁敵比試看五維總分：專精幾科通常比平均練有利。',
};

/** 語系查無時改用中文後備字；查到的譯文原樣回傳 */
export function sessionTextLookup(lookup: AcademyFlowTextLookup): AcademyFlowTextLookup {
    return (key: string) => {
        const localized = lookup(key);
        if (localized && localized !== key) return localized;
        return SESSION_HELP_FALLBACK_ZH[key] ?? SESSION_HELP_PENDING_ZH[key] ?? key;
    };
}

export interface SessionHelpNumbers {
    /** 彩圈門檻（同門友情訓練門檻，與引擎 resonance.bondMin 同一值） */
    rainbowBond: number;
    /** 友情訓練倍率（百分比整數，165 = 1.65 倍） */
    bonusPct: number;
    singleBond: number;
    doubleBond: number;
    /** 單圈／雙圈訓練加成是否開啟（預設關） */
    ringBonusOn: boolean;
}

/** 目前執行期的說明數字（直接讀設定，不寫死） */
export function sessionHelpNumbers(): SessionHelpNumbers {
    return {
        rainbowBond: SAME_SCHOOL_BOND_MIN,
        bonusPct: SAME_SCHOOL_BONUS_PCT,
        singleBond: ACADEMY_BOND_RING_CONFIG.thresholds.single,
        doubleBond: ACADEMY_BOND_RING_CONFIG.thresholds.double,
        ringBonusOn: ACADEMY_BOND_RING_TRAINING.enabled,
    };
}

/** 修業頁說明面板的標題與內文；open 表示面板是否展開 */
export function sessionHelpModel(lookup: AcademyFlowTextLookup, open: boolean, n: SessionHelpNumbers = sessionHelpNumbers()): AcademyHelpPanelModel {
    const text = sessionTextLookup(lookup);
    const ring = academyTextOf(text, n.ringBonusOn ? 'ui.academy.help.session.ring_on' : 'ui.academy.help.session.ring_off');
    const multiplier = (n.bonusPct / 100).toFixed(2);
    const model = academyHelpModel('session', text, open, n.rainbowBond, multiplier, n.singleBond, n.doubleBond, ring);
    // 這句放最前面：面板字太多時尾端會被裁掉
    return { ...model, body: `${academyTextOf(text, 'ui.academy.help.session.focus_tip')}\n${model.body}` };
}
