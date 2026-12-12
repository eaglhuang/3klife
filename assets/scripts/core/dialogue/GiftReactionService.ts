// @spec-source → 武將台詞系統（PROG-2-9964）；送禮反應台詞（本卡 PROG-2-11273）
/**
 * GiftReactionService — 送禮後武將的反應台詞：8 類禮物（tag_weapon／tag_document／tag_meat／tag_wine／tag_tea／tag_book／tag_music／tag_horse）
 * × 喜好等級（loved／liked／neutral／disliked）。
 *
 * 台詞依「語系 × 禮物標籤」拆成 data/dialogue/gift/<lang>/<tag>.json（武將 id → { relation, lines }），
 * 標籤檔第一次需要才載入。relation 是該武將對此類禮物的喜好等級；未指定等級時用它。
 * 退回順序：目前語系缺檔 → zh-TW；武將沒有句子 → 該等級通用句（data/dialogue/generic/<lang>.json 的 gift 段）；都沒有 → null。
 */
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

export interface GiftReactionPick { text: string; lineId: string; level: GiftLevel }

export function giftTagPath(locale: string, tag: GiftTag): string {
    return `${DIALOGUE_DATA_DIR}/gift/${locale}/${tag}`;
}

export interface GiftReactionServiceDeps {
    loader: LobbyLineLoader;
    locale: () => string;
    random?: () => number;
    /** 武將喜好表查詢（general-prefs）；查不到回 null，退回標籤檔的 relation。 */
    prefs?: (generalId: string) => GeneralPrefs | null;
}

interface Slot { path: string; data: GiftTagFile }

export class GiftReactionService {
    private readonly _tags = new Map<GiftTag, Slot>();
    private readonly _pending = new Map<GiftTag, Promise<boolean>>();
    private _generic: { path: string; data: GenericDialogueFile } | null = null;
    private readonly _random: () => number;

    constructor(private readonly _deps: GiftReactionServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保某禮物標籤檔與通用句檔已載入（重複呼叫不重讀）。 */
    public ensureTag(tag: GiftTag): Promise<boolean> {
        if (this._tags.has(tag) && this._generic) return Promise.resolve(true);
        const pending = this._pending.get(tag);
        if (pending) return pending;
        const job = this._load(tag).finally(() => { this._pending.delete(tag); });
        this._pending.set(tag, job);
        return job;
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
        const own = slot.data[generalId]?.lines[want];
        if (Array.isArray(own)) {
            const hit = pickAvoiding(own, lastLineId, (i) => `gift:${tag}:${generalId}:${want}:${i}`, this._random);
            if (hit) return { text: hit.text, lineId: `gift:${tag}:${generalId}:${want}:${hit.index}`, level: want };
        }
        const generic = this._generic?.data.gift?.[want];
        if (!generic) return null;
        const hit = pickAvoiding(generic, lastLineId, (i) => `gift:generic:${want}:${i}`, this._random);
        return hit ? { text: hit.text, lineId: `gift:generic:${want}:${hit.index}`, level: want } : null;
    }

    /** 釋放已載入的檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        for (const slot of this._tags.values()) this._deps.loader.release(slot.path);
        this._tags.clear();
        if (this._generic) this._deps.loader.release(this._generic.path);
        this._generic = null;
    }

    private async _load(tag: GiftTag): Promise<boolean> {
        if (!this._generic) {
            const generic = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), genericDialoguePath);
            if (generic) this._generic = { path: generic.path, data: generic.data as GenericDialogueFile };
        }
        if (this._tags.has(tag)) return true;
        const loaded = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), (loc) => giftTagPath(loc, tag));
        if (loaded) this._tags.set(tag, { path: loaded.path, data: loaded.data as GiftTagFile });
        return loaded !== null;
    }
}
