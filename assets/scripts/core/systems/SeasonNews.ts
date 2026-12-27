// @spec-source → 每季小報規格書 (doc_spec_1345)；PROG-2-10150
/**
 * SeasonNews — 季末《本季大事記》搞笑小報的選事與組稿（純 TS，不依賴 cc，可直接單元測試）。
 *
 * 只吃既有數據（武將日誌、心智事件流、官職階位、名冊增減），不加新系統、不寫存檔。
 * 挑選規則（優先序、語氣、日誌／心智事件映射）全在 data/season-news-rules.json，程式不寫死種類。
 * 同輸入同輸出：沒有任何亂數，同分時以人數、種類字串排序。
 *
 * Unity 對照：像一張 ScriptableObject 規則表加上一個「事件清單 → 頭條清單」的純函式。
 */
import { isLineBlockedFor } from './AdultGate';
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import { fillSlots } from '../mind/MindLineTemplates';
import { voiceSlots, type VoiceProfile } from '../mind/SpeakerVoice';

/** world＝自家沒事、但天下有大事 */
export type SeasonNewsTone = 'good' | 'bad' | 'quiet' | 'world';
/** 天下大事那幾行的 kind */
export const WORLD_NEWS_KIND = 'world';

export interface SeasonNewsKindRule {
    /** 越大越前面 */
    priority: number;
    /** 吐槽語氣：good／bad（quiet 只給「本季沒大事」用） */
    tone: Exclude<SeasonNewsTone, 'quiet' | 'world'>;
}

export interface SeasonNewsRules {
    /** 頭條行數 */
    headlineCount: number;
    /** 一行最多列幾位名字，其餘寫「等 N 人」 */
    maxNames: number;
    /** 不足頭條時補行用的 filler 句數（i18n：ui.seasonNews.filler.<1..N>） */
    fillerCount: number;
    kinds: Readonly<Record<string, SeasonNewsKindRule>>;
    sources: {
        /** 日誌 entryId 前綴 → kind */
        journal: Readonly<Record<string, string>>;
        /** 心智事件 kind（且 tags 含 marriage 之類由呼叫端先篩好）→ kind */
        mind: Readonly<Record<string, string>>;
    };
}

/** 資料檔讀不到或壞掉時的內建預設（與 season-news-rules.json 首版一致） */
export const DEFAULT_SEASON_NEWS_RULES: Readonly<SeasonNewsRules> = Object.freeze({
    headlineCount: 3,
    maxNames: 3,
    fillerCount: 6,
    kinds: Object.freeze({
        marriage: Object.freeze({ priority: 90, tone: 'good' as const }),
        birth: Object.freeze({ priority: 85, tone: 'good' as const }),
        promotion: Object.freeze({ priority: 80, tone: 'good' as const }),
        battle_win: Object.freeze({ priority: 70, tone: 'good' as const }),
        recruit: Object.freeze({ priority: 65, tone: 'good' as const }),
        battle_lose: Object.freeze({ priority: 60, tone: 'bad' as const }),
        retire: Object.freeze({ priority: 55, tone: 'bad' as const }),
        dispatch_win: Object.freeze({ priority: 40, tone: 'good' as const }),
        dispatch_fail: Object.freeze({ priority: 35, tone: 'bad' as const }),
    }),
    sources: Object.freeze({
        journal: Object.freeze({
            BATTLE_WIN: 'battle_win', BATTLE_LOSE: 'battle_lose', GENERAL_BORN: 'birth',
            GENERAL_RETIRE: 'retire', DISPATCH_SUCCESS: 'dispatch_win', DISPATCH_FAIL: 'dispatch_fail',
        }),
        mind: Object.freeze({ BOND_FORMED: 'marriage' }),
    }),
});

function positiveInt(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : fallback;
}

function stringMap(value: unknown, fallback: Readonly<Record<string, string>>, knownKinds: ReadonlySet<string>): Readonly<Record<string, string>> {
    if (!value || typeof value !== 'object') return fallback;
    const out: Record<string, string> = {};
    for (const [key, target] of Object.entries(value as Record<string, unknown>)) {
        if (typeof target === 'string' && knownKinds.has(target)) out[key] = target;
    }
    return out;
}

/** 解析資料檔；不合法的欄位退回預設，不合法的種類略過，永不拋例外 */
export function parseSeasonNewsRules(raw: unknown): SeasonNewsRules {
    const src = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {};
    const kinds: Record<string, SeasonNewsKindRule> = {};
    if (src.kinds && typeof src.kinds === 'object') {
        for (const [kind, rule] of Object.entries(src.kinds as Record<string, unknown>)) {
            const r = rule as Partial<SeasonNewsKindRule> | null;
            if (!r || typeof r.priority !== 'number' || !Number.isFinite(r.priority)) continue;
            if (r.tone !== 'good' && r.tone !== 'bad') continue;
            kinds[kind] = { priority: r.priority, tone: r.tone };
        }
    }
    if (Object.keys(kinds).length === 0) return { ...DEFAULT_SEASON_NEWS_RULES, kinds: DEFAULT_SEASON_NEWS_RULES.kinds, sources: DEFAULT_SEASON_NEWS_RULES.sources };
    const known = new Set(Object.keys(kinds));
    const sources = (src.sources && typeof src.sources === 'object') ? src.sources as Record<string, unknown> : {};
    return {
        headlineCount: positiveInt(src.headlineCount, DEFAULT_SEASON_NEWS_RULES.headlineCount),
        maxNames: positiveInt(src.maxNames, DEFAULT_SEASON_NEWS_RULES.maxNames),
        fillerCount: positiveInt(src.fillerCount, DEFAULT_SEASON_NEWS_RULES.fillerCount),
        kinds,
        sources: {
            journal: stringMap(sources.journal, DEFAULT_SEASON_NEWS_RULES.sources.journal, known),
            mind: stringMap(sources.mind, DEFAULT_SEASON_NEWS_RULES.sources.mind, known),
        },
    };
}

// ── 事實收集 ─────────────────────────────────────────────────────────────

/** 一種大事：同 kind 的所有相關人合併；ids 與 names 同序 */
export interface SeasonNewsFact {
    kind: string;
    ids: string[];
    names: string[];
}

export interface SeasonNewsJournalRow {
    entryId: string;
    timestamp: string;
    relatedGeneralUids: readonly string[];
}

export interface SeasonNewsMindRow {
    generalId: string;
    kind: string;
    season: number;
    tags: readonly string[];
}

export interface SeasonNewsInput {
    journal: readonly SeasonNewsJournalRow[];
    /** 只取時間戳記大於等於此值的日誌（剛結束那一季的 `YYYY-SS-01T00:00:00`） */
    sinceTimestamp: string;
    mind: readonly SeasonNewsMindRow[];
    /** 只取這一季（含）之後的心智事件；對應剛結束那一季的 totalSeasonsElapsed */
    mindSinceSeason: number;
    /** 官職升階：換季前後 currentTier 變大時由呼叫端帶入 */
    promotion?: { rankName: string; generalId?: string } | null;
    /** 換季前後多出的成年武將 */
    recruits: readonly { id: string; name: string }[];
    /** id（或日誌的 uid）→ 顯示名；查不到回 undefined，該人不入報 */
    nameOf: (id: string) => string | undefined;
}

/** 日誌 entryId 去掉尾端序號即為事件前綴，例如 BATTLE_WIN-12 → BATTLE_WIN */
export function journalKindPrefix(entryId: string): string {
    return entryId.replace(/-\d+$/, '');
}

/** 與 GameSession.seasonJournalTimestamp 同格式（私有函式，這裡照抄；測試鎖住格式） */
export function seasonJournalStamp(year: number, season: number): string {
    return `${String(year).padStart(4, '0')}-${String(season).padStart(2, '0')}-01T00:00:00`;
}

class FactBook {
    private readonly _map = new Map<string, { ids: string[]; names: string[] }>();

    add(kind: string, id: string, name: string): void {
        const slot = this._map.get(kind) ?? { ids: [], names: [] };
        if (!slot.ids.includes(id)) { slot.ids.push(id); slot.names.push(name); }
        this._map.set(kind, slot);
    }

    toFacts(): SeasonNewsFact[] {
        return Array.from(this._map.entries()).map(([kind, slot]) => ({ kind, ids: slot.ids, names: slot.names }));
    }
}

/** 把既有數據整理成「本季發生了哪幾種大事」；規則表沒收錄的種類不入報 */
export function collectSeasonNewsFacts(input: Readonly<SeasonNewsInput>, rules: Readonly<SeasonNewsRules>): SeasonNewsFact[] {
    const book = new FactBook();
    const known = (kind: string | undefined): kind is string => !!kind && kind in rules.kinds;

    // 戰鬥勝負以本季「最後一場」為準（與結算頁同一個結果，日誌依寫入順序）：
    // 同季先勝後敗只報敗、先敗後勝只報勝，不讓較早的一場蓋過後來的結果
    let lastBattleIndex = -1;
    input.journal.forEach((row, index) => {
        if (row.timestamp < input.sinceTimestamp) return;
        const kind = rules.sources.journal[journalKindPrefix(row.entryId)];
        if (kind === 'battle_win' || kind === 'battle_lose') lastBattleIndex = index;
    });
    for (let index = 0; index < input.journal.length; index++) {
        const row = input.journal[index];
        if (row.timestamp < input.sinceTimestamp) continue;
        const kind = rules.sources.journal[journalKindPrefix(row.entryId)];
        if (!known(kind)) continue;
        if ((kind === 'battle_win' || kind === 'battle_lose') && index !== lastBattleIndex) continue;
        for (const uid of row.relatedGeneralUids) {
            const name = input.nameOf(uid);
            if (name) book.add(kind, uid, name);
        }
    }
    for (const row of input.mind) {
        if (row.season < input.mindSinceSeason) continue;
        if (row.kind === 'BOND_FORMED' && !row.tags.includes('marriage')) continue;
        const kind = rules.sources.mind[row.kind];
        if (!known(kind)) continue;
        const name = input.nameOf(row.generalId);
        if (name) book.add(kind, row.generalId, name);
    }
    if (input.promotion && known('promotion')) {
        book.add('promotion', input.promotion.generalId ?? 'lord', input.promotion.rankName);
    }
    for (const recruit of input.recruits) {
        if (known('recruit')) book.add('recruit', recruit.id, recruit.name);
    }
    return book.toFacts();
}

// ── 組稿 ─────────────────────────────────────────────────────────────────

/**
 * 新增句的繁中後備：翻譯表還沒有這些鍵時用（鍵的申請見 i18n-requests/season-news-variants-1226.json）。
 * filler.4～6 與吐槽變體 `.2`（四種語氣×四種性格）。
 */
export const SEASON_NEWS_FALLBACK_ZH_TW: Readonly<Record<string, string>> = Object.freeze({
    'ui.seasonNews.filler.4': '醫館門可羅雀，大夫閒到開始數藥材',
    'ui.seasonNews.filler.5': '城門口的野狗今天特別安靜，大概也在放假',
    'ui.seasonNews.filler.6': '市井都在等大事，結果等來的是一鍋豆花',
    'ui.seasonNews.roast.good.Brave.2': '勝了！{self}的刀還沒入鞘，主公再給點活兒！',
    'ui.seasonNews.roast.good.Wise.2': '{self}的算盤打得精，這一季果然沒白忙。',
    'ui.seasonNews.roast.good.Loyal.2': '託主公的福，{self}才能把差事辦漂亮。',
    'ui.seasonNews.roast.good.Playful.2': '贏啦贏啦！{self}請大家吃糖，這期算我的！',
    'ui.seasonNews.roast.bad.Brave.2': '輸了就輸了，{self}今晚把槍擦亮，下回再來！',
    'ui.seasonNews.roast.bad.Wise.2': '{self}已把失策寫進冊子，往後不再犯同樣的錯。',
    'ui.seasonNews.roast.bad.Loyal.2': '這回是{self}疏忽，罰俸一季，絕無怨言。',
    'ui.seasonNews.roast.bad.Playful.2': '哎呀，{self}這回跌了個大跤，大家別笑太大聲～',
    'ui.seasonNews.roast.quiet.Brave.2': '刀都磨三遍了，{self}真的好想出去砍人！',
    'ui.seasonNews.roast.quiet.Wise.2': '平安無事，{self}正好把舊帳重新算過一遍。',
    'ui.seasonNews.roast.quiet.Loyal.2': '城裡清淨，{self}每天巡三趟，主公放心。',
    'ui.seasonNews.roast.quiet.Playful.2': '這季沒人鬧事，{self}只好去逗城門口的狗了。',
    'ui.seasonNews.roast.world.Brave.2': '天下英雄都動起來了，{self}的槍不能再閒著！',
    'ui.seasonNews.roast.world.Wise.2': '外頭風雲變色，{self}先替主公盤算三種應對。',
    'ui.seasonNews.roast.world.Loyal.2': '外面的刀光不擾城裡，{self}守著主公的家業。',
    'ui.seasonNews.roast.world.Playful.2': '天下大事一籮筐，{self}的瓜子都嗑完了！',
});

/** 先問翻譯表；鍵不存在（或回傳鍵名本身）時用繁中後備（池裡自帶的優先），都沒有回空字串。 */
function textOf(key: string, translate: (key: string) => string, fallback?: string): string {
    const value = translate(key);
    if (value && value !== key) return value;
    return fallback ?? SEASON_NEWS_FALLBACK_ZH_TW[key] ?? '';
}

// ── 三國小報頭條／吐槽池（data/season-gazette-pool.json，PROG-2-gazette 1226）────────

const SEASON_NAMES: readonly string[] = ['春', '夏', '秋', '冬'];
/** 打贏的季用這一類（勝敗依實際結果篩，見 pickGazettePair） */
const BATTLE_CATEGORY = '戰績';
/** 打輸的季專用（12 對，自嘲、不喪氣） */
const DEFEAT_CATEGORY = '敗仗';
/** 洗牌種子固定：同一份資料永遠洗成同一順序，重看同一期一樣 */
const GAZETTE_SHUFFLE_SEED = 1226;

export interface SeasonGazetteEntry {
    /** i18n 鍵：ui.seasonNews.gazette.h.<id> 或 ui.seasonNews.gazette.q.<id> */
    key: string;
    /** 繁中後備（翻譯表缺鍵時用） */
    fallback: string;
    /** 戰績條目才有：win＝只在打贏時出；any＝勝敗皆可（打輸時只能出 any） */
    outcome?: 'win' | 'any';
}

/** 一則頭條配一則吐槽（同一季、同一對） */
export interface SeasonGazettePair {
    headline: SeasonGazetteEntry;
    quip: SeasonGazetteEntry;
}

/** 依季分對（春夏秋冬必有；戰績＝打過仗的季，可選）；池內已依固定種子洗牌 */
export interface SeasonGazettePool {
    pairs: Readonly<Record<string, readonly SeasonGazettePair[]>>;
}

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
    const out = items.slice();
    const rand = mulberry32(seed);
    for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
    }
    return out;
}

/** 解析池檔（頭條用 pair 指向吐槽）；缺春夏秋冬任一季的對、格式壞掉就回傳 null，呼叫端退回舊的固定句。永不拋例外。 */
export function parseSeasonGazettePool(raw: unknown): SeasonGazettePool | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as { headlines?: unknown; quips?: unknown };
    if (!Array.isArray(src.headlines) || !Array.isArray(src.quips)) return null;
    type Row = { id?: unknown; category?: unknown; key?: unknown; zhTW?: unknown; outcome?: unknown; pair?: unknown };
    const rowsOf = (list: unknown[]): Row[] => list.filter((item): item is Row => !!item && typeof item === 'object');
    const entryOf = (row: Row): SeasonGazetteEntry | null => {
        if (typeof row.key !== 'string' || typeof row.zhTW !== 'string' || !row.key || !row.zhTW) return null;
        const outcome = row.outcome === 'win' || row.outcome === 'any' ? row.outcome : undefined;
        return { key: row.key, fallback: row.zhTW, ...(outcome ? { outcome } : {}) };
    };
    const quipById = new Map<string, Row>();
    for (const row of rowsOf(src.quips)) if (typeof row.id === 'string') quipById.set(row.id, row);
    const byCategory: Record<string, SeasonGazettePair[]> = {};
    for (const row of rowsOf(src.headlines)) {
        if (typeof row.category !== 'string' || typeof row.pair !== 'string') continue;
        const quipRow = quipById.get(row.pair);
        if (!quipRow || quipRow.category !== row.category) continue;
        const headline = entryOf(row);
        const quip = entryOf(quipRow);
        if (!headline || !quip) continue;
        const bucket = byCategory[row.category] ?? [];
        bucket.push({ headline, quip });
        byCategory[row.category] = bucket;
    }
    const out: Record<string, SeasonGazettePair[]> = {};
    for (let index = 0; index < SEASON_NAMES.length; index += 1) {
        const name = SEASON_NAMES[index];
        const pairs = byCategory[name];
        if (!pairs || pairs.length === 0) return null;
        out[name] = seededShuffle(pairs, GAZETTE_SHUFFLE_SEED + index);
    }
    const battle = byCategory[BATTLE_CATEGORY];
    if (battle && battle.length > 0) out[BATTLE_CATEGORY] = seededShuffle(battle, GAZETTE_SHUFFLE_SEED + SEASON_NAMES.length);
    const defeat = byCategory[DEFEAT_CATEGORY];
    if (defeat && defeat.length > 0) out[DEFEAT_CATEGORY] = seededShuffle(defeat, GAZETTE_SHUFFLE_SEED + SEASON_NAMES.length + 1);
    return { pairs: out };
}

/**
 * 季序輪播（決定性，不加存檔欄位）：第 k＝floor(季數／4) 輪；位置 = (k×stride＋slot) mod 池長。
 * 同一季的三輪是連續的 k，連續 12 期內同一季共 3 輪。頭條 stride＝headlineCount（3）、slot＜3，
 * 連續 9 個位置；吐槽 stride＝1，連續 3 個位置。池長 10 時都不重複；headlineCount 超過 3 要重新檢查。
 */
export function pickGazetteEntry<T>(list: readonly T[], seasonIndex: number, stride: number, slot: number): T | undefined {
    if (list.length === 0) return undefined;
    const cycle = Math.floor(Math.max(0, seasonIndex) / 4);
    return list[(cycle * stride + slot) % list.length];
}

/** 季數（1～4）對應的季名；池裡的分類也用這個名字 */
export function seasonNameOfYear(seasonOfYear: number): string | undefined {
    return SEASON_NAMES[seasonOfYear - 1];
}

/**
 * 一季一對（頭條＋吐槽，成對）：打贏→戰績對（win、any 皆可）；打輸→敗仗對（12 對，不再退季節池）；
 * 沒打仗→當季對。城市事件目前沒有可靠的數據來源，不入輪播。
 */
export function pickGazettePair(
    pool: SeasonGazettePool,
    seasonName: string | undefined,
    seasonIndex: number,
    outcome: 'win' | 'lose' | undefined,
): SeasonGazettePair | undefined {
    const index = Math.max(0, seasonIndex);
    if (outcome === 'win') {
        const battle = pool.pairs[BATTLE_CATEGORY] ?? [];
        if (battle.length > 0) return battle[index % battle.length];
    }
    if (outcome === 'lose') {
        const defeat = pool.pairs[DEFEAT_CATEGORY] ?? [];
        if (defeat.length > 0) return defeat[index % defeat.length];
    }
    return seasonName ? pickGazetteEntry(pool.pairs[seasonName] ?? [], seasonIndex, 1, 0) : undefined;
}

export interface SeasonNewsHeadline {
    /** null＝filler（沒事可報的補行） */
    kind: string | null;
    /** i18n 鍵：ui.seasonNews.item.<kind>、ui.seasonNews.filler.<n> 或 ui.seasonNews.gazette.h.<id> */
    key: string;
    /** 池裡自帶的繁中後備（只有池裡的補行會有） */
    fallback?: string;
    /** 最多 maxNames 位 */
    names: string[];
    /** 超出 maxNames 的人數 */
    more: number;
    /** 已經寫好的整句（天下大事）；有值時不查 key */
    text?: string;
}

export interface SeasonNewsIssue {
    headlines: SeasonNewsHeadline[];
    /** 池裡抽到的吐槽句（有池才有）；有值時取代固定吐槽句 */
    gazetteQuip?: SeasonGazetteEntry;
    /** 吐槽者的武將 id；沒人可用時 null（小報只顯示頭條） */
    roasterId: string | null;
    tone: SeasonNewsTone;
}

export interface SeasonNewsContext {
    /** 換季後的 totalSeasonsElapsed，用來輪流挑 filler */
    seasonIndex: number;
    /** 吐槽者候選（主將優先、其次名冊）；事實裡的相關武將仍在名冊時優先用事實裡的人 */
    fallbackRoasterIds: readonly string[];
    /** 名冊裡仍在的武將 id，用來確認吐槽者還在 */
    rosterIds: ReadonlySet<string>;
    /** 天下大事的整句（PROG-2-12692）；有的話接在自家頭條後面，不再補「本季沒事」那類補行 */
    worldNews?: readonly string[];
    /** 三國小報頭條／吐槽池；缺就沿用舊的固定補行與吐槽句 */
    gazette?: { pool: SeasonGazettePool; seasonOfYear: number };
}

/** 本季打過仗的結果：有敗場→lose；只有勝場→win；沒打仗→undefined */
function battleOutcomeOf(facts: readonly SeasonNewsFact[]): 'win' | 'lose' | undefined {
    if (facts.some((fact) => fact.kind === 'battle_lose')) return 'lose';
    if (facts.some((fact) => fact.kind === 'battle_win')) return 'win';
    return undefined;
}

/** 挑頭條：priority 高者在前，同分人數多者在前，再以種類排序；不足補 filler */
export function buildSeasonNews(facts: readonly SeasonNewsFact[], rules: Readonly<SeasonNewsRules>, ctx: Readonly<SeasonNewsContext>): SeasonNewsIssue {
    const ranked = facts
        .filter((fact) => fact.kind in rules.kinds && fact.names.length > 0)
        .sort((a, b) => rules.kinds[b.kind].priority - rules.kinds[a.kind].priority
            || b.names.length - a.names.length
            || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0))
        .slice(0, rules.headlineCount);

    const headlines: SeasonNewsHeadline[] = ranked.map((fact) => ({
        kind: fact.kind,
        key: `ui.seasonNews.item.${fact.kind}`,
        names: fact.names.slice(0, rules.maxNames),
        more: Math.max(0, fact.names.length - rules.maxNames),
    }));
    const world = (ctx.worldNews ?? []).filter((line) => line !== '').slice(0, rules.headlineCount);
    for (const text of world) headlines.push({ kind: WORLD_NEWS_KIND, key: '', names: [], more: 0, text });
    // 補行的起點每期前進一個頭條行數，相鄰兩期不會挑到同一批句子（沒有任何亂數，同一季重算結果不變）
    const fillerStart = (Math.max(0, ctx.seasonIndex) * rules.headlineCount) % rules.fillerCount;
    const seasonName = ctx.gazette ? seasonNameOfYear(ctx.gazette.seasonOfYear) : undefined;
    const outcome = battleOutcomeOf(facts);
    // 有非戰績的真實新聞（成親、受傷、世界大事等）時不插池：吐槽也保留原本依語氣選的句子
    const newsBlocks = world.length > 0 || ranked.some((fact) => fact.kind !== 'battle_win' && fact.kind !== 'battle_lose');
    // 一季一對（頭條＋吐槽）：占第一個補行位；其餘補行仍為固定句
    const pair = ctx.gazette && !newsBlocks ? pickGazettePair(ctx.gazette.pool, seasonName, ctx.seasonIndex, outcome) : undefined;
    const gazetteHead = pair?.headline;
    let gazetteUsed = false;
    let fixedIndex = 0;
    for (; world.length === 0 && headlines.length < rules.headlineCount; ) {
        if (gazetteHead && !gazetteUsed) {
            gazetteUsed = true;
            headlines.push({ kind: null, key: gazetteHead.key, fallback: gazetteHead.fallback, names: [], more: 0 });
            continue;
        }
        const i = fixedIndex;
        fixedIndex += 1;
        headlines.push({
            kind: null,
            key: `ui.seasonNews.filler.${((fillerStart + i) % rules.fillerCount) + 1}`,
            names: [],
            more: 0,
        });
    }

    const top = ranked[0];
    const fromFact = top?.ids.find((id) => ctx.rosterIds.has(id));
    const roasterId = fromFact ?? ctx.fallbackRoasterIds.find((id) => ctx.rosterIds.has(id)) ?? null;
    const gazetteQuip = pair?.quip;
    return {
        headlines,
        roasterId,
        tone: top ? rules.kinds[top.kind].tone : world.length > 0 ? 'world' : 'quiet',
        ...(gazetteQuip !== undefined ? { gazetteQuip } : {}),
    };
}

/** 一行頭條的最終文字：名字以「、」串接，超出人數接 ui.seasonNews.etc */
export function formatSeasonNewsHeadline(headline: Readonly<SeasonNewsHeadline>, t: (key: string, ...args: string[]) => string): string {
    if (headline.text) return headline.text;
    if (headline.kind === null) return textOf(headline.key, t, headline.fallback);
    const joined = headline.names.join('、') + (headline.more > 0 ? t('ui.seasonNews.etc', String(headline.more)) : '');
    return t(headline.key, joined, String(headline.names.length + headline.more));
}

export const SEASON_NEWS_TYPES: readonly GeneralPersonalityType[] = ['Brave', 'Wise', 'Loyal', 'Playful'];

/** variant 1＝原本的吐槽句（鍵不帶後綴）；2 起為同一語氣×性格的另一句 */
export function seasonNewsRoastKey(tone: SeasonNewsTone, type: GeneralPersonalityType, variant = 1): string {
    return variant <= 1 ? `ui.seasonNews.roast.${tone}.${type}` : `ui.seasonNews.roast.${tone}.${type}.${variant}`;
}

/**
 * 吐槽台詞：{self} 走 SpeakerVoice（性別、性格、年齡）；取不到句子回空字串，呼叫端就不畫對話框。
 * 同一語氣×性格有兩句，依季序交替（相鄰兩期不會一字不差）；另一句缺時退回原句。
 */
export function seasonNewsRoastLine(
    tone: SeasonNewsTone,
    profile: Readonly<VoiceProfile>,
    translate: (key: string) => string,
    seasonIndex = 0,
    gazetteQuip?: SeasonGazetteEntry,
): string {
    // 池裡抽到的吐槽句沒有 {self}，直接顯示
    if (gazetteQuip) return textOf(gazetteQuip.key, translate, gazetteQuip.fallback);
    const type = profile.type ?? 'Loyal';
    const variant = (Math.max(0, seasonIndex) % 2) + 1;
    const template = textOf(seasonNewsRoastKey(tone, type, variant), translate)
        || textOf(seasonNewsRoastKey(tone, type, 1), translate);
    if (!template) return '';
    return fillSlots(template, voiceSlots(profile, translate));
}

/** 吐槽者實際講的那句：過 AdultGate；池句不能講就退回同一人的固定句，再不行就不講 */
export function seasonNewsSpokenLine(
    roasterId: string,
    tone: SeasonNewsTone,
    profile: Readonly<VoiceProfile>,
    translate: (key: string) => string,
    seasonIndex = 0,
    gazetteQuip?: SeasonGazetteEntry,
): string {
    for (const quip of gazetteQuip ? [gazetteQuip, undefined] : [undefined]) {
        const line = seasonNewsRoastLine(tone, profile, translate, seasonIndex, quip);
        if (!isLineBlockedFor(roasterId, line)) return line;
    }
    return '';
}
