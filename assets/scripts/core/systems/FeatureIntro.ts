/**
 * FeatureIntro — 功能開放引導（純邏輯）：第一次遇到的入口掛「・新」，第一次打開時說一句，之後不再出現。
 * 預覽版 ?featureIntro=1 才開。「看過」只記在記憶體（重新整理就重來）；要長期記住需要存檔欄位（建議 seenFeatureIntros: string[]，未加）。
 */
export const FEATURE_INTRO_ZH: Readonly<Record<string, string>> = {
    'ui.feature_intro.mark': '{0}・新',
    'ui.feature_intro.granary': '糧倉：把庫房的食物成品換成府庫糧草。',
    'ui.feature_intro.sworn': '傭兵結義：和傭兵培養交情，夠深了可以結義。',
    'ui.feature_intro.intel': '打聽消息：花銀兩探一探諸侯下一季的動向。',
    'ui.feature_intro.figure_story': '劇情畫面：邊看店景邊和人說話，下面可以做事或離開。',
};

export type FeatureIntroId = 'granary' | 'sworn' | 'intel' | 'figure_story';

const seen = new Set<FeatureIntroId>();

export function featureIntroEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])featureIntro=1(?:&|$)/.test(search ?? '');
}

export function featureIntroPending(on: boolean, id: FeatureIntroId): boolean {
    return on && !seen.has(id);
}

/** 打開功能時呼叫：第一次回 true（要說那一句），同時記成看過 */
export function takeFeatureIntro(on: boolean, id: FeatureIntroId): boolean {
    if (!featureIntroPending(on, id)) return false;
    seen.add(id);
    return true;
}

export function resetFeatureIntroSeen(): void {
    seen.clear();
}
