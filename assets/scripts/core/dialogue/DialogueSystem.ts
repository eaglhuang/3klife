// @spec-source → 武將台詞系統（PROG-2-9964）
/**
 * DialogueSystem — 武將台詞 v2 的組裝點：規則檔、友誼事件記錄、請求器、友誼事件反應。
 * ServiceLoader 建立一份（services().dialogue）；各觸發點（頭像點擊、大廳點武將、友誼事件）都從這裡取。
 */
import { isLineBlockedFor } from '../systems/AdultGate';
import { isNpcLineBlocked, teaLineFor } from '../systems/AdultGate';
import type { EventSystem } from '../systems/EventSystem';
import type { NpcDialogueService } from '../services/NpcDialogueService';
import type { GameSession } from '../managers/GameSession';
import { GAME_SESSION_EVENTS } from '../managers/GameSession';
import { FriendshipService } from '../services/FriendshipService';
import type { FriendshipActionAppliedPayload } from '../systems/FriendshipActionEngine';
import { DialogueEventLog, normalizeDialogueRules, type DialogueRulesConfig } from './DialogueContextBuilder';
import { DialogueRequester } from './DialogueRequester';
import { DialogueReactionHub } from './DialogueReactionHub';
import type { NpcDialogueRecord } from './NpcDialogueCache';
import { createGameDialogueStateSource } from './GameDialogueStateSource';
import genericLifeSkillLines from '../../../resources/data/life-skill-lines-generic.json';
import { LifeSkillLineService } from './LifeSkillLineService';
import type { GenericLifeSkillLines } from './LifeSkillLineService';
import { createResourcesLifeSkillLineLoader } from './LifeSkillLineLoader';
import { LobbyLineService } from './LobbyLineService';
import { PairDialogueService } from './PairDialogueService';
import { FestiveLineService } from './FestiveLineService';
import { GiftReactionService } from './GiftReactionService';
import { RecruitLineService } from './RecruitLineService';
import { AffinityLineService, type AffinityStageTable } from './AffinityLineService';
import { PasserbyLineService } from './PasserbyLineService';
import { ShopkeeperGeneralLines } from './ShopkeeperLines';
import affinityStageConfig from '../../../resources/data/affinity-line-stages.json';

/** 送完禮過多久沒再送，就把送禮台詞檔全部釋放 */
const GIFT_LINES_IDLE_MS = 30_000;

export class DialogueSystem {
    private _rules: DialogueRulesConfig | null = null;
    private _requester: DialogueRequester | null = null;
    private _unsubscribe: (() => void) | null = null;
    private _unsubscribeGift: (() => void) | null = null;
    /** 最近一次收禮的武將：送禮台詞只載入他的個人檔 */
    private _giftReceiver: string | null = null;
    private _giftIdleTimer: ReturnType<typeof setTimeout> | null = null;
    private _lifeSkillLines: LifeSkillLineService | null = null;
    private _lobbyLines: LobbyLineService | null = null;
    private _pairDialogues: PairDialogueService | null = null;
    private _festiveLines: FestiveLineService | null = null;
    private _giftReactions: GiftReactionService | null = null;
    private _recruitLines: RecruitLineService | null = null;
    private _affinityLines: AffinityLineService | null = null;
    public readonly log = new DialogueEventLog();

    /** 載入規則檔（data/dialogue-mood-rules.json 原始內容）；壞資料視為未載入，之後的請求一律不送 */
    public setRules(raw: unknown): void {
        this._rules = normalizeDialogueRules(raw);
    }

    public get rules(): DialogueRulesConfig | null {
        return this._rules;
    }

    /**
     * 生活技能練習台詞來源（PROG-2-11199）：第一次取用時才建立，台詞檔依技能懶載入、離開即釋放。
     * locale 由呼叫端提供目前語系（通常是 services().i18n.currentLocale），整個遊戲共用同一份。
     */
    public lifeSkillLineSource(locale: () => string): LifeSkillLineService {
        if (!this._lifeSkillLines) {
            this._lifeSkillLines = new LifeSkillLineService({
                loader: createResourcesLifeSkillLineLoader(),
                generic: genericLifeSkillLines as unknown as GenericLifeSkillLines,
                locale,
            });
        }
        return this._lifeSkillLines;
    }

    /** 尚未 setup 時為 null（呼叫端要容許沒有台詞系統） */
    public get requester(): DialogueRequester | null {
        return this._requester;
    }

    public setup(event: EventSystem, session: GameSession, npcDialogue: NpcDialogueService, saveId: () => string, toast: (generalId: string, text: string) => void): void {
        if (this._requester) return;
        const source = createGameDialogueStateSource(session, () => FriendshipService.getInstance(), this.log);
        this._requester = new DialogueRequester({ port: npcDialogue, source, rules: () => this._rules, nowMs: () => Date.now(), saveId });
        const hub = new DialogueReactionHub({
            requester: this._requester, rules: () => this._rules, log: this.log,
            season: () => session.gameTime.totalSeasonsElapsed, nowMs: () => Date.now(),
            show: (generalId, text) => toast(generalId, text),
        });
        this._unsubscribe = event.on<FriendshipActionAppliedPayload>(GAME_SESSION_EVENTS.FriendshipActionApplied, (payload) => { void hub.onFriendshipApplied(payload); });
        this._unsubscribeGift = event.on<{ generalId: string }>(GAME_SESSION_EVENTS.LifeWorkGifted, (payload) => {
            this._giftReceiver = payload.generalId;
            if (this._giftIdleTimer) clearTimeout(this._giftIdleTimer);
            this._giftIdleTimer = setTimeout(() => { this._giftIdleTimer = null; this._giftReactions?.releaseAll(); }, GIFT_LINES_IDLE_MS);
        });
    }

    /** 本機快取裡目前情境（心情、好感、天下大勢都吻合）的一句；沒有或參數推不齊回 null。不送請求。 */
    public cachedLine(generalId: string, contextKey: string, scene?: string): NpcDialogueRecord | null {
        const text = this._requester?.peek({ generalId, contextKey, ...(scene ? { scene } : {}) });
        // 年齡閘：伺服器補的句子也要過（未成年不講酒、曖昧、婚嫁）
        if (!text || isLineBlockedFor(generalId, text)) return null;
        return { kind: 'DISPOSABLE_CACHE', generalId, text, evidenceRefs: [], fallbackUsed: false, provider: 'dialogue-v2', model: null, cachedAtMs: Date.now() };
    }

    /**
     * 任務派出／返回的台詞（PROG-2-9966）：本機快取有就立即回；沒有才問中台，最多等 timeoutMs。
     * 中台不通、參數推不齊、逾時一律回 null，由呼叫端靜默退回本機預設台詞。
     */
    public async missionLine(generalId: string, contextKey: string, timeoutMs: number, scene = 'lobby'): Promise<string | null> {
        const requester = this._requester;
        if (!requester) return null;
        const input = { generalId, contextKey, scene };
        try {
            const cached = requester.peek(input);
            if (cached) return isLineBlockedFor(generalId, cached) ? null : cached;
            let timer: ReturnType<typeof setTimeout> | undefined;
            const result = await Promise.race([
                requester.fetch(input),
                new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
            ]).finally(() => { if (timer) clearTimeout(timer); });
            const text = result && result.kind === 'line' ? result.text.trim() : '';
            return text && !isLineBlockedFor(generalId, text) ? text : null;
        } catch {
            return null;
        }
    }

    /** 背景向中台補句（快取已滿或參數不齊時什麼都不做），供「下次點擊才用」的觸發點 */
    /**
     * 大廳武將小人情境台詞來源（PROG-2-11230）：greet／idle／happy／tired／gift_thanks，情境檔第一次需要才載入。
     * locale 同 lifeSkillLineSource，由呼叫端提供目前語系。
     */
    public lobbyLineSource(locale: () => string): LobbyLineService {
        if (!this._lobbyLines) {
            this._lobbyLines = new LobbyLineService({
                loader: createResourcesLifeSkillLineLoader(),
                locale,
            });
        }
        return this._lobbyLines;
    }

    /**
     * 換季與節慶當天的應景台詞（PROG-2-11273）：時間取本機日期，應景日才會讀檔；非應景日 pick 回 null。
     */
    public festiveLineSource(locale: () => string): FestiveLineService {
        if (!this._festiveLines) {
            this._festiveLines = new FestiveLineService({
                loader: createResourcesLifeSkillLineLoader(),
                locale,
                now: () => {
                    const d = new Date();
                    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
                },
            });
        }
        return this._festiveLines;
    }

    /** 送禮反應台詞來源（PROG-2-11273）：依禮物標籤與武將喜好等級取句，標籤檔依需要才載入。 */
    public giftReactionSource(locale: () => string): GiftReactionService {
        if (!this._giftReactions) {
            this._giftReactions = new GiftReactionService({ loader: createResourcesLifeSkillLineLoader(), locale, receiver: () => this._giftReceiver });
        }
        return this._giftReactions;
    }

    /**
     * 招募／升星／初見／外派情境台詞來源（PROG-2-11247）：recruit_intro／star_up／first_meet_protagonist／farewell_short，
     * 情境檔第一次需要才載入。locale 同 lobbyLineSource，由呼叫端提供目前語系。
     */
    public recruitLineSource(locale: () => string): RecruitLineService {
        if (!this._recruitLines) {
            this._recruitLines = new RecruitLineService({
                loader: createResourcesLifeSkillLineLoader(),
                locale,
            });
        }
        return this._recruitLines;
    }

    /**
     * 好感段台詞來源（PROG-2-11236）：greet／request／thanks 依友誼段表選段，任務完成／失敗共用同一份服務。
     * 段門檻來自 data/affinity-line-stages.json；locale 同上。
     */
    public affinityLineSource(locale: () => string): AffinityLineService {
        if (!this._affinityLines) {
            this._affinityLines = new AffinityLineService({
                loader: createResourcesLifeSkillLineLoader(),
                locale,
                stages: (affinityStageConfig as unknown as { stages: AffinityStageTable }).stages,
            });
        }
        return this._affinityLines;
    }

    /** 市井大街路人台詞（PROG-2-12457）：進大街才開、按職業載入，離開由呼叫端 close。每次呼叫都是新的一份。 */
    public passerbyLineSource(locale: () => string, limits: { maxLoaded: number; recentLimit: number }): PasserbyLineService {
        return new PasserbyLineService({ loader: createResourcesLifeSkillLineLoader(), locale, blocked: isNpcLineBlocked, substitute: teaLineFor, ...limits });
    }

    /** 進店店主對武將說的句（12/17 店主檔）：每次呼叫都是新的一份。 */
    public shopkeeperGeneralLineSource(): ShopkeeperGeneralLines {
        return new ShopkeeperGeneralLines({
            loader: createResourcesLifeSkillLineLoader(),
            blocked: (text, generalId) => isNpcLineBlocked(text, undefined, generalId),
        });
    }

    public prefetch(generalId: string, contextKey: string, scene?: string): void {
        this._requester?.prefetch({ generalId, contextKey, ...(scene ? { scene } : {}) });
    }

    /**
     * 同僚／對手閒聊來源（PROG-2-11283）：兩位武將之間的一來一往，語系檔第一次需要才載入。
     * locale 同 lobbyLineSource，由呼叫端提供目前語系。
     */
    public pairDialogueSource(locale: () => string): PairDialogueService {
        if (!this._pairDialogues) {
            this._pairDialogues = new PairDialogueService({
                loader: createResourcesLifeSkillLineLoader(),
                locale,
            });
        }
        return this._pairDialogues;
    }

    public dispose(): void {
        this._lifeSkillLines?.releaseAll();
        this._lifeSkillLines = null;
        this._lobbyLines?.releaseAll();
        this._lobbyLines = null;
        this._pairDialogues?.releaseAll();
        this._pairDialogues = null;
        this._festiveLines?.releaseAll();
        this._festiveLines = null;
        this._giftReactions?.releaseAll();
        this._giftReactions = null;
        this._affinityLines?.releaseAll();
        this._affinityLines = null;
        this._unsubscribe?.();
        this._unsubscribe = null;
        this._unsubscribeGift?.();
        this._unsubscribeGift = null;
        this._giftReceiver = null;
        if (this._giftIdleTimer) clearTimeout(this._giftIdleTimer);
        this._giftIdleTimer = null;
        this._requester = null;
    }
}
