/**
 * FirstYearOnboardingCard — 第一年新流程的開場引導卡：指向「出去逛逛」（春夏沒有仗可打）。
 * 只覆蓋文字，卡片與按鈕仍走 OnboardingFlowController。
 */
import type { FlowViewState } from './NurtureFlowViewApplier';

/** 大廳上「出去逛逛」鈕的節點名（LifeStreetEntry 建立，掛在 Canvas 下） */
export const STREET_ENTRY_NODE = 'StreetEntryButton';

export function firstYearOnboardingView(view: FlowViewState, t: (key: string, fallback: string) => string): FlowViewState {
    if (!view.actives?.tutorialCard) return view;
    return {
        ...view,
        texts: {
            ...view.texts,
            tutorialText: t('ui.onboarding.first_year.text', '春夏先在街坊住下來。'),
            tutorialAction: t('ui.onboarding.first_year.action_street', '點「出去逛逛」進大街：先找門活路、認識六位少年；換季後打工練手藝。秋天黃巾才會來。'),
            tutorialPointer: `▲ ${t('ui.onboarding.first_year.label', '出去逛逛')}`,
        },
    };
}
