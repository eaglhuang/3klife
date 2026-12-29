/**
 * LifeHorseCaptureZh — 馬市收服失敗提示的中文後備字（翻譯鍵缺譯時用）。
 * 鍵由 ui/life/LifeHorseEventModel.ts 的 captureHorseHintKey 給出。不 import cc。
 * 同步申請的翻譯鍵見 i18n-requests/r60-horse-capture-feedback.json。
 */
export const LIFE_HORSE_CAPTURE_ZH: Readonly<Record<string, string>> = {
    'life.horse.capture_owned': '這匹名駒已在馬廄裡，不必再收。',
    'life.horse.capture_missing': '這次沒能把牠收進馬廄。',
};
