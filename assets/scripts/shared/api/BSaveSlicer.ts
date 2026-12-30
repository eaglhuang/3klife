// @spec-source → 伺服器B級存檔與重演規格書（doc_spec_1654）第 3 章；PROG-2-12610
/**
 * BSaveSlicer — 把玩家存檔切成伺服器持有的 B 級分片（純邏輯，不依賴 cc）。
 *
 * - 名冊每位武將一片 `roster:<id>`（Q-SRV-140 定案：培育只改一位，省讀寫與解析）。
 * - 其餘依第 3.1 節表分到固定分片；存檔沒有的欄位不切空分片。
 * - A 級欄位（gems、轉蛋保底）與 C 級欄位（設定、已讀、savedAt…）不進任何分片，留在本機。
 * - 擁有權表 B_SLICE_OWNERSHIP 由伺服器程式決定，第一版全部 mirror（還沒有登錄重演器）。
 *
 * Unity 對照：像把一個大 ScriptableObject 存檔拆成多個小資產，各自算雜湊，只上傳有變的那幾個。
 */
import { sha256Hex, stableStringify } from '../battle/BattleInputLog';

/** 固定分片 → 存檔頂層欄位（第 3.1 節；第二批的分片先切出來當 mirror） */
export const B_FIXED_SLICES: Readonly<Record<string, readonly string[]>> = Object.freeze({
    nurture: ['nurture', 'academy'],
    quests: ['questState'],
    inventory: ['inventory', 'itemMeta', 'inventoryRecords'],
    collection: ['collectionState'],
    reward_meta: ['rewardMeta'],
    story: ['storyMeta'],
    family: ['familyState'],
    economy: ['economy', 'military'],
    market: ['marketListings'],
    occupancy: ['occupancy'],
    // 天下存檔（PROG-2-12713；總PM 12/27 13:30 接受格式）：一欄一片，新版開關打開後清空也寫空值
    world_cities: ['worldCities'],
    world_wars: ['worldWars'],
    world_pacts: ['worldPacts'],
    world_lord_plans: ['worldLordPlans'],
    world_officers: ['worldOfficers'],
    world_rulers: ['worldRulers'],
    academy_year: ['pendingAcademyYearSeasons'],
    // 他國兵糧與名冊：既有欄位，伺服器之後核對戰事兩邊兵力用
    rivals: ['rivals'],
    // 每座城的主人（PROG-2-12719；總PM 12/28 02:00）
    world_city_owners: ['worldCityOwners'],
    // 最後一場已結算戰鬥的編號（PROG-2-12715）
    battle_claim: ['lastBattleClaimId'],
});

export const ROSTER_SLICE_PREFIX = 'roster:';

export type BSliceOwnership = 'owned' | 'mirror';

/**
 * 擁有權表（第 3.2 節）：一個分片只要有一個寫入者不能重演，就不能是 owned。
 * 第一版還沒有任何重演器，全部 mirror；之後的實作卡逐片升級，並隨 ruleVer 遞增。
 */
export const B_SLICE_OWNERSHIP: Readonly<Record<string, BSliceOwnership>> = Object.freeze({
    roster: 'mirror',
    nurture: 'mirror',
    quests: 'mirror',
    inventory: 'mirror',
    collection: 'mirror',
    reward_meta: 'mirror',
    story: 'mirror',
    family: 'mirror',
    economy: 'mirror',
    market: 'mirror',
    occupancy: 'mirror',
    world_cities: 'mirror',
    world_wars: 'mirror',
    world_pacts: 'mirror',
    world_lord_plans: 'mirror',
    world_officers: 'mirror',
    world_rulers: 'mirror',
    academy_year: 'mirror',
    rivals: 'mirror',
    world_city_owners: 'mirror',
    battle_claim: 'mirror',
});

export interface BSlice {
    key: string;
    data: unknown;
    /** bSliceHash(key, data)：分片鍵＋內容的穩定雜湊 */
    hash: string;
}

/** 分片雜湊（第 5.3 節）：sha256Hex('bsh1:' + 分片鍵 + ':' + stableStringify(內容))；與物件鍵順序無關，和 CommandResultHash 同一套序列化 */
export function bSliceHash(key: string, data: unknown): string {
    return sha256Hex(`bsh1:${key}:${stableStringify(data)}`);
}

/** 分片鍵的擁有權；名冊各武將共用 roster 一列；不認得的鍵一律 mirror */
export function bSliceOwnership(key: string): BSliceOwnership {
    const family = key.startsWith(ROSTER_SLICE_PREFIX) ? 'roster' : key;
    return B_SLICE_OWNERSHIP[family] ?? 'mirror';
}

function rosterIdOf(entry: unknown, index: number): string {
    const id = entry && typeof entry === 'object' ? (entry as { id?: unknown }).id : undefined;
    return typeof id === 'string' && id !== '' ? id : `#${index}`;
}

/** 深拷貝（存檔是 JSON 資料）；分片與原快照互不影響 */
function clone<T>(value: T): T {
    return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
}

/** 把快照切成 B 級分片；不改原物件 */
export function splitBSave(snapshot: Readonly<Record<string, unknown>>): { slices: BSlice[] } {
    const slices: BSlice[] = [];
    const roster = snapshot.roster;
    if (Array.isArray(roster)) {
        roster.forEach((entry, index) => {
            const data = clone(entry);
            const key = ROSTER_SLICE_PREFIX + rosterIdOf(entry, index);
            slices.push({ key, data, hash: bSliceHash(key, data) });
        });
    }
    for (const [key, fields] of Object.entries(B_FIXED_SLICES)) {
        const present = fields.filter((f) => snapshot[f] !== undefined);
        if (present.length === 0) continue;
        const data: Record<string, unknown> = {};
        for (const f of present) data[f] = clone(snapshot[f]);
        slices.push({ key, data, hash: bSliceHash(key, data) });
    }
    return { slices };
}

/**
 * 把分片蓋回基底快照：固定分片換掉對應欄位；名冊依 id 換掉單一武將，基底沒有的武將接在最後。
 * 回傳新物件，不改基底。
 */
export function mergeBSave(base: Readonly<Record<string, unknown>>, slices: readonly BSlice[]): Record<string, unknown> {
    const out = clone(base) as Record<string, unknown>;
    const roster: unknown[] = Array.isArray(out.roster) ? out.roster : [];
    for (const slice of slices) {
        if (slice.key.startsWith(ROSTER_SLICE_PREFIX)) {
            const id = slice.key.slice(ROSTER_SLICE_PREFIX.length);
            const at = roster.findIndex((entry, i) => rosterIdOf(entry, i) === id);
            if (at >= 0) roster[at] = clone(slice.data);
            else roster.push(clone(slice.data));
            out.roster = roster;
            continue;
        }
        const fields = B_FIXED_SLICES[slice.key];
        if (!fields || !slice.data || typeof slice.data !== 'object') continue;
        const data = slice.data as Record<string, unknown>;
        for (const f of fields) {
            if (data[f] !== undefined) out[f] = clone(data[f]);
        }
    }
    return out;
}
