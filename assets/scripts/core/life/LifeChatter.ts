/**
 * LifeChatter — 生活圈頭上冒泡的挑句與節奏（純邏輯，不依賴 cc）：
 * 打工／練習做完後本人說一句場景台詞；同店兩人偶爾一句一句閒聊。
 * 一次只有一個焦點：畫面被佔住就先等；說到一半被佔住就收掉。點泡泡跳過。
 */
import type { PairDialoguePick } from '../dialogue/PairDialogueService';
import { DEFAULT_GENERIC_SCENE_LINES, DEFAULT_SKILL_SCENE_LINES, pickSceneLine, type SceneLineInput } from './LifeSceneLines';

/** 一句停留秒數 */
export const CHATTER_LINE_SEC = 3.5;
/** 長句多停一下，最多這麼久 */
export const CHATTER_LINE_MAX_SEC = 7;
/** 等不到空檔就放棄（秒） */
export const CHATTER_PENDING_SEC = 60;
/** 進店後第一段閒聊、兩段之間、這次沒得聊之後再試（秒，只算畫面空著的時間） */
export const PAIR_FIRST_SEC = 8;
export const PAIR_GAP_SEC = 45;
export const PAIR_RETRY_SEC = 5;

export interface ChatterLine { actorId: string; text: string }

export function chatterLineSeconds(text: string): number {
    return Math.max(CHATTER_LINE_SEC, Math.min(CHATTER_LINE_MAX_SEC, text.length * 0.08));
}

/** pair-dialogues 語系檔外層包著 data；取出內層給 PairDialogueService */
export function unwrapPairFile(raw: unknown): unknown {
    const data = (raw as { data?: unknown } | null)?.data;
    return data ?? raw;
}

export interface ChatterPairSource {
    hasPair(x: string, y: string): boolean;
    pick(x: string, y: string, lastLineId: string | null): PairDialoguePick | null;
}

/** 從在場的人裡挑一對有對話的，回兩句（依說話順序）；沒有回 null */
export function pickPairLines(
    people: readonly { actorId: string; realId: string }[], source: ChatterPairSource, rng: () => number, lastLineId: string | null,
): { lines: ChatterLine[]; lineId: string } | null {
    const pairs: [number, number][] = [];
    for (let i = 0; i < people.length; i++) {
        for (let j = i + 1; j < people.length; j++) {
            if (source.hasPair(people[i].realId, people[j].realId)) pairs.push([i, j]);
        }
    }
    if (pairs.length === 0) return null;
    const [i, j] = pairs[Math.min(pairs.length - 1, Math.floor(rng() * pairs.length))];
    const pick = source.pick(people[i].realId, people[j].realId, lastLineId);
    if (!pick) return null;
    const firstIsI = pick.first === people[i].realId;
    const first = people[firstIsI ? i : j].actorId;
    const second = people[firstIsI ? j : i].actorId;
    return { lines: [{ actorId: first, text: pick.text }, { actorId: second, text: pick.reply }], lineId: pick.lineId };
}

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
    /** 店裡現在有兩人以上可以聊 */
    pairReady(): boolean;
    /** 一段兩人閒聊；語系檔還沒好或沒有可聊的人回 null */
    pairLines(): ChatterLine[] | null;
}

export class LifeChatter {
    private pending: { generalId: string; sceneId: string; left: number } | null = null;
    private speaking = 0;
    private rest: ChatterLine[] = [];
    private sceneId = '';
    private pairWait = PAIR_FIRST_SEC;

    public constructor(private readonly host: LifeChatterHost) {}

    /** 正在說話（其他自動演出先別開始） */
    public get busy(): boolean { return this.speaking > 0; }

    /** 有一句打工／練習台詞在等空檔 */
    public get queued(): boolean { return this.pending !== null; }

    /** 排一句：等畫面空下來才說 */
    public queue(generalId: string, sceneId: string): void {
        this.pending = { generalId, sceneId, left: CHATTER_PENDING_SEC };
    }

    /** 跳過／離場：正在說的與排著的都收掉 */
    public stop(): void {
        this.pending = null;
        this.end();
    }

    /** 換場景：收掉並重新起算閒聊等待 */
    public reset(): void {
        this.stop();
        this.pairWait = PAIR_FIRST_SEC;
    }

    public tick(dt: number): void {
        if (this.speaking > 0) {
            this.speaking -= dt;
            if (!this.host.clear() || this.sceneId !== this.host.sceneId()) this.end();
            else if (this.speaking <= 0) this.next();
            return;
        }
        const p = this.pending;
        if (!p) { this.tickPair(dt); return; }
        p.left -= dt;
        if (p.left <= 0 || p.sceneId !== this.host.sceneId()) { this.pending = null; return; }
        if (!this.host.clear()) return;
        this.pending = null;
        const actorId = this.host.speakerOf(p.generalId);
        const text = actorId ? this.host.lineOf(actorId, p.generalId) : null;
        if (actorId && text) this.start([{ actorId, text }]);
    }

    private tickPair(dt: number): void {
        if (!this.host.pairReady()) { this.pairWait = PAIR_FIRST_SEC; return; }
        if (!this.host.clear()) return;
        this.pairWait -= dt;
        if (this.pairWait > 0) return;
        const lines = this.host.pairLines();
        this.pairWait = lines ? PAIR_GAP_SEC : PAIR_RETRY_SEC;
        if (lines) this.start(lines);
    }

    private start(lines: ChatterLine[]): void {
        this.sceneId = this.host.sceneId();
        this.rest = lines.slice();
        this.next();
    }

    private next(): void {
        const line = this.rest.shift();
        if (!line) { this.end(); return; }
        const seconds = chatterLineSeconds(line.text);
        if (this.host.say(line.actorId, line.text, seconds, () => this.stop())) this.speaking = seconds;
        else this.end();
    }

    private end(): void {
        this.speaking = 0;
        this.rest = [];
        this.host.hush();
    }
}
