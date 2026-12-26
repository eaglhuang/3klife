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
import type { DialogueBuildInput, DialogueRulesConfig, DialogueStateSource } from './DialogueContextBuilder';
import { STREET_TALK_LINES_ZH } from './StreetTalkBundledLines';
import { dialogueCacheKeyOf } from '../../shared/dialogue/DialogueKey';
import { friendshipTierOf } from '../services/FriendshipService';
import { isLineBlockedFor } from '../systems/AdultGate';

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

export interface StreetRelationFacts {
    /** 玩家與此人的交情（−100～100） */
    friendship: number;
    kinship: StreetKinship;
    /** AdultGate：未滿 18 或年齡不明＝false */
    adult: boolean;
}

export interface StreetEnvironment {
    season?: 'spring' | 'summer' | 'autumn' | 'winter';
    period?: 'morning' | 'noon' | 'evening' | 'night';
    /** 場景代號（如 street）；不合代號格式就不送 */
    place?: string;
}

export interface StreetTalkOptions extends StreetEnvironment {
    /** action 為 gift 時：這份禮對他是喜歡／普通／討厭；省略＝普通 */
    giftTaste?: StreetGiftTaste;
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
    if (family || friend) out.push('hug');
    if (friend) out.push('highfive');
    if (relation !== 'stranger') out.push('ask', 'handshake');
    out.push('smile');
    return out;
}

const PLACE_RE = /^[A-Za-z][A-Za-z_-]{0,31}$/;

type Arrived = Extract<DialogueFetchResult, { kind: 'line' }>;

export class StreetTalkService {
    private readonly _requester: DialogueRequester;
    private readonly _meta = new Map<string, NpcDialogueResponse>();
    private readonly _bundledTurn = new Map<string, number>();

    constructor(private readonly _deps: StreetTalkDeps) {
        const nowMs = _deps.nowMs ?? (() => Date.now());
        const port: DialogueRequestPort = {
            requestDialogue: async (request: NpcDialogueRequest) => {
                const response = await _deps.port.requestDialogue(request);
                if (!response.fallbackUsed && (response.text ?? '').trim()) {
                    this._meta.set(dialogueCacheKeyOf(request), response);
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

    /** 畫面先演動作，再等這裡的台詞；動作不在 actionsFor 內會 reject。 */
    public async talk(generalId: string, action: StreetActionId, options: StreetTalkOptions = {}): Promise<StreetTalkResult> {
        const facts = this._deps.relationOf(generalId);
        if (!streetActionsOf(facts).includes(action)) throw new Error(`[StreetTalk] action not available: ${action}`);
        const taste: StreetGiftTaste = options.giftTaste ?? 'normal';
        const common = {
            firstEver: false,
            bondChange: { delta: 0, persisted: false as const },
            emote: action === 'gift' ? GIFT_EMOTE[taste] : EMOTE_OF[action],
        };
        // 未滿 18 只用隨包：中台的年齡過濾上線前，客戶端擋不住新生成的句子
        if (!facts.adult || !(this._deps.remoteEnabled?.() ?? STREET_TALK_REMOTE_DEFAULT)) return { ...common, ...this._bundled(generalId, action, taste) };

        try {
            const input = this._input(generalId, action, facts, taste, options);
            const stored = this._requester.peek(input);
            if (stored && this._usable(generalId, stored)) return { ...common, line: stored, lineKey: null, source: 'cache' };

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
        if (options.season) tags.season = options.season;
        if (options.period) tags.period = options.period;
        if (options.place && PLACE_RE.test(options.place)) tags.place = options.place;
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
