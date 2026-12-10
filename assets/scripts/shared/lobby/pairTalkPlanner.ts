// @spec-source → 同僚／對手閒聊（PROG-2-11283 台詞資料）；大廳相鄰武將觸發（PROG-2-11304）
/**
 * HallPairTalkPlanner — 大廳兩位武將走到相鄰時，偶爾互相說一句（純邏輯，不依賴 cc）。
 *
 * 規則：
 *   - 每隔 checkSec 秒檢查一次（由宿主每幀呼叫 tick(dt)，這裡累計時間）。
 *   - 候選：兩位都在畫面上、距離 ≤ nearDistance（設計像素，腳底點）、且兩人之間有對話資料（hasPair）。
 *   - 同一對冷卻 pairCooldownSec；全場兩次之間至少 globalGapSec。
 *   - 通過後以 chancePerCheck 擲骰；成功才呼叫 talk（宿主負責泡泡）。talk 回 false（例如頭像還沒就緒）就不記冷卻。
 *
 * 機率、距離、冷卻全部由 data/hall-map/hall-wander.json 的 pairTalk 區塊提供，缺欄位用預設值。
 */

export interface HallPairTalkConfig {
    /** 每隔幾秒檢查一次相鄰 */
    checkSec: number;
    /** 每次檢查成功擲出說話的機率（0~1） */
    chancePerCheck: number;
    /** 兩人腳底距離在這之內才算相鄰（設計像素） */
    nearDistance: number;
    /** 同一對兩次之間至少相隔（秒） */
    pairCooldownSec: number;
    /** 全場兩次對話之間至少相隔（秒） */
    globalGapSec: number;
    /** 甲說完後，乙回話的延遲（秒） */
    replyDelaySec: number;
}

export const DEFAULT_HALL_PAIR_TALK: Readonly<HallPairTalkConfig> = {
    checkSec: 4,
    chancePerCheck: 0.35,
    nearDistance: 150,
    pairCooldownSec: 150,
    globalGapSec: 30,
    replyDelaySec: 2.5,
};

/** 解析 hall-wander.json 的 pairTalk 區塊；缺欄位或超出範圍（機率必須在 0~1，秒數與距離必須 ≥ 0）的用預設值。 */
export function parseHallPairTalkConfig(raw: unknown): HallPairTalkConfig {
    const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof HallPairTalkConfig, unknown>>;
    const num = (v: unknown, fallback: number, min: number, max = Number.POSITIVE_INFINITY): number =>
        typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
    return {
        checkSec: num(d.checkSec, DEFAULT_HALL_PAIR_TALK.checkSec, 0.1),
        chancePerCheck: num(d.chancePerCheck, DEFAULT_HALL_PAIR_TALK.chancePerCheck, 0, 1),
        nearDistance: num(d.nearDistance, DEFAULT_HALL_PAIR_TALK.nearDistance, 0),
        pairCooldownSec: num(d.pairCooldownSec, DEFAULT_HALL_PAIR_TALK.pairCooldownSec, 0),
        globalGapSec: num(d.globalGapSec, DEFAULT_HALL_PAIR_TALK.globalGapSec, 0),
        replyDelaySec: num(d.replyDelaySec, DEFAULT_HALL_PAIR_TALK.replyDelaySec, 0),
    };
}

/** 一位在畫面上、可以說話的武將位置（腳底，設計像素） */
export interface PairTalkSpot {
    id: string;
    x: number;
    y: number;
}

export interface PairTalkPlan {
    first: string;
    second: string;
}

export interface HallPairTalkDeps {
    random(): number;
    /** 兩人之間有對話資料（不論順序）；沒有就不觸發 */
    hasPair(a: string, b: string): boolean;
    /** 真的開口（甲說、乙回）；回 false 代表沒說成，不記冷卻 */
    talk(plan: PairTalkPlan): boolean;
}

function pairKey(a: string, b: string): string {
    return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export class HallPairTalkPlanner {
    private _now = 0;
    private _sinceCheck = 0;
    private _lastAnyAt = Number.NEGATIVE_INFINITY;
    private readonly _lastPairAt = new Map<string, number>();

    constructor(
        private readonly _cfg: Readonly<HallPairTalkConfig>,
        private readonly _deps: HallPairTalkDeps,
    ) {}

    /** 模擬時間（秒），測試與冷卻用 */
    get time(): number {
        return this._now;
    }

    /** 每幀呼叫；到檢查時間才真的找相鄰。回傳這次說話的兩人，沒說回 null。 */
    tick(dt: number, spots: readonly PairTalkSpot[]): PairTalkPlan | null {
        if (!(dt > 0)) return null;
        this._now += dt;
        this._sinceCheck += dt;
        if (this._sinceCheck < this._cfg.checkSec) return null;
        this._sinceCheck = 0;
        return this.check(spots);
    }

    private check(spots: readonly PairTalkSpot[]): PairTalkPlan | null {
        const now = this._now;
        if (now - this._lastAnyAt < this._cfg.globalGapSec) return null;
        const candidates = this.nearbyCandidates(spots, now);
        if (candidates.length === 0) return null;
        if (this._deps.random() >= this._cfg.chancePerCheck) return null;
        const pick = candidates[Math.min(candidates.length - 1, Math.floor(this._deps.random() * candidates.length))];
        const swap = this._deps.random() < 0.5;
        const plan: PairTalkPlan = swap ? { first: pick.b, second: pick.a } : { first: pick.a, second: pick.b };
        if (!this._deps.talk(plan)) return null;
        this._lastAnyAt = now;
        this._lastPairAt.set(pairKey(pick.a, pick.b), now);
        return plan;
    }

    /** 相鄰、有對話資料、且不在冷卻中的所有配對（a、b 依輸入順序，保持確定性） */
    private nearbyCandidates(spots: readonly PairTalkSpot[], now: number): Array<{ a: string; b: string }> {
        const out: Array<{ a: string; b: string }> = [];
        const maxSq = this._cfg.nearDistance * this._cfg.nearDistance;
        for (let i = 0; i < spots.length; i++) {
            for (let j = i + 1; j < spots.length; j++) {
                const p = spots[i];
                const q = spots[j];
                if (p.id === q.id) continue;
                const dx = p.x - q.x;
                const dy = p.y - q.y;
                if (dx * dx + dy * dy > maxSq) continue;
                const key = pairKey(p.id, q.id);
                const last = this._lastPairAt.get(key);
                if (last !== undefined && now - last < this._cfg.pairCooldownSec) continue;
                if (!this._deps.hasPair(p.id, q.id)) continue;
                out.push({ a: p.id, b: q.id });
            }
        }
        return out;
    }
}
