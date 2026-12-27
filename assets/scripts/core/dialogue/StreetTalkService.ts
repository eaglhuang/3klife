// @spec-source → 大街環形選單規格（12/26）第二、三、四節
/**
 * StreetTalkService — 大街點人的資料與規則層（純邏輯，不依賴 cc、不碰畫面）。
 *
 * - actionsFor(人)：依關係回現在能做的動作；做不到的不回。
 * - talk(人, 動作)：本機快取 → 中台快取／產生（DialogueRequester）→ 隨包旁白。1.2 秒沒回用隨包，晚到的由請求器存起來。
 * - 中台預設關閉（STREET_TALK_REMOTE_DEFAULT）。
 * - 不送 saveId、記憶原文、玩家名字；參數全部是分類代碼。
 * - 暫定：交情變化一律 0、未落帳；表情是固定對照表。
 */
import type { NpcDialogueLocale, NpcDialogueRequest, NpcDialogueResponse } from '../services/NpcDialogueService';
import { DialogueRequester, type DialogueFetchResult, type DialogueRequestPort } from './DialogueRequester';
import { buildDialogueRequest, type DialogueBuildInput, type DialogueRulesConfig, type DialogueStateSource } from './DialogueContextBuilder';
import { STREET_TALK_LINES_ZH } from './StreetTalkBundledLines';
import { dialogueCacheKeyOf } from '../../shared/dialogue/DialogueKey';
import { friendshipTierOf } from '../services/FriendshipService';
import { isLineBlockedFor } from '../systems/AdultGate';
import type { GiftTag } from './GiftReactionService';

/** 中台開關：預設關，只用隨包台詞（打開與每日上限由使用者決定） */
export const STREET_TALK_REMOTE_DEFAULT = false;
export const STREET_TALK_TIMEOUT_MS = 1200;
export const STREET_TALK_MAX_CHARS = 30;
/** 交惡：沿用既有宿敵門檻（StreetPairMenuModel.rivalThreshold、LifeDuo100Stage、LifeGreetLine 同值） */
export const STREET_TALK_HOSTILE_MAX = -20;

export type StreetActionId =
    | 'talk' | 'gift' | 'greet' | 'smile' | 'handshake' | 'ask' | 'highfive' | 'hug'
    | 'special' | 'patHead' | 'apologize' | 'coldGlare';
export type StreetRelation = 'hostile' | 'stranger' | 'acquaintance' | 'friend' | 'family';
export type StreetKinship = 'spouse' | 'child' | 'sworn' | null;
export type StreetTalkSource = 'cache' | 'remoteCache' | 'generated' | 'bundled';
/** 表情泡泡代號（LifeCityQHeadModel.CityEmote 的子集） */
export type StreetTalkEmote = 'heart' | 'anger' | 'sweat' | 'exclaim' | 'question' | 'music';
export type StreetGiftTaste = 'like' | 'normal' | 'dislike';
export const STREET_RECENT_TAGS = ['quarrel_recent', 'won_together', 'long_absent', 'gift_recent'] as const;
export type StreetRecentTag = typeof STREET_RECENT_TAGS[number];
export const STREET_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export const STREET_PERIODS = ['morning', 'noon', 'evening', 'night'] as const;
/** 地點只收這份清單（自由字串可能夾帶玩家名字）；清單外一律當大街 */
export const STREET_PLACES = ['street', 'market', 'teahouse', 'garden', 'temple', 'gate', 'dock', 'palace', 'home', 'camp'] as const;
export type StreetPlace = typeof STREET_PLACES[number];
/** 未滿 18（或年齡不明）不能送的禮物標籤：酒 */
export const STREET_MINOR_BLOCKED_GIFT_TAGS: readonly GiftTag[] = ['tag_wine'];

export interface StreetGiftInfo {
    /** 禮物標籤（giftLifeWork 的 reactionTag 同一套） */
    tag?: GiftTag | null;
    /** 情愛類信物 */
    romantic?: boolean;
}

export interface StreetRelationFacts {
    /** 玩家與此人的交情（−100～100） */
    friendship: number;
    kinship: StreetKinship;
    /** AdultGate：對方與當家（玩家）都滿 18 才是 true；年齡不明＝false */
    adult: boolean;
}

export interface StreetEnvironment {
    season?: typeof STREET_SEASONS[number];
    period?: typeof STREET_PERIODS[number];
    /** 省略或不在 STREET_PLACES＝street */
    place?: StreetPlace;
}

export interface StreetTalkOptions extends StreetEnvironment {
    /** action 為 gift 時：這份禮對他是喜歡／普通／討厭；省略＝普通 */
    giftTaste?: StreetGiftTaste;
    /** action 為 gift 時：送的是什麼；未成年送酒或情愛類會 reject（畫面先用 canGift 濾掉） */
    gift?: StreetGiftInfo;
    /** 最近互動標籤，最多取 3 個 */
    recentTags?: readonly StreetRecentTag[];
}

export interface StreetBondChange {
    delta: number;
    /** 第一包一律 false：未落帳、不寫存檔 */
    persisted: false;
}

export interface StreetTalkResult {
    line: string;
    /** 隨包台詞的翻譯鍵；快取／中台台詞為 null */
    lineKey: string | null;
    source: StreetTalkSource;
    firstEver: boolean;
    bondChange: StreetBondChange;
    emote: StreetTalkEmote;
}

export interface StreetTalkDeps {
    port: DialogueRequestPort;
    source: DialogueStateSource;
    rules: () => DialogueRulesConfig | null;
    relationOf: (generalId: string) => StreetRelationFacts;
    /** i18n 翻譯；回空字串或原鍵就用 zh-TW 底稿 */
    translate?: (key: string) => string;
    locale?: () => NpcDialogueLocale;
    /** 目前的季節時段地點；talk 的參數優先 */
    environment?: () => StreetEnvironment;
    remoteEnabled?: () => boolean;
    nowMs?: () => number;
    /** 逾時計時器（測試注入）；回傳取消函式 */
    startTimer?: (fire: () => void, ms: number) => () => void;
    /** 逾時之後才到的台詞（已存起來）；firstEver 只有這裡拿得到，之後讀快取一律 false */
    onLateLine?: (generalId: string, action: StreetActionId, line: string, firstEver: boolean) => void;
}

const CONTEXT_OF: Readonly<Record<StreetActionId, string>> = {
    talk: 'daily-chat', ask: 'daily-chat', apologize: 'daily-chat', coldGlare: 'daily-chat', gift: 'gift-received',
    greet: 'greeting', smile: 'greeting', handshake: 'greeting', highfive: 'greeting', hug: 'greeting', special: 'greeting', patHead: 'greeting',
};

const EMOTE_OF: Readonly<Record<StreetActionId, StreetTalkEmote>> = {
    talk: 'music', ask: 'question', greet: 'exclaim', smile: 'music', handshake: 'music', highfive: 'exclaim',
    hug: 'heart', special: 'heart', patHead: 'heart', apologize: 'sweat', coldGlare: 'anger', gift: 'music',
};
const GIFT_EMOTE: Readonly<Record<StreetGiftTaste, StreetTalkEmote>> = { like: 'heart', normal: 'music', dislike: 'sweat' };

export function streetRelationOf(facts: Readonly<StreetRelationFacts>): StreetRelation {
    if (facts.friendship <= STREET_TALK_HOSTILE_MAX) return 'hostile';
    if (facts.kinship) return 'family';
    const tier = friendshipTierOf(facts.friendship);
    if (tier === 'stranger') return 'stranger';
    return tier === 'acquaintance' ? 'acquaintance' : 'friend';
}

/** 能做的動作，依顯示優先序排好（固定三顆在前，越專屬的越前面） */
export function streetActionsOf(facts: Readonly<StreetRelationFacts>): StreetActionId[] {
    const relation = streetRelationOf(facts);
    if (relation === 'hostile') return ['apologize', 'coldGlare', 'gift'];
    const out: StreetActionId[] = ['talk', 'gift', 'greet'];
    const family = relation === 'family';
    const tier = friendshipTierOf(facts.friendship);
    const friend = tier !== 'stranger' && tier !== 'acquaintance';
    if (facts.kinship === 'child') out.push('patHead');
    // 夫妻的專屬動作屬情愛類：未滿 18 不出
    if (facts.kinship === 'sworn' || (facts.kinship === 'spouse' && facts.adult)) out.push('special');
    // 擁抱：雙方成年才出；和自己孩子是家人間的安撫，照舊
    if ((family || friend) && (facts.adult || facts.kinship === 'child')) out.push('hug');
    if (friend) out.push('highfive');
    if (relation !== 'stranger') out.push('ask', 'handshake');
    out.push('smile');
    return out;
}

/** 這份禮能不能送這個人（禮物列用它過濾） */
export function streetGiftAllowed(facts: Readonly<StreetRelationFacts>, gift: Readonly<StreetGiftInfo> | undefined): boolean {
    if (facts.adult) return true;
    // 未滿 18：不知道送什麼（沒給 gift 或沒給 tag；無標籤要明寫 null）就不放行
    if (!gift || gift.tag === undefined || gift.romantic) return false;
    return !(gift.tag && STREET_MINOR_BLOCKED_GIFT_TAGS.includes(gift.tag));
}

/** 值在清單內才回傳：送出內容只能是分類代碼 */
function oneOf<T extends string>(list: readonly T[], value: unknown): T | undefined {
    return list.find((v) => v === value);
}

type Arrived = Extract<DialogueFetchResult, { kind: 'line' }>;

export class StreetTalkService {
    private readonly _requester: DialogueRequester;
    private readonly _meta = new Map<string, NpcDialogueResponse>();
    /** 回來的句子不可用（太長、被擋）的快取鍵：同參數不再送（只在記憶體） */
    private readonly _rejected = new Set<string>();
    private readonly _bundledTurn = new Map<string, number>();

    constructor(private readonly _deps: StreetTalkDeps) {
        const nowMs = _deps.nowMs ?? (() => Date.now());
        const port: DialogueRequestPort = {
            requestDialogue: async (request: NpcDialogueRequest) => {
                const response = await _deps.port.requestDialogue(request);
                const text = (response.text ?? '').trim();
                if (!response.fallbackUsed && text) {
                    const key = dialogueCacheKeyOf(request);
                    this._meta.set(key, response);
                    if (!this._usable(request.generalId, text)) this._rejected.add(key);
                }
                return response;
            },
            isOffline: () => !!_deps.port.isOffline?.(),
        };
        // 自己一個請求器：刻意不給 saveId，快取鍵維持 global、不送帳號資料
        this._requester = new DialogueRequester({ port, source: _deps.source, rules: _deps.rules, nowMs });
    }

    public relationFor(generalId: string): StreetRelation {
        return streetRelationOf(this._deps.relationOf(generalId));
    }

    public actionsFor(generalId: string): StreetActionId[] {
        return streetActionsOf(this._deps.relationOf(generalId));
    }

    public canGift(generalId: string, gift: StreetGiftInfo): boolean {
        return streetGiftAllowed(this._deps.relationOf(generalId), gift);
    }

    /** 畫面先演動作，再等這裡的台詞；動作不在 actionsFor 內會 reject。 */
    public async talk(generalId: string, action: StreetActionId, options: StreetTalkOptions = {}): Promise<StreetTalkResult> {
        const facts = this._deps.relationOf(generalId);
        if (!streetActionsOf(facts).includes(action)) throw new Error(`[StreetTalk] action not available: ${action}`);
        if (action === 'gift' && !streetGiftAllowed(facts, options.gift)) throw new Error('[StreetTalk] gift not allowed for minor');
        const taste: StreetGiftTaste = oneOf(['like', 'normal', 'dislike'] as const, options.giftTaste) ?? 'normal';
        const common = {
            firstEver: false,
            bondChange: { delta: 0, persisted: false as const },
            emote: action === 'gift' ? GIFT_EMOTE[taste] : EMOTE_OF[action],
        };
        // 未滿 18 只用隨包：中台的年齡過濾上線前，客戶端擋不住新生成的句子
        if (!facts.adult) return { ...common, ...this._bundled(generalId, action, taste) };

        try {
            const input = this._input(generalId, action, facts, taste, options);
            const stored = this._requester.peek(input);
            // 手機快取不受中台開關影響（關掉或到每日上限時照樣用）
            if (stored && this._usable(generalId, stored)) return { ...common, line: stored, lineKey: null, source: 'cache' };
            if (!(this._deps.remoteEnabled?.() ?? STREET_TALK_REMOTE_DEFAULT)) return { ...common, ...this._bundled(generalId, action, taste) };

            const built = buildDialogueRequest(input, this._deps.source, this._deps.rules());
            if (built.ok && this._rejected.has(built.cacheKey)) return { ...common, ...this._bundled(generalId, action, taste) };

            const pending = this._requester.fetch(input);
            const arrived = await this._withTimeout(pending);
            if (arrived === 'timeout') {
                void pending.then((late) => {
                    if (late.kind !== 'line' || !this._usable(generalId, late.text)) return;
                    const meta = this._takeMeta(late.cacheKey);
                    this._deps.onLateLine?.(generalId, action, late.text, !late.fromCache && !meta?.cacheHit && meta?.firstEver === true);
                }).catch(() => undefined);
            } else if (arrived && this._usable(generalId, arrived.text)) {
                const meta = this._takeMeta(arrived.cacheKey);
                const source: StreetTalkSource = arrived.fromCache ? 'cache' : meta?.cacheHit ? 'remoteCache' : 'generated';
                return { ...common, line: arrived.text, lineKey: null, source, firstEver: source === 'generated' && meta?.firstEver === true };
            }
        } catch (error) {
            console.warn('[StreetTalk] 取台詞失敗，改用隨包', error);
        }
        return { ...common, ...this._bundled(generalId, action, taste) };
    }

    private _takeMeta(cacheKey: string): NpcDialogueResponse | undefined {
        const meta = this._meta.get(cacheKey);
        this._meta.delete(cacheKey);
        return meta;
    }

    private _usable(generalId: string, line: string): boolean {
        const locale = this._deps.locale?.() ?? 'zh-TW';
        // 中文、日文超過 30 字不用（請求的字數分級是 40，這裡把關）
        if (/^(zh|ja)/.test(locale) && [...line].length > STREET_TALK_MAX_CHARS) return false;
        return !isLineBlockedFor(generalId, line);
    }

    private _input(generalId: string, action: StreetActionId, facts: StreetRelationFacts, taste: StreetGiftTaste, options: StreetTalkOptions): DialogueBuildInput {
        const tags: Record<string, string | string[]> = {
            action,
            relation: streetRelationOf(facts),
            ageBand: facts.adult ? 'adult' : 'minor',
        };
        if (facts.kinship) tags.kinship = facts.kinship;
        if (action === 'gift') tags.giftTaste = taste;
        const recent = STREET_RECENT_TAGS.filter((t) => options.recentTags?.includes(t)).slice(0, 3);
        if (recent.length) tags.memoryTags = [...recent];
        const env = this._deps.environment?.() ?? {};
        const season = oneOf(STREET_SEASONS, options.season ?? env.season);
        const period = oneOf(STREET_PERIODS, options.period ?? env.period);
        if (season) tags.season = season;
        if (period) tags.period = period;
        tags.place = oneOf(STREET_PLACES, options.place ?? env.place) ?? 'street';
        const locale = this._deps.locale?.();
        return { generalId, contextKey: CONTEXT_OF[action], maxChars: STREET_TALK_MAX_CHARS, interactionTags: tags, ...(locale ? { locale } : {}) };
    }

    /** 回傳中台結果；失敗回 null；超過 1.2 秒回 'timeout' */
    private _withTimeout(pending: Promise<DialogueFetchResult>): Promise<Arrived | null | 'timeout'> {
        const startTimer = this._deps.startTimer ?? ((fire: () => void, ms: number) => {
            const handle = setTimeout(fire, ms);
            return () => clearTimeout(handle);
        });
        return new Promise((resolve) => {
            const cancel = startTimer(() => resolve('timeout'), STREET_TALK_TIMEOUT_MS);
            pending.then(
                (r) => { cancel(); resolve(r.kind === 'line' ? r : null); },
                () => { cancel(); resolve(null); },
            );
        });
    }

    private _bundled(generalId: string, action: StreetActionId, taste: StreetGiftTaste): Pick<StreetTalkResult, 'line' | 'lineKey' | 'source'> {
        const group = action === 'gift' ? `gift_${taste}` : action.toLowerCase();
        const prefix = `life.street_talk.line.${group}.`;
        const keys = Object.keys(STREET_TALK_LINES_ZH).filter((k) => k.startsWith(prefix));
        const turnKey = `${generalId}|${group}`;
        const turn = this._bundledTurn.get(turnKey) ?? 0;
        this._bundledTurn.set(turnKey, turn + 1);
        const lineKey = keys[turn % keys.length];
        const translated = this._deps.translate?.(lineKey);
        const line = translated && translated !== lineKey ? translated : STREET_TALK_LINES_ZH[lineKey];
        return { line, lineKey, source: 'bundled' };
    }
}
