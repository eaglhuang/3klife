// @spec-source → 市井大街店主開口（PROG-2-12457 第二批）
/**
 * ShopkeeperLines — 進店時店主先說一句的職業對照
 *
 * 店家 venueId → 路人台詞職業（data/dialogue/npc-pool）。書肆沒有對應職業，先用 student；
 * 雜貨鋪不在名單內，進店不說話。台詞本身走 PasserbyLineService（同一人最近 3 句不重複）。
 */
import type { PasserbySpeaker } from './PasserbyLineService';

const SHOP_OCCUPATION: Readonly<Record<string, string>> = {
    mkt_smithy: 'blacksmith',
    mkt_teahouse: 'teahouse_keeper',
    mkt_pharmacy: 'herb_shop',
    mkt_tavern: 'tavern_owner',
    mkt_bookshop: 'student',
};

/** 這家店的店主職業；沒有店主（或不在名單）回 null */
export function shopkeeperOccupation(venueId: string): string | null {
    return SHOP_OCCUPATION[venueId] ?? null;
}

/** 店主的說話者：同一家店固定同一人（id 由店家決定），性格固定取 0 */
export function shopkeeperSpeaker(venueId: string): PasserbySpeaker | null {
    const occupation = shopkeeperOccupation(venueId);
    return occupation ? { id: `shop:${venueId}`, occupation, seed: 0 } : null;
}

/** 12/17 店主台詞（按武將分檔）：data/shopkeeper-1217/<generalId>.json，內容是 { lines: { <店鍵>: [句…] } } */
export const SHOPKEEPER_LINES_DIR = 'data/shopkeeper-1217';

const VENUE_LINE_KEY: Readonly<Record<string, string>> = {
    mkt_smithy: 'smithy',
    mkt_teahouse: 'teahouse',
    mkt_pharmacy: 'pharmacy',
    mkt_tavern: 'tavern',
};

/** 店家在 12/17 店主檔裡的鍵；沒有對應（雜貨鋪、書肆）回 null */
export function shopkeeperLineKey(venueId: string): string | null {
    return VENUE_LINE_KEY[venueId] ?? null;
}

export function shopkeeperLinePath(generalId: string): string {
    return `${SHOPKEEPER_LINES_DIR}/${generalId}`;
}

export interface ShopkeeperLineSourceDeps {
    loader: { load(path: string): Promise<unknown | null>; release(path: string): void };
    random?: () => number;
    /** 不能對這位武將講的句子（年齡閘）；整組都被擋回 null */
    blocked?: (text: string, generalId: string) => boolean;
}

/**
 * 進店時店主對在店裡的武將說的一句：讀 shopkeeper-1217/<武將>.json 的那一店句子，隨機一句，
 * 同一武將不連說相同的句。讀檔後立即釋放（句子已複製成字串），不留參照。
 * 讀不到、沒有這家店的句，回 null，呼叫端退回現有句。
 */
export class ShopkeeperGeneralLines {
    private readonly _last = new Map<string, string>();
    private readonly _random: () => number;

    constructor(private readonly _deps: ShopkeeperLineSourceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    public async line(generalId: string, venueId: string): Promise<string | null> {
        const key = shopkeeperLineKey(venueId);
        if (!key || !generalId) return null;
        const path = shopkeeperLinePath(generalId);
        let raw: unknown = null;
        try { raw = await this._deps.loader.load(path); } catch { raw = null; }
        if (raw === null || raw === undefined) return null;
        const pool = ((raw as { lines?: Record<string, unknown> }).lines?.[key] ?? []) as unknown[];
        this._deps.loader.release(path);
        if (!Array.isArray(pool)) return null;
        const all = pool.filter((l): l is string => typeof l === 'string' && l.trim().length > 0
            && !this._deps.blocked?.(l, generalId));
        if (all.length === 0) return null;
        const last = this._last.get(generalId);
        let fresh = all.filter((l) => l !== last);
        if (fresh.length === 0) fresh = all;
        const text = fresh[Math.min(fresh.length - 1, Math.floor(this._random() * fresh.length))];
        this._last.set(generalId, text);
        return text;
    }
}
