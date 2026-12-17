// @spec-source → 紅顏來信新版型（PROG-2-12467）
/** BeautyLetterModel — 來信頁要的資料（純 TS）。何時來信、婉拒後下一封都由 OpeningOffer 與 OpeningOfferPopupController 決定。 */
import type { OpeningOffer } from '../../core/systems/OpeningOffer';

/** 開關預設關；由宿主決定要不要用新畫面 */
export const BEAUTY_LETTER_SWITCH = { enabled: false };

export interface BeautySender { id: string; name: string }
export interface BeautyLetterView { sender: BeautySender; quote: string; price: string }

/** 寫信的人：照紅顏池順序，第一位還沒加入的；都加入了就用第一位 */
export function beautyLetterSender(candidateIds: readonly string[], ownedIds: ReadonlySet<string>, nameOf: (id: string) => string | undefined): BeautySender | null {
    const id = candidateIds.find((c) => !ownedIds.has(c)) ?? candidateIds[0];
    const name = id && nameOf(id);
    return name ? { id, name } : null;
}

export const beautyLetterView = (offer: OpeningOffer, sender: BeautySender): BeautyLetterView => ({ sender, quote: offer.quote, price: String(offer.price) });
