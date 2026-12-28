/**
 * SaveCarryFields — player.save 的三個選填欄位（不升 SAVE_VERSION）：進度流水號、剛開的新局、教官卡與英靈卡副本。
 * 卡片本機那份（mentor_cards／spirit_cards）仍是遊戲實際使用的來源：這裡只標來源、只補，永遠不刪。
 * 每張卡以 sourceGameId（＝npcPlayerId）標來源局，只併同一局的卡；heirCards 是最低優先的副本，配額不足時先丟。
 */
import type { MentorCard } from '../models/MentorCard';
import type { SpiritCard } from '../models/SpiritCard';
import type { DataStorageAdapter } from '../storage/DataStorageAdapter';
import { migrateFuMerge } from '../storage/FuMergeMigration';
import { STARTER_INVENTORY } from '../systems/PlayerInventory';

/** at＝寫入當下的 savedAt；對不上代表之後被不認得本欄位的舊版程式改過 */
export interface SaveProgressSeq { n: number; at: string }
export interface SaveHeirCards { mentor: MentorCard[]; spirit: SpiritCard[] }

export interface SaveCarryFields {
    progressSeq?: SaveProgressSeq;
    pristine?: boolean;
    heirCards?: SaveHeirCards;
    /** 統一結局看過了（只寫 true）；重新開始是新局，沒有此欄 */
    unificationSeen?: boolean;
}

const MENTOR_KEY = 'mentor_cards';
const SPIRIT_KEY = 'spirit_cards';
const COMPACT_KEY = 'compact_ancestors';
/** 匯入別局時不併進本機清單的卡，依來源局停放（畫面不讀） */
export const HEIR_PARKED_KEY = 'heir_cards_parked';
const OWNER = 'sourceGameId';
/** 只會往上長的數值：兩份同一張卡時取高者 */
const GROWTH = ['stars', 'bloodlineLevel', 'spiritPower', 'linkedTallyLevel'];

type Card = { uid: string } & Record<string, unknown>;
type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => !!value && typeof value === 'object' && !Array.isArray(value);
const cardsOf = (value: unknown): Card[] => (Array.isArray(value) ? value.filter((c): c is Card => isObject(c) && typeof c.uid === 'string') : []);

/** 讀檔驗證用：型別對的原樣保留（卡片內容與較新版本加的子欄位都不動） */
export function readSaveCarryFields(raw: object): SaveCarryFields {
    const { progressSeq, pristine, heirCards, unificationSeen } = raw as Raw;
    return {
        ...(isObject(progressSeq) && typeof progressSeq.n === 'number' && typeof progressSeq.at === 'string' ? { progressSeq: progressSeq as unknown as SaveProgressSeq } : {}),
        ...(typeof pristine === 'boolean' ? { pristine } : {}),
        ...(unificationSeen === true ? { unificationSeen } : {}),
        ...(isObject(heirCards) ? { heirCards: heirCards as unknown as SaveHeirCards } : {}),
    };
}

/** 判斷「剛開的新局」一律走這裡：舊版程式改過的檔，欄位還在但不可信 */
export function isPristineSave(save: SaveCarryFields & { savedAt: string }): boolean {
    return save.pristine === true && save.progressSeq?.at === save.savedAt;
}

/** 依 uid 聯集；第一份為主，成長數值取高者 */
export function mergeCards<T>(...sources: unknown[]): T[] {
    const byUid = new Map<string, Card>();
    for (const source of sources) {
        for (const card of cardsOf(source)) {
            const held = byUid.get(card.uid);
            if (!held) { byUid.set(card.uid, card); continue; }
            const grown: Raw = {};
            for (const key of GROWTH) {
                const other = card[key];
                if (typeof other === 'number' && !(typeof held[key] === 'number' && (held[key] as number) >= other)) grown[key] = other;
            }
            if (Object.keys(grown).length > 0) byUid.set(card.uid, { ...held, ...grown });
        }
    }
    return Array.from(byUid.values()) as unknown as T[];
}

/** 本機已壓縮封存的遠祖不可由舊副本復活 */
async function compactedUids(adapter: DataStorageAdapter): Promise<Set<unknown>> {
    const records = await adapter.get<unknown>(COMPACT_KEY);
    return new Set(Array.isArray(records) ? records.map((r) => (r as Raw | null)?.uid) : []);
}

const heirOf = (save: unknown): Raw | undefined => (isObject(save) && isObject(save.heirCards) ? save.heirCards : undefined);
const gameIdOf = (save: unknown): string => (isObject(save) && typeof save.npcPlayerId === 'string' ? save.npcPlayerId : '');
const tagged = (card: Card, gameId: string): Card => (card[OWNER] || !gameId ? card : { ...card, [OWNER]: gameId });
const ownedBy = (cards: unknown, gameId: string): Card[] => cardsOf(cards).filter((c) => (c[OWNER] ?? gameId) === gameId);

/** 併將舊代號只看卡片本身：整份存檔併不了時，舊代號的卡也不重長 */
function renamed(cards: { mentor: unknown; spirit: unknown }): { mentor: Card[]; spirit: Card[] } {
    let next: Raw = cards;
    try { next = (migrateFuMerge({ heirCards: cards }) as { heirCards: Raw }).heirCards; } catch { /* 卡片本身併不了就照原樣 */ }
    return { mentor: mergeCards<Card>(next.mentor), spirit: mergeCards<Card>(next.spirit) };
}

/** 存檔帶的卡（沒標來源的視為該檔那一局） */
function carriedOf(save: unknown): { mentor: Card[]; spirit: Card[] } {
    const held = heirOf(save);
    const tag = (list: unknown) => cardsOf(list).map((c) => tagged(c, gameIdOf(save)));
    return renamed({ mentor: tag(held?.mentor), spirit: tag(held?.spirit) });
}

/** 拿掉卡片副本（備份、整局備份、配額不足時用） */
export function stripHeirCards<T>(save: T): T {
    if (!isObject(save) || !('heirCards' in save)) return save;
    const { heirCards: _copy, ...rest } = save;
    return rest as T;
}

/** 把本機還沒標來源的卡標給 gameId（換局前呼叫）；只加標記 */
export async function claimCards(adapter: DataStorageAdapter, gameId: string): Promise<void> {
    if (!gameId) return;
    for (const key of [MENTOR_KEY, SPIRIT_KEY]) {
        const local = await adapter.get<unknown>(key);
        if (!Array.isArray(local) || !local.some((c) => isObject(c) && !c[OWNER])) continue;
        await adapter.set(key, local.map((c) => (isObject(c) && !c[OWNER] ? { ...c, [OWNER]: gameId } : c)));
    }
}

const sameInventory = (inventory: Raw): boolean => Object.keys({ ...STARTER_INVENTORY, ...inventory })
    .every((key) => (inventory[key] ?? 0) === ((STARTER_INVENTORY as Raw)[key] ?? 0));

/** 目前進度是否看起來還沒玩過（保守：任一項有東西就不算） */
function looksFresh(save: Raw, cards: SaveHeirCards): boolean {
    const time = save.gameTime as Raw | undefined;
    const resources = save.resources as Raw | undefined;
    const pity = save.gachaPity;
    return time?.totalSeasonsElapsed === 0
        && !(save.clearedStageIds as unknown[] | undefined)?.length
        && resources?.firstBattleCleared !== true
        && !(isObject(pity) && Object.keys(pity).length > 0)
        && !save.monthlyCard
        && !['roster', 'deck', 'favoriteGeneralIds', 'hallAssignments', 'soulFragments'].some((key) => Object.keys((save[key] as object | undefined) ?? {}).length > 0)
        && !save.oracleCount
        && !save.bondPoints
        && !resources?.fame && !resources?.scorePoints
        && (save.inventory === undefined || sameInventory(save.inventory as Raw))
        && cards.mentor.length === 0 && cards.spirit.length === 0;
}

/**
 * 寫檔前補上三個欄位。previous＝儲存裡目前的主檔（沒有就給備份或 null）；
 * unchanged＝這次內容與 previous 完全相同（存檔時間與本模組三欄除外）。
 * pristine 只會由 true 變 false：內容有任何變動就不是新局（寧可判否）。舊檔（沒有欄位）一律不是新局。
 */
export async function stampSaveFields<T extends object>(adapter: DataStorageAdapter, snapshot: T, previous: unknown, saveRev: number | undefined, unchanged: boolean): Promise<T> {
    let prev: Raw | null = isObject(previous) ? previous : null;
    // 併將前寫的舊副本先併過，免得同一張卡用舊代號再長出來
    if (prev) { try { prev = migrateFuMerge(prev) as Raw; } catch { /* 併不了就照原樣 */ } }
    const source = snapshot as unknown as Raw;
    const gameId = gameIdOf(source);
    const otherGame = !!gameIdOf(prev) && !!gameId && gameIdOf(prev) !== gameId;
    // 卡片任何一步失敗（多半是空間不足）都不擋存檔
    let cards: SaveHeirCards = { mentor: [], spirit: [] };
    try {
        if (otherGame) {
            await claimCards(adapter, gameIdOf(prev));
            // 被換掉那局的存檔裡若有本機沒有的卡，先停放
            await restoreHeirCards(adapter, prev).catch(() => undefined);
        }
        const local = await collectLocal(adapter, gameId);
        const gone = await compactedUids(adapter);
        const mine = renamed(local);
        const carried = [carriedOf(prev), carriedOf(source)];
        cards = {
            mentor: mergeCards<MentorCard>(mine.mentor, ...carried.map((c) => ownedBy(c.mentor, gameId))),
            spirit: mergeCards<SpiritCard>(mine.spirit, ...carried.map((c) => ownedBy(c.spirit, gameId))).filter((c) => !gone.has(c.uid)),
        };
    } catch (error) {
        console.warn('[SaveCarryFields] 卡片副本這次沒帶', error);
    }
    const before = prev?.progressSeq as Partial<SaveProgressSeq> | undefined;
    const carriedN = (source.progressSeq as Partial<SaveProgressSeq> | undefined)?.n;
    // 匯入到空儲存時沿用檔內的號碼（內容沒變），其餘一律比前一份大
    const n = Math.max((Number(before?.n) || 0) + 1, Number(carriedN) || 0, saveRev ?? 0);
    const stillNew = previous === null || previous === undefined || (!!prev && unchanged && isPristineSave(prev as unknown as SaveCarryFields & { savedAt: string }));
    return {
        ...stripHeirCards(snapshot),
        progressSeq: { n, at: String(source.savedAt) },
        pristine: stillNew && looksFresh(source, cards),
        ...(cards.mentor.length > 0 || cards.spirit.length > 0 ? { heirCards: cards } : {}),
    };
}

/**
 * save 帶的卡是不是每一張都另有去處（本機清單、停放區、next 帶著、或已壓縮封存）；不是就先補回／停放再查。
 * 回 false 代表那份存檔裡還有唯一副本：不可剝掉、覆蓋或刪除。讀寫任何一步失敗都回 false。
 */
export async function secureHeirCards(adapter: DataStorageAdapter, save: unknown, next?: unknown): Promise<boolean> {
    if (!heirOf(save)) return true;
    try {
        if (await heirCardsHeld(adapter, save, next)) return true;
        await restoreHeirCards(adapter, save);
        return await heirCardsHeld(adapter, save, next);
    } catch {
        return false;
    }
}

async function heirCardsHeld(adapter: DataStorageAdapter, save: unknown, next: unknown): Promise<boolean> {
    const carried = carriedOf(save);
    const after = carriedOf(next);
    const gone = await compactedUids(adapter);
    const parked = (await adapter.get<Raw>(HEIR_PARKED_KEY)) ?? {};
    for (const [key, name] of [[MENTOR_KEY, 'mentor'], [SPIRIT_KEY, 'spirit']] as const) {
        const local = cardsOf(await adapter.get(key));
        for (const card of carried[name]) {
            const same = (c: Card) => c.uid === card.uid && (c[OWNER] ?? card[OWNER]) === card[OWNER];
            const held = local.some(same) || after[name].some(same)
                || cardsOf((parked[String(card[OWNER] ?? '')] as Raw | undefined)?.[name]).some((c) => c.uid === card.uid)
                || (name === 'spirit' && gone.has(card.uid));
            if (!held) return false;
        }
    }
    return true;
}

/** 本機屬於這一局的卡（含停放區） */
async function collectLocal(adapter: DataStorageAdapter, gameId: string): Promise<{ mentor: Card[]; spirit: Card[] }> {
    const parked = ((await adapter.get<Raw>(HEIR_PARKED_KEY))?.[gameId] ?? {}) as Raw;
    return {
        mentor: [...ownedBy(await adapter.get(MENTOR_KEY), gameId), ...cardsOf(parked.mentor)],
        spirit: [...ownedBy(await adapter.get(SPIRIT_KEY), gameId), ...cardsOf(parked.spirit)],
    };
}

/**
 * 把存檔裡、本機沒有的卡補回本機（換裝置或匯入）；只增不減，本機讀不到就整個不動。
 * 本機已有別局的卡時一張都不併進清單，改停放在 heir_cards_parked。
 */
export async function restoreHeirCards(adapter: DataStorageAdapter, save: unknown): Promise<void> {
    if (!heirOf(save)) return;
    const gameId = gameIdOf(save);
    const carried = carriedOf(save);
    const gone = await compactedUids(adapter);
    const lists = [[MENTOR_KEY, 'mentor', ownedBy(carried.mentor, gameId)], [SPIRIT_KEY, 'spirit', ownedBy(carried.spirit, gameId).filter((c) => !gone.has(c.uid))]] as const;
    const local = [await adapter.get<unknown>(MENTOR_KEY), await adapter.get<unknown>(SPIRIT_KEY)];
    const foreign = local.some((list) => cardsOf(list).some((c) => !!c[OWNER] && c[OWNER] !== gameId));
    if (foreign) {
        const all = (await adapter.get<Raw>(HEIR_PARKED_KEY)) ?? {};
        const held = (all[gameId] ?? {}) as Raw;
        const next: Raw = {};
        for (const [index, [, name, cards]] of lists.entries()) {
            const here = new Set(ownedBy(local[index], gameId).filter((c) => c[OWNER] === gameId).map((c) => c.uid));
            next[name] = mergeCards(held[name], cards.filter((c) => !here.has(c.uid)));
        }
        if ((next.mentor as unknown[]).length + (next.spirit as unknown[]).length > 0 && JSON.stringify(next) !== JSON.stringify(held)) {
            await adapter.set(HEIR_PARKED_KEY, { ...all, [gameId]: next });
        }
        return;
    }
    for (const [index, [key, , cards]] of lists.entries()) {
        const before = local[index];
        if (before !== null && !Array.isArray(before)) continue;
        const held = (before ?? []) as unknown[];
        // 本機那張還是舊代號時（併將改名沒寫成），不另外補一張新代號的
        const known = new Set(renamed({ mentor: held, spirit: [] }).mentor.map((c) => c.uid));
        const rawUids = new Set(cardsOf(held).map((c) => c.uid));
        // 壓縮清單只影響補卡，本機既有的卡一張都不拿掉
        const value = mergeCards(held, cards.filter((c) => rawUids.has(c.uid) || !known.has(c.uid)));
        if (value.length >= held.length && JSON.stringify(value) !== JSON.stringify(held)) await adapter.set(key, value);
    }
}
