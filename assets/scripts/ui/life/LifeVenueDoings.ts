/**
 * LifeVenueDoings — 店內每個人「各做不同事」（純邏輯，不 import cc）
 *
 *  - 行程動作（打鐵、聊天、喝酒、端茶，見 LifeShopScene）優先；閒著的人依店的偏好各分一件不同的事。
 *  - 事情沿用 LifeDailyActs 的種類（吃東西、買東西、下棋、練武）加上喝酒、聊天。
 *  - 同樣輸入得到同樣結果；下棋要兩個人，湊不到就改做別的。
 */
import { isAdultId } from '../../core/systems/AdultGate';
import { DAILY_ACT_ICONS } from './LifeDailyActs';
import { shopActIcon, type ShopAct } from './LifeShopScene';

export type VenueDoing = 'drink' | 'chat' | 'eat' | 'chess' | 'drill' | 'buy' | 'smith' | 'serve';

const DEFAULT_POOL: readonly VenueDoing[] = ['chat', 'eat', 'chess', 'drink', 'drill', 'buy'];

const POOL_BY_VENUE: Readonly<Record<string, readonly VenueDoing[]>> = {
    mkt_teahouse: ['chat', 'chess', 'eat', 'drink'],
    mkt_tavern: ['drink', 'eat', 'chat', 'chess'],
    mkt_inn: ['eat', 'drink', 'chat', 'chess'],
    mkt_smithy: ['drill', 'chat', 'eat', 'drink'],
};

function poolOf(venueId: string): readonly VenueDoing[] {
    const own = POOL_BY_VENUE[venueId];
    if (own) return own;
    if (venueId.indexOf('mil_') === 0) return ['drill', 'chess', 'chat', 'eat', 'drink'];
    if (venueId.indexOf('mkt_') === 0) return ['buy', 'chat', 'eat', 'chess', 'drink'];
    return DEFAULT_POOL;
}

/** ids 依站位傳入；scheduled 是行程已排好的動作（idle＝沒事） */
export function assignVenueDoings(venueId: string, ids: readonly string[], scheduled: Readonly<Record<string, ShopAct>>,
    /** 未滿 18（或年齡不明）的不分到喝酒，行程排到喝酒也改做別的 */
    isAdult: (id: string) => boolean = isAdultId): Record<string, VenueDoing> {
    const out: Record<string, VenueDoing> = {};
    const used: VenueDoing[] = [];
    const free: string[] = [];
    ids.slice().sort().forEach((id) => {
        const act = scheduled[id];
        if (act && act !== 'idle' && (act !== 'drink' || isAdult(id))) { out[id] = act; used.push(act); } else free.push(id);
    });
    const pool = poolOf(venueId);
    let turn = 0;
    for (let i = 0; i < free.length; i++) {
        if (out[free[i]]) continue;
        const adult = isAdult(free[i]);
        let doing = pool.filter((d) => used.indexOf(d) < 0 && (d !== 'chess' || i + 1 < free.length) && (d !== 'drink' || adult))[0];
        while (!doing) {
            const next = pool[turn++ % pool.length];
            if (next !== 'chess' && (next !== 'drink' || adult)) doing = next;
        }
        out[free[i]] = doing;
        used.push(doing);
        if (doing === 'chess') out[free[++i]] = 'chess';
    }
    return out;
}

/** 動作道具：table＝身前擺一張桌子放東西；hand＝拿在手上（icon 為現有圖，碗筷沒有圖＝null，畫面用簡筆畫） */
export interface VenueDoingProp { readonly on: 'table' | 'hand'; readonly icon: string | null }

/** 聊天沒有道具（只有頭上圖示）回 null */
export function venueDoingProp(venueId: string, doing: VenueDoing): VenueDoingProp | null {
    if (doing === 'chat') return null;
    if (doing === 'eat') return { on: 'table', icon: null };
    if (doing === 'chess' || doing === 'drink') return { on: 'table', icon: venueDoingIcon(venueId, doing) };
    return { on: 'hand', icon: venueDoingIcon(venueId, doing) };
}

/** 頭上的動作圖示（resources 路徑，不含 /texture） */
export function venueDoingIcon(venueId: string, doing: VenueDoing): string | null {
    if (doing === 'smith' || doing === 'serve') return shopActIcon(venueId, doing);
    if (doing === 'drink') return 'life/skill-art/cooking_brew';
    if (doing === 'chat') return 'life/skill-art/storytelling';
    return DAILY_ACT_ICONS[doing];
}
