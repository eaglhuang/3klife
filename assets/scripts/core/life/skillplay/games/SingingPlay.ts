// @spec-source → 生活技能專屬玩法企劃表 singing（唱曲的）；PROG-2-12013
/**
 * SingingPlay — 唱曲「對音」
 * 曲線代表旋律的音高起伏，按住「提高」「降低」讓聲音線貼合曲線。曲線會隨時間起伏，歌詞卡在上方提示這一段。
 * 專屬變化：曲調隨機；會出現兩次破音，破音時聲音會亂抖，要按住「穩住」壓住。貼合率七成以上過關。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const SING_SEC = 30;
export const SING_SUCCESS = 0.7;
export const SING_DRAW = 0.5;
const MATCH_BAND = 0.15;
const VOICE_RATE = 1.4;
const CRACK_SEC = 1.5;
const CRACK_PUSH = 2.5;
const CRACKS = 2;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/singing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'lyric', slot: 'target', shape: 'lyric_card', source: 'vector', fx: 0.3, fy: 0.84, fw: 0.4, fh: 0.12, missingArt: '歌詞卡（直排字牌，字音高低用線條標示）' },
    { id: 'curve', slot: 'target', shape: 'song_curve', source: 'vector', fx: 0.04, fy: 0.2, fw: 0.92, fh: 0.6, missingArt: '曲線（旋律起伏的細線，帶淡色底）' },
    { id: 'voice', slot: 'tool', shape: 'voice_wave', source: 'vector', fx: 0.04, fy: 0.2, fw: 0.92, fh: 0.6, missingArt: '聲波線（跟隨按鍵起伏的亮線）' },
    { id: 'crack', slot: 'feedback', shape: 'crack_burst', source: 'vector', fx: 0.4, fy: 0.5, fw: 0.2, fh: 0.3, missingArt: '破音爆裂（短促放射線，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'up', labelKey: 'life.play.singing.up', kind: 'hold', shape: 'voice_wave', fx: 0.04, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'down', labelKey: 'life.play.singing.down', kind: 'hold', shape: 'voice_wave', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'steady', labelKey: 'life.play.singing.steady', kind: 'hold', shape: 'lyric_card', fx: 0.68, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'gold' },
];

export const SING_DEF: SkillPlayDef = {
    skillId: 'singing', nameKey: 'life.play.singing.name', hintKey: 'life.play.singing.hint',
    coreOp: '按住提高或降低，讓聲音線貼合旋律曲線',
    twist: '曲調隨機；兩次破音會亂抖，按住穩住壓住；貼合七成過關',
    expGame: 'timing', durationSec: SING_SEC, art, controls,
};

/** 旋律曲線（-0.9～0.9） */
export function singCurve(t: number, p1: number, p2: number): number {
    return clamp(0.6 * Math.sin(0.9 * t + p1) + 0.3 * Math.sin(2.3 * t + p2), -0.9, 0.9);
}

class SingingInstance implements SkillPlayInstance {
    private t = 0;
    private voice = 0;
    private readonly p1: number;
    private readonly p2: number;
    private readonly cracks: number[] = [];
    private crackLeft = 0;
    private match = 0;
    private up = false;
    private down = false;
    private steady = false;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.p1 = this.rng() * 6.28;
        this.p2 = this.rng() * 6.28;
        this.cracks.push(6 + this.rng() * 8, 16 + this.rng() * 8);
    }

    /** 目前旋律目標 */
    target(): number { return singCurve(this.t, this.p1, this.p2); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.crackLeft <= 0 && this.cracks.length > 0 && this.t >= this.cracks[0]) {
            this.cracks.shift();
            this.crackLeft = CRACK_SEC;
        }
        const rate = (this.up ? 1 : 0) - (this.down ? 1 : 0);
        this.voice += rate * VOICE_RATE * dt;
        if (this.crackLeft > 0) {
            this.crackLeft -= dt;
            if (!this.steady) this.voice += (this.rng() - 0.5) * CRACK_PUSH * dt;
        }
        this.voice = clamp(this.voice, -1, 1);
        if (Math.abs(this.voice - this.target()) < MATCH_BAND) this.match += dt;
        if (this.t >= SING_SEC) this.finish('clear');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'up') this.up = down;
        else if (id === 'down') this.down = down;
        else if (id === 'steady') this.steady = down;
    }

    private finish(why: string): void {
        const ratio = clamp(this.match / SING_SEC, 0, 1);
        const outcome = ratio >= SING_SUCCESS ? 'success' : ratio >= SING_DRAW ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: ratio, endedBy: why };
    }

    view(): PlayView {
        const tg = this.target();
        const parts: PartState[] = [
            { id: 'curve', value: (tg + 1) / 2, value2: clamp(this.t / SING_SEC, 0, 1) },
            { id: 'voice', value: (this.voice + 1) / 2, tint: Math.abs(this.voice - tg) < MATCH_BAND ? 'good' : 'ok' },
            { id: 'lyric', value: clamp(this.t / SING_SEC, 0, 1) },
            { id: 'crack', visible: this.crackLeft > 0, tint: 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.singing.status', statusArgs: [String(Math.round(this.match / Math.max(0.01, this.t) * 100))],
            twistKey: this.crackLeft > 0 ? 'life.play.singing.twist.crack' : 'life.play.singing.twist.normal', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SING_ENTRY: SkillPlayEntry = { def: SING_DEF, create: (rng) => new SingingInstance(rng) };
