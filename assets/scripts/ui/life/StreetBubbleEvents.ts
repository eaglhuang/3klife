/**
 * StreetBubbleEvents — 街上「頭上泡泡」事件匯流（抓起／丟下／進店反應）。
 *
 * 解耦：發送端（LifeProtoScene）與接收端（StreetQHeadProto）互不持有引用，只靠 services().event 傳 payload。
 * 純邏輯部分（buildLineBubblePayload）不依賴 cc，可直接在 tests 跑。
 */
import { services } from '../../core/managers/ServiceLoader';

/** 事件名：接收端在 init 時註冊、onDestroy 解除 */
export const STREET_LINE_BUBBLE_EVENT = 'STREET_LINE_BUBBLE';

/** 音效 key：對應 resources/data/ui-audio.json 的 sfx 表（表內 clip 留空或未知 key 皆靜默） */
export const STREET_REACTION_SFX = 'life.street.reaction';

export interface StreetLineBubblePayload {
    /** 與 StreetCastEntry.id 相同（生活層 id，例如 zhang_fei） */
    actorId: string;
    text?: string;
    /** 保留：目前泡泡不畫圖示 */
    icon?: string;
    /** ui-audio 的 sfx key；有給才播音效 */
    sfx?: string;
}

/** 組 payload：actorId 或文字缺一就回傳 null（不發事件） */
export function buildLineBubblePayload(actorId: string, text?: string, opts: { icon?: string; sfx?: string } = {}): StreetLineBubblePayload | null {
    const id = (actorId ?? '').trim();
    const body = (text ?? '').trim();
    if (!id || !body) return null;
    const payload: StreetLineBubblePayload = { actorId: id, text: body };
    if (opts.icon) payload.icon = opts.icon;
    if (opts.sfx) payload.sfx = opts.sfx;
    return payload;
}

/** 現在有沒有人聽頭上泡泡事件（街上 StreetQHeadProto 開著才有） */
export function hasLineBubbleListener(): boolean {
    return services().event.hasListeners(STREET_LINE_BUBBLE_EVENT);
}

/** 純判斷：沒有接收者（街上沒開）且這句有字，發送端要自己在武將頭上畫備援泡泡 */
export function shouldDrawFallbackBubble(hasReceiver: boolean, payload: StreetLineBubblePayload | null): boolean {
    return !hasReceiver && payload !== null;
}

/** 發一句頭上泡泡；有 sfx 就順便播音效（playUiSfx 對未知 key 靜默，不需 hasClip） */
export function emitLineBubble(payload: StreetLineBubblePayload | null): void {
    if (!payload) return;
    const s = services();
    s.event.emit(STREET_LINE_BUBBLE_EVENT, payload);
    if (payload.sfx) s.audio.playUiSfx(payload.sfx);
}
