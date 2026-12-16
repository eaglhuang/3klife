// @spec-source → 生活技能專屬玩法企劃表 storytelling（說書）；PROG-2-12013
/**
 * StorytellingPlay — 說書「說書接話」
 * 共八段故事，每段三秒。每段開頭的提示牌會指定語氣：喜（扇子）、怒（醒木）、懸（懸念卷軸）。
 * 聽眾情緒條從 0.8 起、每秒掉 0.05（閒置約 6 秒走人）；在該段內點中正確語氣鈕，情緒大升；點錯語氣則扣分。
 * 情緒條一旦掉到一半以下，聽眾走了，失敗。走到最後情緒八成以上算成功，否則平手。
 * 專屬變化：每回故事的段落語氣順序隨機。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export type Tone = 'joy' | 'anger' | 'hang';
const TONES: readonly Tone[] = ['joy', 'anger', 'hang'];
const CUE_TINT: Record<Tone, PartTint> = { joy: 'gold', anger: 'bad', hang: 'cold' };

export const SEG_COUNT = 8;
export const SEG_SEC = 3;
const START_MOOD = 0.8; // 閒置約 6 秒（兩段）才會被聽眾走光；舊值 0.6 只撐 2 秒，一開場就失敗
const DECAY = 0.05;
const GAIN = 0.3;
const PENALTY = 0.15;
const WALKOUT = 0.5;
const STRONG = 0.75;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'wood_block', sprite: 'life/skill-art/popups/storytelling', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '說書彈出插圖（說書台與聽眾）' },
    { id: 'cue', slot: 'target', shape: 'scroll_hook', source: 'vector', fx: 0.34, fy: 0.78, fw: 0.32, fh: 0.14, missingArt: '提示牌（三種語氣記號）' },
    { id: 'crowd', slot: 'target', shape: 'crowd', source: 'vector', fx: 0.08, fy: 0.08, fw: 0.84, fh: 0.3, missingArt: '聽眾剪影（隨情緒表情變化）' },
    { id: 'mood', slot: 'target', shape: 'mood_meter', source: 'vector', fx: 0.08, fy: 0.42, fw: 0.84, fh: 0.08, missingArt: '情緒條' },
    { id: 'applause', slot: 'feedback', shape: 'clap_burst', source: 'vector', fx: 0.3, fy: 0.1, fw: 0.4, fh: 0.3, missingArt: '掌聲（拍手小星，兩幀）' },
];
const controls: PlayControl[] = [];
TONES.forEach((t, i) => {
    const fx = 0.08 + i * 0.3;
    const shape = t === 'joy' ? 'fan_open' : t === 'anger' ? 'wood_block' : 'scroll_hook';
    art.push({ id: `tone_${t}`, slot: 'tool', shape, source: 'vector', fx, fy: 0.56, fw: 0.26, fh: 0.2, ...(i === 0 ? { missingArt: '扇子、醒木、懸念卷軸（三件道具）' } : {}) });
    controls.push({ id: t, labelKey: `life.play.storytelling.tone.${t}`, kind: 'tap', shape, fx, fy: 0.56, fw: 0.26, fh: 0.2, tint: CUE_TINT[t] });
});

export const STORY_DEF: SkillPlayDef = {
    skillId: 'storytelling', nameKey: 'life.play.storytelling.name', hintKey: 'life.play.storytelling.hint',
    coreOp: '聽段落提示，在該段內點對應語氣（喜、怒、懸）的鈕',
    twist: '每回故事的段落語氣順序隨機；情緒掉到一半以下聽眾就走了',
    expGame: 'pack', durationSec: SEG_COUNT * SEG_SEC, art, controls,
};

class StorytellingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly seq: Tone[] = [];
    private readonly storyNo: number;
    private mood = START_MOOD;
    private seg = 0;
    private pressedOk = false;
    private flashT = -1;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        for (let i = 0; i < SEG_COUNT; i++) this.seq.push(TONES[Math.floor(rng() * TONES.length) % TONES.length]);
        this.storyNo = 1 + Math.floor(rng() * 3) % 3;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.mood = clamp(this.mood - DECAY * dt, 0, 1);
        if (this.mood <= WALKOUT) { this.finish('walkout', 'fail'); return; }
        const seg = Math.min(SEG_COUNT - 1, Math.floor(this.t / SEG_SEC));
        if (seg !== this.seg) { this.seg = seg; this.pressedOk = false; }
        if (this.t >= SEG_COUNT * SEG_SEC) {
            this.finish('end', this.mood >= STRONG ? 'success' : 'draw');
        }
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (!(TONES as readonly string[]).includes(id)) return;
        if (id === this.seq[this.seg] && !this.pressedOk) {
            this.pressedOk = true;
            this.mood = clamp(this.mood + GAIN, 0, 1);
            this.flashT = this.t;
        } else if (id !== this.seq[this.seg]) {
            this.mood = clamp(this.mood - PENALTY, 0, 1);
            if (this.mood <= WALKOUT) this.finish('walkout', 'fail');
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? clamp(this.mood, 0, 1) * 0.6 : outcome === 'draw' ? 0.15 : 0;
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    /** 測試與畫面用：目前段落要的語氣 */
    cue(): Tone { return this.seq[Math.min(this.seg, SEG_COUNT - 1)]; }

    view(): PlayView {
        const cue = this.cue();
        const parts: PartState[] = [
            { id: 'cue', tint: CUE_TINT[cue] },
            { id: 'crowd', value: this.mood, tint: this.mood >= STRONG ? 'good' : this.mood > WALKOUT ? 'ok' : 'bad' },
            { id: 'mood', value: this.mood },
            { id: 'applause', visible: this.flashT >= 0 && this.t - this.flashT < 0.6, tint: 'gold' },
        ];
        return {
            parts,
            statusKey: 'life.play.storytelling.status',
            statusArgs: [String(Math.min(this.seg + 1, SEG_COUNT)), String(SEG_COUNT)],
            twistKey: 'life.play.storytelling.twist', twistArgs: [String(this.storyNo)],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STORY_ENTRY: SkillPlayEntry = { def: STORY_DEF, create: (rng) => new StorytellingInstance(rng) };
