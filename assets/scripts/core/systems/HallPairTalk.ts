// @spec-source → 大廳相鄰武將互聊（PROG-2-11395）
/**
 * HallPairTalk — 大廳兩位相鄰的武將互相聊天（一問一答），純 TS，不依賴 cc。
 *
 * 規則：兩位武將距離夠近、彼此好感夠高，才有機會說一組對話。關係分三種：
 *   - oath（結義）：義兄弟、兄弟
 *   - rival（敵對）：宿敵、對手
 *   - same_court（同國）：其餘（同僚、父子、夫妻、君臣）
 * 機率、距離、好感門檻與句庫都在 data/hall-map/hall-pair-talk.json（parts 內含四語系）。
 */

export type HallPairKind = 'oath' | 'same_court' | 'rival';
export const HALL_PAIR_KINDS: readonly HallPairKind[] = ['oath', 'same_court', 'rival'];
export type HallPairLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';
export const HALL_PAIR_LOCALES: readonly HallPairLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: HallPairLocale = 'zh-TW';

/** 一問一答：A 先說，B 回 */
export interface HallPairExchange {
    readonly A: string;
    readonly B: string;
}

export interface HallPairBook {
    /** 每次檢查時，有相鄰好感夠高的組合就說一組的機率（0～1） */
    readonly chance: number;
    /** 相鄰距離上限（舞台座標 px） */
    readonly minDistance: number;
    /** 好感下限（pair 好感 ≥ 此值才說） */
    readonly minFriendship: number;
    readonly parts: Readonly<Record<HallPairKind, Readonly<Partial<Record<HallPairLocale, readonly HallPairExchange[]>>>>>;
}

export interface HallPairPoint {
    readonly id: string;
    readonly x: number;
    readonly y: number;
}

export interface HallPairPick {
    readonly first: string;
    readonly second: string;
    readonly kind: HallPairKind;
    readonly firstText: string;
    readonly secondText: string;
}

/** 關係字串 → 三種分類 */
export function hallPairKindOf(relation: string | null | undefined): HallPairKind {
    if (relation === '義兄弟' || relation === '兄弟') return 'oath';
    if (relation === '宿敵' || relation === '對手') return 'rival';
    return 'same_court';
}

function normalizeLocale(raw: string): HallPairLocale {
    return (HALL_PAIR_LOCALES as readonly string[]).includes(raw) ? (raw as HallPairLocale) : FALLBACK_LOCALE;
}

function isLocaleText(raw: unknown): boolean {
    return !!raw && typeof raw === 'object';
}

/** 解析 JSON；格式不對回 null（不讓壞檔影響大廳） */
export function parseHallPairBook(raw: unknown): HallPairBook | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as { chance?: unknown; minDistance?: unknown; minFriendship?: unknown; parts?: unknown };
    if (typeof obj.chance !== 'number' || obj.chance < 0 || obj.chance > 1) return null;
    if (typeof obj.minDistance !== 'number' || obj.minDistance <= 0) return null;
    if (typeof obj.minFriendship !== 'number') return null;
    const parts = obj.parts as Record<string, unknown> | undefined;
    if (!parts || !HALL_PAIR_KINDS.every((k) => isLocaleText(parts[k]))) return null;
    return { chance: obj.chance, minDistance: obj.minDistance, minFriendship: obj.minFriendship, parts: parts as HallPairBook['parts'] };
}

/** 所有距離在 maxDistance 以內的武將組合（不重複、依 id 排序，結果穩定） */
export function nearbyPairIds(points: readonly HallPairPoint[], maxDistance: number): Array<[string, string]> {
    const sorted = [...points].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const out: Array<[string, string]> = [];
    for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
            const dx = sorted[i].x - sorted[j].x;
            const dy = sorted[i].y - sorted[j].y;
            if (dx * dx + dy * dy <= maxDistance * maxDistance) out.push([sorted[i].id, sorted[j].id]);
        }
    }
    return out;
}

export interface HallPairPickInput {
    readonly pairs: ReadonlyArray<readonly [string, string]>;
    readonly book: HallPairBook | null;
    /** 兩人之間的關係字串（無資料回 null，當作同國） */
    readonly relationOf: (a: string, b: string) => string | null;
    readonly friendshipOf: (a: string, b: string) => number;
    readonly locale: string;
    readonly random: () => number;
}

/**
 * 從相鄰組合裡挑一組說一句（一問一答）。沒中機率、沒有好感夠高的組合、句庫沒有對應句，都回 null。
 * 先擲機率，再隨機挑組合；同一組之後由呼叫端用冷卻控制。
 */
export function pickHallPairTalk(input: HallPairPickInput): HallPairPick | null {
    const { book } = input;
    if (!book || input.pairs.length === 0) return null;
    if (input.random() >= book.chance) return null;
    const eligible = input.pairs.filter(([a, b]) => input.friendshipOf(a, b) >= book.minFriendship);
    if (eligible.length === 0) return null;
    const [a, b] = eligible[Math.min(eligible.length - 1, Math.floor(input.random() * eligible.length))];
    const kind = hallPairKindOf(input.relationOf(a, b));
    const locale = normalizeLocale(input.locale);
    const pool = book.parts[kind]?.[locale] ?? book.parts[kind]?.[FALLBACK_LOCALE] ?? [];
    if (pool.length === 0) return null;
    const exchange = pool[Math.min(pool.length - 1, Math.floor(input.random() * pool.length))];
    return { first: a, second: b, kind, firstText: exchange.A, secondText: exchange.B };
}
