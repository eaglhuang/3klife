// @spec-source → 大廳系統規格書 doc_spec_0002 E-5（點武將聊天）；PROG-2-11238（接 PROG-2-11230 情境台詞的觸發點）
/**
 * LobbyAvatarTalkController — 大廳武將「自己開口」的觸發時機（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - tick：每隔一段時間（由大廳排程呼叫）有低機率讓在場一位武將說一句；
 *       心情低落說 tired、心情好說 happy（偶爾），其餘說 idle。
 *   - onGift：送禮成功時說 gift_thanks（同一位短時間內不重複）。
 *   - 頻率保護：全場兩句之間至少間隔 minGapMs；同一位至少間隔 perGeneralGapMs；
 *       大廳被彈窗蓋住、開場進行中等不適合說話的時候一律不說（canTalk）。
 *
 * 心情來源：GameSession.mindMoodOf（EAGER／HIGH／NORMAL／LOW）。名冊目前沒有疲勞欄位，
 * 之後有疲勞值時只要在 deps.isTired 補上即可，不必改這裡的流程。
 * Unity 對照：像一個 NPC 閒聊排程器，Update 裡擲骰子，成功才叫 SpeechBubbleManager.Show。
 */
export type LobbyTalkSituation = 'idle' | 'happy' | 'tired' | 'gift_thanks';
export type LobbyMindMood = 'EAGER' | 'HIGH' | 'NORMAL' | 'LOW';

export interface LobbyAvatarTalkConfig {
    /** 全場兩句之間至少相隔（毫秒） */
    minGapMs: number;
    /** 同一位武將兩句之間至少相隔（毫秒） */
    perGeneralGapMs: number;
    /** 每次 tick 說話的機率（0~1） */
    chancePerTick: number;
    /** 心情好的武將說 happy（否則說 idle）的機率 */
    happyShare: number;
    /** 送禮道謝：同一位至少相隔（毫秒） */
    giftGapMs: number;
}

/** 預設值偏保守：約每 1~2 分鐘才有一句，不洗版 */
export const DEFAULT_LOBBY_AVATAR_TALK_CONFIG: Readonly<LobbyAvatarTalkConfig> = {
    minGapMs: 60_000,
    perGeneralGapMs: 240_000,
    chancePerTick: 0.4,
    happyShare: 0.5,
    giftGapMs: 8_000,
};

export interface LobbyAvatarTalkDeps {
    nowMs(): number;
    random(): number;
    /** 目前在場、點得到的武將 id */
    onStageIds(): readonly string[];
    /** 大廳現在適不適合有人開口（沒被彈窗蓋住、開場結束） */
    canTalk(): boolean;
    mindMoodOf(generalId: string): LobbyMindMood | undefined;
    /** 之後有疲勞值再接；沒給就只看心情 */
    isTired?(generalId: string): boolean;
    /** 真的說一句；回傳 false 代表沒說成（冷卻中、找不到頭像等） */
    talk(generalId: string, situation: LobbyTalkSituation): boolean;
    /** 相鄰兩人互聊（PROG-2-11395）；有說成回 true，計入全場間隔 */
    pairTalk?(): boolean;
}

export class LobbyAvatarTalkController {
    private _lastAnyMs = Number.NEGATIVE_INFINITY;
    private readonly _lastById = new Map<string, number>();
    private readonly _lastGiftById = new Map<string, number>();
    private readonly _config: LobbyAvatarTalkConfig;

    constructor(private readonly _deps: LobbyAvatarTalkDeps, config: Partial<LobbyAvatarTalkConfig> = {}) {
        this._config = { ...DEFAULT_LOBBY_AVATAR_TALK_CONFIG, ...config };
    }

    /** 決定這位武將此刻該說哪一種情境 */
    public situationFor(generalId: string): LobbyTalkSituation {
        const mood = this._deps.mindMoodOf(generalId);
        if (mood === 'LOW' || this._deps.isTired?.(generalId)) return 'tired';
        if ((mood === 'EAGER' || mood === 'HIGH') && this._deps.random() < this._config.happyShare) return 'happy';
        return 'idle';
    }

    /** 由大廳排程定期呼叫；回傳實際說話的武將與情境，沒說回 null */
    public tick(): { generalId: string; situation: LobbyTalkSituation } | null {
        const d = this._deps;
        if (!d.canTalk()) return null;
        const now = d.nowMs();
        if (now - this._lastAnyMs < this._config.minGapMs) return null;
        if (d.pairTalk?.()) {
            this._lastAnyMs = now;
            return null;
        }
        if (d.random() >= this._config.chancePerTick) return null;
        const pool = d.onStageIds().filter((id) => now - (this._lastById.get(id) ?? Number.NEGATIVE_INFINITY) >= this._config.perGeneralGapMs);
        if (pool.length === 0) return null;
        const generalId = pool[Math.min(pool.length - 1, Math.floor(d.random() * pool.length))];
        const situation = this.situationFor(generalId);
        if (!d.talk(generalId, situation)) return null;
        this._lastAnyMs = now;
        this._lastById.set(generalId, now);
        return { generalId, situation };
    }

    /** 送禮成功後呼叫；不受全場間隔限制（玩家剛做的事，要有回應），但同一位短時間內不重複 */
    public onGift(generalId: string): boolean {
        if (!generalId) return false;
        const now = this._deps.nowMs();
        if (now - (this._lastGiftById.get(generalId) ?? Number.NEGATIVE_INFINITY) < this._config.giftGapMs) return false;
        if (!this._deps.talk(generalId, 'gift_thanks')) return false;
        this._lastGiftById.set(generalId, now);
        this._lastAnyMs = now;
        this._lastById.set(generalId, now);
        return true;
    }
}
