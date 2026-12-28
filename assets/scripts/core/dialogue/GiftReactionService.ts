// @spec-source → 武將台詞系統（PROG-2-9964）；送禮反應台詞（本卡 PROG-2-11273）
/**
 * GiftReactionService — 送禮後武將的反應台詞：8 類禮物（tag_weapon／tag_document／tag_meat／tag_wine／tag_tea／tag_book／tag_music／tag_horse）
 * × 喜好等級（loved／liked／neutral／disliked）。
 *
 * 台詞依「語系 × 禮物標籤」拆成 data/dialogue/gift/<lang>/<tag>.json（武將 id → { relation, lines }），
 * 標籤檔第一次需要才載入。relation 是該武將對此類禮物的喜好等級；未指定等級時用它。
 * 另有「每位武將一檔」的加量句 data/dialogue/gift-general/<lang>/<武將 id>.json（PROG-2-12453；四語系，缺檔退回 zh-TW）：
 *   只載入正在收禮的武將（deps.receiver），換人就釋放上一位；禮物標籤檔也只留最近一類。
 *   標籤檔讀到的是 zh-TW 時與加量句合併挑選；其他語系先用自己的譯句，沒有譯句才顯示加量句。
 *   讀入時過濾 RETIRED_GIFT_LINES 列的句子（唐詩引句不合時代，以句子索引指定，四語索引一致）。
 * 同一武將連續收禮會避開最近說過的句子。
 * 退回順序：目前語系缺檔 → zh-TW；武將沒有句子 → 該等級通用句（data/dialogue/generic/<lang>.json 的 gift 段）；都沒有 → null。
 */
import { isAdultId, isLineBlockedFor } from '../systems/AdultGate';
import type { GeneralPrefs } from '../life/GeneralPrefs';
import type { LobbyLineLoader } from './LobbyLineService';
import { genericDialoguePath, loadLocalizedDialogueFile, pickAvoiding, DIALOGUE_DATA_DIR, type GenericDialogueFile } from './FestiveLineService';

export type GiftTag =
    | 'tag_weapon' | 'tag_document' | 'tag_meat' | 'tag_wine' | 'tag_tea' | 'tag_book' | 'tag_music' | 'tag_horse'
    | 'tag_gambling' | 'tag_poetry' | 'tag_cloth' | 'tag_feather_fan' | 'tag_toy' | 'tag_boat' | 'tag_craft' | 'tag_food' | 'tag_material';
export type GiftLevel = 'loved' | 'liked' | 'neutral' | 'disliked';

/** 八類完整禮物：每位武將四個等級都有句。 */
export const GIFT_TAGS: readonly GiftTag[] = ['tag_weapon', 'tag_document', 'tag_meat', 'tag_wine', 'tag_tea', 'tag_book', 'tag_music', 'tag_horse'];
/**
 * 部分覆蓋的禮物：檔內只寫有喜好（loved/liked）或討厭（disliked）的武將，該武將只有 relation 那一等級的句子；
 * 其餘武將與等級退回通用句。
 */
export const GIFT_TAGS_PARTIAL: readonly GiftTag[] = ['tag_gambling', 'tag_poetry', 'tag_cloth', 'tag_feather_fan', 'tag_toy', 'tag_boat', 'tag_craft', 'tag_food', 'tag_material'];
export const GIFT_LEVELS: readonly GiftLevel[] = ['loved', 'liked', 'neutral', 'disliked'];

export interface GiftEntry { relation: GiftLevel; lines: Record<GiftLevel, string[]> }
export type GiftTagFile = Record<string, GiftEntry>;

/** 武將個人加量檔：禮物標籤 → 等級 → 句子 */
export type GiftGeneralFile = Partial<Record<GiftTag, Partial<Record<GiftLevel, string[]>>>>;

export interface GiftReactionPick { text: string; lineId: string; level: GiftLevel }

export function giftTagPath(locale: string, tag: GiftTag): string {
    return `${DIALOGUE_DATA_DIR}/gift/${locale}/${tag}`;
}

/** 武將加量句檔（依語系；預設繁中，與舊呼叫相容） */
export function giftGeneralPath(generalId: string, locale: string = 'zh-TW'): string {
    return `${DIALOGUE_DATA_DIR}/gift-general/${locale}/${generalId}`;
}

/**
 * 退場句：不合時代的引唐詩句，讀取加量檔時濾掉（四語系句子索引一致）。
 * 只列武將、禮物標籤、等級與該等級陣列內的索引；不寫句子內容。
 */
interface RetiredGiftLine { general: string; tag: GiftTag; level: GiftLevel; index: number }
const RETIRED_GIFT_LINES: readonly RetiredGiftLine[] = [
    { general: 'cao-zhi', tag: 'tag_horse', level: 'liked', index: 1 },
    { general: 'cao-zhi', tag: 'tag_wine', level: 'liked', index: 0 },
];

/** 依 RETIRED_GIFT_LINES 濾掉該武將的退場句；沒有要濾的就原樣回傳。 */
function dropRetiredLines(generalId: string, data: GiftGeneralFile): GiftGeneralFile {
    const hit = RETIRED_GIFT_LINES.filter((r) => r.general === generalId);
    if (hit.length === 0) return data;
    const out: GiftGeneralFile = {};
    (Object.keys(data) as GiftTag[]).forEach((tag) => {
        const byLevel = data[tag];
        if (!byLevel) return;
        const next: Partial<Record<GiftLevel, string[]>> = {};
        (Object.keys(byLevel) as GiftLevel[]).forEach((level) => {
            next[level] = (byLevel[level] ?? []).filter((_, i) => !hit.some((r) => r.tag === tag && r.level === level && r.index === i));
        });
        out[tag] = next;
    });
    return out;
}

/** 每位武將記住最近幾句，挑句時避開 */
const RECENT_LIMIT = 3;

export interface GiftReactionServiceDeps {
    loader: LobbyLineLoader;
    locale: () => string;
    random?: () => number;
    /** 武將喜好表查詢（general-prefs）；查不到回 null，退回標籤檔的 relation。 */
    prefs?: (generalId: string) => GeneralPrefs | null;
    /** 正在收禮的武將；ensureTag 會一併載入他的加量檔。沒給就只用標籤檔。 */
    receiver?: () => string | null;
}

interface Slot { path: string; data: GiftTagFile }

export class GiftReactionService {
    private readonly _tags = new Map<GiftTag, Slot>();
    private readonly _pending = new Map<GiftTag, Promise<boolean>>();
    /** 目前收禮武將的加量檔；data 為 null 代表查過、沒有檔 */
    private _own: { id: string; path: string; data: GiftGeneralFile | null } | null = null;
    private _ownPending: { id: string; job: Promise<void> } | null = null;
    private readonly _recent = new Map<string, string[]>();
    private _generic: { path: string; data: GenericDialogueFile } | null = null;
    private readonly _random: () => number;

    constructor(private readonly _deps: GiftReactionServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保某禮物標籤檔、通用句檔與收禮武將的加量檔已載入（重複呼叫不重讀）。 */
    public async ensureTag(tag: GiftTag): Promise<boolean> {
        const receiver = this._deps.receiver?.() ?? null;
        const [loaded] = await Promise.all([this._ensureTagFile(tag), receiver ? this._ensureGeneral(receiver) : Promise.resolve()]);
        return loaded;
    }

    private _ensureTagFile(tag: GiftTag): Promise<boolean> {
        if (this._tags.has(tag) && this._generic) return Promise.resolve(true);
        const pending = this._pending.get(tag);
        if (pending) return pending;
        const job = this._load(tag).finally(() => { this._pending.delete(tag); });
        this._pending.set(tag, job);
        return job;
    }

    private _ensureGeneral(id: string): Promise<void> {
        if (this._own?.id === id) return Promise.resolve();
        if (this._ownPending?.id === id) return this._ownPending.job;
        const entry = { id, job: Promise.resolve() };
        entry.job = loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), (loc) => giftGeneralPath(id, loc)).then((loaded) => {
            const data = loaded ? dropRetiredLines(id, loaded.data as GiftGeneralFile) : null;
            const path = loaded?.path ?? '';
            // 等檔期間已換人或已全部釋放：這份用不到，直接還回去
            if (this._ownPending !== entry) { if (loaded) this._deps.loader.release(loaded.path); return; }
            this._ownPending = null;
            this._releaseGeneral();
            this._own = { id, path, data };
        });
        this._ownPending = entry;
        return entry.job;
    }

    private _releaseGeneral(): void {
        if (this._own?.data) this._deps.loader.release(this._own.path);
        this._own = null;
    }

    /** 武將對此禮物標籤的喜好等級（檔案中的 relation）；未載入或武將無資料回 null。 */
    public levelOf(generalId: string, tag: GiftTag): GiftLevel | null {
        const p = this._deps.prefs?.(generalId);
        if (p) {
            if (p.likes.includes(tag)) return 'loved';
            if (p.dislikes.includes(tag)) return 'disliked';
        }
        return this._tags.get(tag)?.data[generalId]?.relation ?? null;
    }

    /**
     * 送禮後的反應句。level 未給時用武將的喜好等級；武將沒有句子時退回該等級的通用句。
     * 標籤檔未載入回 null。避開上一句（有第二句可選時）。
     */
    public pick(generalId: string, tag: GiftTag, level?: GiftLevel, lastLineId: string | null = null): GiftReactionPick | null {
        const slot = this._tags.get(tag);
        if (!slot) return null;
        const want: GiftLevel = level ?? this.levelOf(generalId, tag) ?? 'neutral';
        // 未成年（或年齡不明）收到酒或賭具：只講婉拒、怕誤事那組（disliked），不講開喝、邀賭的句子
        const bucket: GiftLevel = (tag === 'tag_wine' || tag === 'tag_gambling') && !isAdultId(generalId) ? 'disliked' : want;
        const translated = slot.data[generalId]?.lines[bucket] ?? [];
        const extra = (this._own?.id === generalId ? this._own.data?.[tag]?.[bucket] : null) ?? [];
        const own = slot.path === giftTagPath('zh-TW', tag) || translated.length === 0 ? [...translated, ...extra] : translated;
        return this._pickFrom(own, generalId, `gift:${tag}:${generalId}:${bucket}`, want, lastLineId)
            ?? this._pickFrom(this._generic?.data.gift?.[bucket] ?? [], generalId, `gift:generic:${bucket}`, want, lastLineId);
    }

    /** 先避開最近說過的幾句；全說過就只避開上一句。 */
    private _pickFrom(lines: readonly string[], generalId: string, prefix: string, level: GiftLevel, lastLineId: string | null): GiftReactionPick | null {
        // 沒過年齡閘的句子清成空字串（保住句序），全空就退回下一層（通用句或不播）
        const source = prefix.startsWith('gift:generic') ? undefined : `gift:${prefix.split(':')[1]}:${prefix.split(':')[3]}`;
        lines = lines.map((text) => (isLineBlockedFor(generalId, text, source) ? '' : text));
        const recent = this._recent.get(generalId) ?? [];
        const last = lastLineId ?? recent[recent.length - 1] ?? null;
        const idOf = (i: number): string => `${prefix}:${i}`;
        const fresh = lines.map((text, i) => (recent.includes(idOf(i)) || idOf(i) === last ? '' : text));
        const hit = pickAvoiding(fresh, null, idOf, this._random) ?? pickAvoiding(lines, last, idOf, this._random);
        if (!hit) return null;
        const lineId = idOf(hit.index);
        this._recent.set(generalId, [...recent, lineId].slice(-RECENT_LIMIT));
        return { text: hit.text, lineId, level };
    }

    /** 釋放已載入的檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        for (const slot of this._tags.values()) this._deps.loader.release(slot.path);
        this._tags.clear();
        if (this._generic) this._deps.loader.release(this._generic.path);
        this._generic = null;
        this._ownPending = null;
        this._releaseGeneral();
    }

    private async _load(tag: GiftTag): Promise<boolean> {
        if (!this._generic) {
            const generic = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), genericDialoguePath);
            if (generic) this._generic = { path: generic.path, data: generic.data as GenericDialogueFile };
        }
        if (this._tags.has(tag)) return true;
        const loaded = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), (loc) => giftTagPath(loc, tag));
        if (loaded) {
            // 標籤檔一份約 140KB，只留最近一類
            for (const slot of this._tags.values()) this._deps.loader.release(slot.path);
            this._tags.clear();
            this._tags.set(tag, { path: loaded.path, data: loaded.data as GiftTagFile });
        }
        return loaded !== null;
    }
}
