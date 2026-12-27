import { hideUnmetAmi } from './AmiPresence';
import { services } from '../managers/ServiceLoader';

/** 新手引導官代號的 i18n 鍵；改名只改四語系 json 的這一個鍵 */
export const GUIDE_NAME_KEY = 'ui.guide.name';
const GUIDE_NAME_FALLBACK = '阿米';

/**
 * 展開文字中的 {@ui.guide.name}（以及其他 {@key} 引用）。
 * 語系尚未載入或在單元測試環境時，代號退回預設值，避免畫面出現鍵名。
 */
export function guideText(text: string): string {
    if (!text.includes('{@')) return text;
    let resolved = text;
    try {
        resolved = services().i18n.resolveRefs(text);
    } catch {
        resolved = text;
    }
    return hideUnmetAmi(resolved.split(`{@${GUIDE_NAME_KEY}}`).join(GUIDE_NAME_FALLBACK).replace(new RegExp(GUIDE_NAME_KEY.replace('.', '\.'), 'g'), GUIDE_NAME_FALLBACK));
}
