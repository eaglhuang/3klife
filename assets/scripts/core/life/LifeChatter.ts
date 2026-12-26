/**
 * LifeChatter — 打工／練習做完後，由本人頭上冒一句場景台詞（純邏輯，不依賴 cc）。
 * 一次只有一個焦點：畫面被佔住就先等；說到一半被佔住就收掉。點泡泡跳過。
 */
import { DEFAULT_GENERIC_SCENE_LINES, DEFAULT_SKILL_SCENE_LINES, pickSceneLine, type SceneLineInput } from './LifeSceneLines';

/** 一句停留秒數 */
export const CHATTER_LINE_SEC = 3.5;
/** 等不到空檔就放棄（秒） */
export const CHATTER_PENDING_SEC = 60;

/** 挑一句場景台詞並翻成文字；沒台詞或沒譯文回 null（不露出 key） */
export function sceneLineText(input: SceneLineInput, t: (key: string) => string, rng: () => number): string | null {
    const pick = pickSceneLine(DEFAULT_SKILL_SCENE_LINES, DEFAULT_GENERIC_SCENE_LINES, input, rng);
    if (!pick) return null;
    const text = t(pick.key);
    return text && text !== pick.key ? text : null;
}

export interface LifeChatterHost {
    sceneId(): string;
    /** 沒有卡片、面板、小互動、劇情等其他焦點 */
    clear(): boolean;
    /** 這位武將現在畫面上的小人 id；看不到回 null */
    speakerOf(generalId: string): string | null;
    lineOf(actorId: string, generalId: string): string | null;
    /** 在小人頭上冒一句；畫不出來回 false */
    say(actorId: string, text: string, seconds: number, onTap: () => void): boolean;
    /** 收掉自己冒的泡泡 */
    hush(): void;
}

export class LifeChatter {
    private pending: { generalId: string; sceneId: string; left: number } | null = null;
    private speaking = 0;

    public constructor(private readonly host: LifeChatterHost) {}

    /** 正在說話（其他自動演出先別開始） */
    public get busy(): boolean { return this.speaking > 0; }

    /** 有一句打工／練習台詞在等空檔 */
    public get queued(): boolean { return this.pending !== null; }

    /** 排一句：等畫面空下來才說 */
    public queue(generalId: string, sceneId: string): void {
        this.pending = { generalId, sceneId, left: CHATTER_PENDING_SEC };
    }

    public stop(): void {
        this.pending = null;
        this.end();
    }

    public tick(dt: number): void {
        if (this.speaking > 0) {
            this.speaking -= dt;
            if (this.speaking <= 0 || !this.host.clear()) this.end();
            return;
        }
        const p = this.pending;
        if (!p) return;
        p.left -= dt;
        if (p.left <= 0 || p.sceneId !== this.host.sceneId()) { this.pending = null; return; }
        if (!this.host.clear()) return;
        this.pending = null;
        const actorId = this.host.speakerOf(p.generalId);
        const text = actorId ? this.host.lineOf(actorId, p.generalId) : null;
        if (actorId && text && this.host.say(actorId, text, CHATTER_LINE_SEC, () => this.stop())) this.speaking = CHATTER_LINE_SEC;
    }

    private end(): void {
        this.speaking = 0;
        this.host.hush();
    }
}
