// @spec-source → 學府 G09 結業因子抽取演出（畫面稿 74-graduation-factor-draw）；12/09 裁決 1（3 星以上因子才傳承）；學府缺口稽核 A7；PROG-2-11605
/**
 * AcademyFactorDrawScreen — 結業因子抽取畫面元件：三步演出（翻牌、飛入傳承檔、已寫入）與傳承資格標示。
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-factordraw-main.json。
 * 牌面與三步資料全部來自 buildFactorDrawView（AcademyFactorDrawView）；是否可傳承讀
 * academy-factor-inheritance.json（minStars、inheritableColors），與 inheritAcademyFactors 同一份設定，本檔不另寫規則。
 */
import { buildFactorDrawView, type FactorDrawInput } from '../../core/systems/nurture/AcademyFactorDrawView';
import {
    DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
    type AcademyFactorInheritanceConfig,
} from '../../core/systems/nurture/AcademyFactorInheritance';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import { gradKey, gradTextOf } from './AcademyGradScreenText';

/** 版面上的牌格數（結業因子最多 2 張固定加機率 1 張，留 3 格） */
export const FACTOR_DRAW_SCREEN_SLOTS = 3;
const LAST_STEP = 3;

export type FactorInheritability = 'ok' | 'color' | 'stars';

/** 傳承資格：顏色不在可傳清單（綠因子）→ color；星數不到 minStars → stars；其餘 ok */
export function factorInheritability(
    color: string,
    stars: number,
    config: Readonly<AcademyFactorInheritanceConfig> = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
): FactorInheritability {
    if ((config.inheritableColors as readonly string[]).indexOf(color) < 0) return 'color';
    return stars >= config.minStars ? 'ok' : 'stars';
}

/** 傳承資格的文案（可傳／綠因子／星數不足） */
export function factorInheritText(
    color: string,
    stars: number,
    lookup: AcademyFlowTextLookup,
    config: Readonly<AcademyFactorInheritanceConfig> = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG,
): string {
    switch (factorInheritability(color, stars, config)) {
        case 'ok': return gradTextOf(lookup, gradKey('factor.inherit.ok'));
        case 'color': return gradTextOf(lookup, gradKey('factor.inherit.color'));
        default: return gradTextOf(lookup, gradKey('factor.inherit.stars'), config.minStars);
    }
}

export type FactorDrawStep = 1 | 2 | 3;

export interface FactorDrawScreenInput {
    readonly draw: FactorDrawInput;
    /** 目前第幾步：1 翻牌、2 飛入傳承檔、3 已寫入 */
    readonly step: FactorDrawStep;
}

export interface FactorDrawScreenHandlers {
    readonly onStep: (step: FactorDrawStep) => void;
    readonly onDone: () => void;
}

export function academyFactorDrawScreenView(input: Readonly<FactorDrawScreenInput>, lookup: AcademyFlowTextLookup): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => gradTextOf(lookup, key, ...args);
    const view = buildFactorDrawView(input.draw, t);
    const step = Math.min(LAST_STEP, Math.max(1, input.step)) as FactorDrawStep;
    const texts: Record<string, string> = {
        factorTitle: view.empty ? '' : (view.steps[step - 1]?.title ?? ''),
        factorNote: view.noteText,
        factorGrade: view.gradeText,
        factorEmpty: view.emptyText ?? '',
        factorTalent: view.talentLine ?? '',
        factorStepInfo: view.empty ? '' : t(gradKey('factor.step_info'), step, LAST_STEP),
        factorNextLabel: t(gradKey(step >= LAST_STEP ? 'factor.finish' : 'factor.next')),
    };
    const actives: Record<string, boolean> = {
        factorEmpty: view.empty,
        factorTalent: view.talentLine !== null,
    };
    for (let i = 0; i < FACTOR_DRAW_SCREEN_SLOTS; i++) {
        const card = view.cards[i];
        texts[`factorCardColor${i}`] = card?.colorText ?? '';
        texts[`factorCardTarget${i}`] = card?.targetText ?? '';
        texts[`factorCardStars${i}`] = card?.starText ?? '';
        texts[`factorCardWriteback${i}`] = card?.writebackText ?? '';
        texts[`factorCardInherit${i}`] = card ? factorInheritText(card.color, card.stars, lookup) : '';
        actives[`factorCard${i}`] = card !== undefined;
        actives[`factorCardFlash${i}`] = card?.flash === true;
        actives[`factorCardFly${i}`] = card !== undefined && step === 2;
        actives[`factorCardDone${i}`] = card !== undefined && step === 3;
    }
    return { texts, actives, enabled: { factorNext: true } };
}

/** 處理一次點選：1、2 步推進，第 3 步再點結束。 */
export function dispatchFactorDrawTap(nodeId: string, input: Readonly<FactorDrawScreenInput>, handlers: FactorDrawScreenHandlers): boolean {
    if (nodeId !== 'factorNext') return false;
    if (input.step < LAST_STEP) handlers.onStep((input.step + 1) as FactorDrawStep);
    else handlers.onDone();
    return true;
}
