/**
 * LifeShopScene — 店內武將「在做什麼」與兩人對話的排法（純邏輯，不 import cc，可在 tests 直接跑）
 *
 *  - 行為來源：時段行程（武將這時段的 activity，見 LifeStreetModel.activityOf）＋本時段有沒有打工（working）。
 *  - 鐵匠鋪：activity＝train 的人打鐵（上下敲）；打工中也打鐵。
 *  - 茶館：activity＝tea 的人兩兩配對聊天（面對面、輪流冒泡）；打工中的人端茶。
 *  - 酒樓：activity＝drink 的人兩兩配對喝酒（舉杯搖晃）；打工中的人端酒。
 *  - 其他店或沒有對應行程：idle（只畫人，不畫動作）。
 *  - 對話台詞只用現有句庫（life-duo-lines.json，指定店、兩人都對得上、沒停用）；沒有就只畫動作與圖示，不另外編台詞。
 *  - 配對依 id 排序、兩兩一對；落單的人仍有動作，沒有夥伴。
 */
import type { DuoLine } from './LifeDuoLines';

export type ShopAct = 'smith' | 'serve' | 'chat' | 'drink' | 'idle';

export interface ShopScenePerson {
    /** 場景內角色 id（與 VenueFigureEntry.id 同一把） */
    readonly id: string;
    /** 真實武將 id（句庫 aId／bId 用這個） */
    readonly realId: string;
    /** 時段行程的 activity（tea／train／drink／read／idle／sleep 等）；沒有就 null */
    readonly activity: string | null;
    /** 本時段已打工（在這家店） */
    readonly working: boolean;
}

/** 一組對話：speakers 先講 A 再講 B，輪流冒泡；text 已是中文後備（呼叫端可再翻譯 key） */
export interface ShopSceneTalk {
    readonly aId: string;
    readonly bId: string;
    readonly keyA: string;
    readonly keyB: string;
    readonly textA: string;
    readonly textB: string;
}

export interface ShopScenePlan {
    readonly acts: Readonly<Record<string, ShopAct>>;
    /** 面對面的夥伴（id → 另一人 id）；沒有夥伴就沒有 key */
    readonly partner: Readonly<Record<string, string>>;
    /** 兩人對話（每店最多一組，先到先用） */
    readonly talks: readonly ShopSceneTalk[];
}

/** 店 → 本店的主要動作（行程 activity → ShopAct） */
const ACT_BY_VENUE: Readonly<Record<string, { activity: string; act: ShopAct }>> = {
    mkt_smithy: { activity: 'train', act: 'smith' },
    mkt_teahouse: { activity: 'tea', act: 'chat' },
    mkt_tavern: { activity: 'drink', act: 'drink' },
};

/** 打工中在這些店會做的事（鐵匠鋪打工＝打鐵；茶館、酒樓打工＝端茶、端酒） */
const WORK_ACT_BY_VENUE: Readonly<Record<string, ShopAct>> = {
    mkt_smithy: 'smith',
    mkt_teahouse: 'serve',
    mkt_tavern: 'serve',
};

/** 單一武將在這家店的動作 */
export function shopActOf(venueId: string, p: Pick<ShopScenePerson, 'activity' | 'working'>): ShopAct {
    if (p.working) return WORK_ACT_BY_VENUE[venueId] ?? 'idle';
    const rule = ACT_BY_VENUE[venueId];
    if (!rule || p.activity !== rule.activity) return 'idle';
    return rule.act;
}

/** 動作圖示（resources 路徑，不含 /texture）；idle 沒有圖示 */
export function shopActIcon(venueId: string, act: ShopAct): string | null {
    if (act === 'idle') return null;
    if (act === 'smith') return 'life/skill-art/smithing';
    if (venueId === 'mkt_tavern') return 'life/skill-art/cooking_brew';
    return 'life/skill-art/music_tea';
}

/** 行程 activity 的店內文字（給店門頁名單用；中文後備在呼叫端） */
export const SHOP_ACTIVITY_KEYS: Readonly<Record<string, string>> = {
    train: 'life.activity.train',
    tea: 'life.activity.tea',
    drink: 'life.activity.drink',
};

/**
 * 排店內一店的動作、夥伴與對話。
 * people：這家店裡有全身圖的人；duoLines：life-duo-lines.json 的 lines；zhOf：句庫 key → 中文後備。
 */
export function planShopScene(
    venueId: string,
    people: readonly ShopScenePerson[],
    duoLines: readonly DuoLine[],
    zhOf: (key: string) => string,
): ShopScenePlan {
    const acts: Record<string, ShopAct> = {};
    for (const p of people) acts[p.id] = shopActOf(venueId, p);
    // 聊天與喝酒兩種：依 id 排序、兩兩配對
    const mates = people
        .filter((p) => acts[p.id] === 'chat' || acts[p.id] === 'drink')
        .slice()
        .sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    const partner: Record<string, string> = {};
    const pairs: [ShopScenePerson, ShopScenePerson][] = [];
    for (let i = 0; i + 1 < mates.length; i += 2) {
        const a = mates[i];
        const b = mates[i + 1];
        partner[a.id] = b.id;
        partner[b.id] = a.id;
        pairs.push([a, b]);
    }
    const talks: ShopSceneTalk[] = [];
    for (const [a, b] of pairs) {
        const line = findDuoLine(duoLines, venueId, a.realId, b.realId);
        if (!line) continue;
        // 句庫的 aId 先講（不論人在配對中的順序）
        const aIsFirst = line.aId === a.realId;
        const first = aIsFirst ? a : b;
        const second = aIsFirst ? b : a;
        talks.push({
            aId: first.id,
            bId: second.id,
            keyA: line.lines.a,
            keyB: line.lines.b,
            textA: zhOf(line.lines.a),
            textB: zhOf(line.lines.b),
        });
        break; // 同一店只放一組，泡泡一次只會有一個
    }
    return { acts, partner, talks };
}

/** 找兩人之間、這家店、沒停用的第一則句庫（順序同 JSON） */
export function findDuoLine(duoLines: readonly DuoLine[], venueId: string, realA: string, realB: string): DuoLine | null {
    for (const l of duoLines) {
        if (l.disabled || l.aId === null || l.bId === null) continue;
        if (l.venue !== venueId) continue;
        const hit = (l.aId === realA && l.bId === realB) || (l.aId === realB && l.bId === realA);
        if (hit) return l;
    }
    return null;
}
