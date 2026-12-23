/**
 * LifeHappening — 生活圈「剛發生的事件」共用格式與事件簿（純 TS，不依賴 cc、不碰存檔）。
 *
 * 誰（actorId）對誰（targetId）、什麼事（kind）、結果（outcome）、時間（season／slotSeq／atSec）。
 * - 這是「已經發生且已結算」的通知：讀的人不可再依 effects 結算一次。
 * - 只存 id 與代號，不存顯示文字；台詞、信件、日誌由讀的人自己組字並走翻譯鍵。
 * - 事件簿只在記憶體，離開場景就清空；要跨場景保存須另外決定存檔欄位。
 */

/** 事件種類。新增種類時加在最後，舊的不改名（其他模組用它判斷） */
export type LifeHappeningKind =
    // 自己的事
    | 'eat' | 'drink' | 'drunk' | 'rest' | 'practice' | 'work' | 'shop' | 'stroll' | 'show_off' | 'mishap'
    // 兩人的事
    | 'chat' | 'befriend' | 'spar' | 'gift' | 'quarrel' | 'banter' | 'brawl' | 'break_up_fight' | 'jealous' | 'reconcile'
    // 人生大事
    | 'sworn' | 'propose' | 'marry' | 'birth'
    // 花私房錢：請客、亂買、被騙（花掉的金放 effects.gold，負數）
    | 'treat' | 'splurge' | 'scammed'
    // 主公插手兩人吵架：extra.choice＝stop（勸架）／watch（看戲）／fan（搧風點火）
    | 'lord_step_in'
    // 告白、絕交（小劇場）；不聽主公指令
    | 'confess' | 'break_up' | 'refuse_order'
    // 借錢不還：actor＝被欠的、target＝欠錢的；只演與記錄，不移動任何錢
    | 'borrow';

/** 結果：順利／搞砸／被拒絕／不分勝負 */
export type LifeHappeningOutcome = 'success' | 'fail' | 'refused' | 'even';

/** 小事約 30 秒一次、大事約 5 分鐘一次 */
export type LifeHappeningWeight = 'small' | 'big';

/** 已經結算完的數值變化，只供顯示與寫信，不可再套用 */
export interface LifeHappeningEffects {
    /** actor 與 target 之間的好感變化 */
    readonly affinity?: number;
    /** actor 個人錢包（economy.personalGold）的金變化：打工工錢為正、花掉為負 */
    readonly gold?: number;
    /** 玩家銀兩的變化（例：主公請客）；不是工錢 */
    readonly silver?: number;
}

export interface LifeHappening {
    /** 本次遊玩內唯一，由事件簿發號 */
    readonly id: string;
    readonly kind: LifeHappeningKind;
    readonly weight: LifeHappeningWeight;
    /** 誰（武將正式 id，不是 lifeId） */
    readonly actorId: string;
    /** 對誰（武將正式 id）；自己的事為 null */
    readonly targetId: string | null;
    readonly outcome: LifeHappeningOutcome;
    /** 在哪個場景（life-scenes.json 的 sceneId，大街為街道 sceneId） */
    readonly sceneId: string;
    /** 絕對季序（LifeClock.absoluteLifeSeason） */
    readonly season: number;
    /** 時段流水號 */
    readonly slotSeq: number;
    /** 進場後經過的真實秒數；只用來排先後與算間隔 */
    readonly atSec: number;
    /** 前因：上一件事的 id；沒有為 null。沿著它可以串出「餓→喝酒→喝多→鬧事→勸架」 */
    readonly causeId: string | null;
    /** 為什麼：原因代號（例 need.hunger、trait.brave、relation.rival），顯示時換成翻譯鍵 */
    readonly reason: string;
    readonly effects: LifeHappeningEffects;
    /** 補充代號（例 { skill: 'cook', jobId: 'tavern_waiter' }）；只放 id 或數字，不放顯示文字 */
    readonly extra: Readonly<Record<string, string | number>>;
}

/** 發事件時要填的欄位；id 由事件簿補，effects／extra／causeId 可省略 */
export type LifeHappeningInput =
    Omit<LifeHappening, 'id' | 'effects' | 'extra' | 'causeId'>
    & Partial<Pick<LifeHappening, 'effects' | 'extra' | 'causeId'>>;

export type LifeHappeningListener = (event: LifeHappening) => void;

/** 事件簿預設最多留幾筆（舊的先丟） */
export const LIFE_HAPPENING_LOG_MAX = 200;

/** 事件簿：發事件、訂閱、查最近發生的事 */
export class LifeHappeningLog {
    private seq = 0;
    private events: LifeHappening[] = [];
    private listeners: LifeHappeningListener[] = [];

    public constructor(
        private readonly max: number = LIFE_HAPPENING_LOG_MAX,
        private readonly onListenerError: (error: unknown) => void = () => undefined,
    ) {}

    /** 記一筆並通知訂閱者。某個訂閱者出錯不影響其他人，也不影響已記下的事件 */
    public emit(input: LifeHappeningInput): LifeHappening {
        const event: LifeHappening = {
            ...input,
            id: `h${++this.seq}`,
            causeId: input.causeId ?? null,
            effects: { ...(input.effects ?? {}) },
            extra: { ...(input.extra ?? {}) },
        };
        this.events.push(event);
        if (this.events.length > this.max) this.events.splice(0, this.events.length - this.max);
        this.listeners.slice().forEach((fn) => {
            try { fn(event); } catch (error) { this.onListenerError(error); }
        });
        return event;
    }

    /** 訂閱新事件；回傳取消訂閱的函式（場景關閉時要呼叫） */
    public subscribe(fn: LifeHappeningListener): () => void {
        this.listeners.push(fn);
        return () => { this.listeners = this.listeners.filter((item) => item !== fn); };
    }

    public get(id: string): LifeHappening | null {
        return this.events.find((e) => e.id === id) ?? null;
    }

    /** 某人最近的事（當事人或對象都算），新的在前 */
    public recentOf(generalId: string, limit = 5): LifeHappening[] {
        return this.pick((e) => e.actorId === generalId || e.targetId === generalId, limit);
    }

    /** 兩人之間最近的事（不分誰先），新的在前 */
    public between(a: string, b: string, limit = 3): LifeHappening[] {
        return this.pick((e) => (e.actorId === a && e.targetId === b) || (e.actorId === b && e.targetId === a), limit);
    }

    /** 從某件事往回找前因，最早的在前；斷鏈（已被丟掉）就到那裡為止 */
    public chainOf(id: string): LifeHappening[] {
        const out: LifeHappening[] = [];
        let cur = this.get(id);
        while (cur && !out.some((e) => e.id === cur!.id)) {
            out.unshift(cur);
            cur = cur.causeId ? this.get(cur.causeId) : null;
        }
        return out;
    }

    /** 清空並取消所有訂閱 */
    public clear(): void {
        this.events = [];
        this.listeners = [];
    }

    private pick(match: (e: LifeHappening) => boolean, limit: number): LifeHappening[] {
        const out: LifeHappening[] = [];
        for (let i = this.events.length - 1; i >= 0 && out.length < limit; i--) {
            if (match(this.events[i])) out.push(this.events[i]);
        }
        return out;
    }
}
