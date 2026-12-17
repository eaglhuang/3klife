// @spec-source → 俘虜處置新版型（PROG-2-12465）
/**
 * CaptiveModel — 把 PrisonerDisposalController 的狀態整理成新畫面要的資料（純 TS）。
 * 能不能選、成功率、花費、處置後果全部由控制器決定，這裡不算數字。
 * 設計圖的「換贖金」目前只有關進監獄後才有這條規則，所以戰後這頁放現有的第四項「花錢招募」。
 */
import type { PowDecision } from '../../core/systems/PrisonerOfWar';
import type { PrisonerDisposalController } from '../core/PrisonerDisposalController';
import type { CaptiveT } from './CaptiveText';

/** 開關預設關；由大廳宿主決定要不要用新畫面 */
export const CAPTIVE_PAGE_SWITCH = { enabled: false };

/** 排列照設計圖：招降、放走、關起來、第四項 */
export const CAPTIVE_OPTIONS: readonly PowDecision[] = ['persuade', 'release', 'imprison', 'recruit'];
const LINES = ['ui.captive.line.0', 'ui.captive.line.1', 'ui.captive.line.2', 'ui.captive.line.3'] as const;

export interface CaptiveOptionView { id: PowDecision; title: string; sub: string; enabled: boolean; on: boolean }
export interface CaptiveButtonView { label: string; enabled: boolean }
export interface CaptiveView {
    id: string;
    name: string;
    meta: string;
    /** 招降機會；結果頁是空字串 */
    chance: string;
    title: string;
    pager: string;
    prison: string;
    stock: readonly string[];
    /** 說話的人；旁白為空字串 */
    speaker: string;
    say: string;
    /** 結果頁沒有選項 */
    options: readonly CaptiveOptionView[];
    gift: CaptiveButtonView | null;
    secondary: CaptiveButtonView | null;
    go: CaptiveButtonView;
}

export const captiveChanceKey = (rate: number): 'high' | 'mid' | 'low' => (rate >= 60 ? 'high' : rate >= 30 ? 'mid' : 'low');

/** 同一位俘虜每次打開都說同一句 */
export function captiveLineKey(id: string): typeof LINES[number] {
    let sum = 0;
    for (const ch of id) sum += ch.charCodeAt(0);
    return LINES[sum % LINES.length];
}

/** 沒有俘虜、也沒有結果要看時回 null */
export function captiveView(ctrl: PrisonerDisposalController, t: CaptiveT): CaptiveView | null {
    const v = ctrl.getView();
    if (!v.targetUid) return null;
    const { texts, actives, enabled } = v;
    const base = {
        id: v.targetUid, name: texts.dispName, meta: texts.dispMeta, title: t('ui.captive.title'),
        stock: [texts.dispGold, texts.dispTroops],
        secondary: actives.btnDispSecondary ? { label: texts.btnDispSecondaryLabel, enabled: enabled.btnDispSecondary } : null,
    };
    if (v.phase === 'result') {
        return {
            ...base, chance: '', pager: '', prison: texts.dispPrison, speaker: texts.dispResultTitle, say: texts.dispResultText,
            options: [], gift: null, go: { label: texts.btnDispPrimaryLabel, enabled: true },
        };
    }
    const record = ctrl.pending().find((p) => p.record.targetUid === v.targetUid)!.record;
    const chance = record.decision === 'persuade' ? 'none' : captiveChanceKey(record.options.persuadeRate);
    return {
        ...base,
        chance: t('ui.captive.chance', t(`ui.captive.chance.${chance}`)),
        pager: texts.dispPager, prison: texts.dispPrison,
        speaker: ctrl.speech ? '' : texts.dispName,
        say: ctrl.speech || `「${t(captiveLineKey(v.targetUid))}」`,
        options: CAPTIVE_OPTIONS.map((id) => {
            const cap = id.charAt(0).toUpperCase() + id.slice(1);
            return { id, title: id === 'recruit' ? texts.optRecruitTitle : t(`ui.captive.opt.${id}`), sub: texts[`opt${cap}Sub`], enabled: enabled[`btnOpt${cap}`], on: v.selected === id };
        }),
        gift: actives.btnDispGift ? { label: texts.btnDispGiftLabel, enabled: enabled.btnDispGift } : null,
        go: { label: v.selected ? t('ui.captive.go') : texts.btnDispPrimaryLabel, enabled: enabled.btnDispPrimary },
    };
}
