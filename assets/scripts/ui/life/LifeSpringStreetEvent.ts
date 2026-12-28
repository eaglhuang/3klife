/**
 * LifeSpringStreetEvent — 第 2 年春季小事改走大街小事彈窗的資料轉換（純邏輯，不依賴 cc）
 *
 * 把 Y2SpringGifts 解析出的 offer 轉成「單一事件」的 StreetEventData＋StreetEventState，
 * 給 LifeStreetEventPanel 的 forced 參數用：同一彈窗、同一按鈕，不新做畫面。
 * 台詞鍵：life.street_event.spring.{sp01|sp02|sp03}.{line|a|b|c}.{label|reply|reply_none}（新字寫 i18n-requests）。
 * reply_none 只在沒有交情對象時用（台詞不帶 {name}）。
 * 狀態的 generalId：交情對象（沒人在場為空字串，模型允許）；day＝今天，resolved＝false。
 */
import type { SpringGiftOffer } from '../../core/systems/Y2SpringGifts';
import { STREET_EVENT_SCHEMA } from './LifeStreetEventModel';
import type { StreetEvent, StreetEventChoice, StreetEventData, StreetEventState } from './LifeStreetEventModel';

const KEY_OF: Readonly<Record<SpringGiftOffer['eventId'], string>> = {
    'Y2-SP-01': 'sp01',
    'Y2-SP-02': 'sp02',
    'Y2-SP-03': 'sp03',
};

export interface SpringStreetEventPack {
    readonly data: StreetEventData;
    readonly state: StreetEventState;
}

/** 把春季小事 offer 包成大街小事彈窗要的資料與狀態（dayKey＝今天的 YYYY-MM-DD） */
export function springStreetEventPack(offer: SpringGiftOffer, dayKey: string): SpringStreetEventPack {
    const base = `life.street_event.spring.${KEY_OF[offer.eventId]}`;
    const choices: StreetEventChoice[] = offer.options.map((o) => {
        const id = o.id.toLowerCase();
        // 沒有交情對象（沒人在場）時用 reply_none：台詞講清楚改給銀兩 20 的原因
        const reply = offer.targetId ? 'reply' : 'reply_none';
        return { id, labelKey: `${base}.${id}.label`, replyKey: `${base}.${id}.${reply}`, effect: o.effect };
    });
    const event: StreetEvent = {
        id: offer.eventId,
        pool: [offer.targetId ?? ''],
        // SP-03 分兩版開場：沒有合格孩子用 line_nokid（隔壁小孩）
        lineKey: offer.eventId === 'Y2-SP-03' && !offer.childId ? `${base}.line_nokid` : `${base}.line`,
        choices,
        detail: true,
    };
    const data: StreetEventData = {
        schema: STREET_EVENT_SCHEMA,
        limits: { maxSilver: 300, maxFriendship: 8, maxSkillExp: 0 },
        events: [event],
    };
    const state: StreetEventState = { day: dayKey, eventId: offer.eventId, generalId: offer.targetId ?? '', resolved: false };
    return { data, state };
}
