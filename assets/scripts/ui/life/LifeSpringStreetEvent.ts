/**
 * LifeSpringStreetEvent — 第 2 年春季小事改走大街小事彈窗的資料轉換（純邏輯，不依賴 cc）
 *
 * 把 Y2SpringGifts 解析出的 offer 轉成「單一事件」的 StreetEventData＋StreetEventState，
 * 給 LifeStreetEventPanel 的 forced 參數用：同一彈窗、同一按鈕，不新做畫面。
 * 台詞鍵：life.street_event.spring.{sp01|sp02|sp03}.{line|a|b|c}.{label|reply|reply_none}（新字寫 i18n-requests）。
 * reply_none 只在沒有交情對象時用（台詞不帶 {name}）。
 * 狀態的 generalId：交情對象（沒人在場為空字串，模型允許）；day＝今天，resolved＝false。
 */
import type { SpringGiftOffer, SpringFriendshipSeasonLedger } from '../../core/systems/Y2SpringGifts';
import { STREET_EVENT_SCHEMA } from './LifeStreetEventModel';
import type { StreetEvent, StreetEventChoice, StreetEventData, StreetEventState, StreetEventOutcome } from './LifeStreetEventModel';
import { applyStreetEventOutcome } from './LifeStreetEventApply';
import type { StreetEventApplyDeps, StreetEventApplyResult } from './LifeStreetEventApply';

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
        // 1229：SP-03 A 交情對象未成年改走 reply_young（不爬樹）；其餘未成年仍用一般版（未成年硬規則只管喝酒、戀愛）
        const reply = !offer.targetId ? 'reply_none'
            : offer.targetMinor && offer.eventId === 'Y2-SP-03' && id === 'a' ? 'reply_young'
            : 'reply';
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

/**
 * 春季小事結算（街頭小事同一條路）：交情先夾住同一武將同一季上限 20，再走 applyStreetEventOutcome；
 * 生效後才記帳。沒有交情對象（沒人在場）時交情已改銀兩，不計入上限。
 */
export async function applySpringStreetOutcome(
    offer: SpringGiftOffer,
    o: StreetEventOutcome,
    deps: StreetEventApplyDeps,
    ledger: SpringFriendshipSeasonLedger,
): Promise<StreetEventApplyResult> {
    const raw = o.effect.friendship ?? 0;
    const allowed = offer.targetId && raw > 0 ? ledger.allowedGain(offer.targetId, raw) : raw;
    const capped: StreetEventOutcome = raw > 0 && allowed !== raw ? { ...o, effect: { ...o.effect, friendship: allowed } } : o;
    const result = await applyStreetEventOutcome(capped, deps);
    if (result.applied && offer.targetId && allowed > 0) ledger.record(offer.targetId, allowed);
    return result;
}
