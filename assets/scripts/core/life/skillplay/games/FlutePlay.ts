// @spec-source → 生活技能專屬玩法企劃表 flute（吹笛的）；PROG-2-12013
/**
 * FlutePlay — 吹笛「換氣跟譜」
 * 按住「吹氣」出聲；「孔一」「孔二」兩個按鍵組合出四個音階（0～3）。曲譜每個音停 1.5 秒，音高條要對上目標音。
 * 專屬變化：曲譜隨機（每次只升降一階）；氣會用完，用完就得放開換氣，這段時間不出聲。六個音平均吻合度達標過關。
 */
import tuning from '../../../../../resources/data/skill-play-flute.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const FLUTE_NOTES = 6;
export const FLUTE_NOTE_SEC = 1.5;
export const FLUTE_SUCCESS: number = tuning.successRatio;
export const FLUTE_DRAW: number = tuning.drawRatio;
const BREATH_MAX = 1;
const BREATH_USE = 0.3;
const BREATH_GAIN = 0.6;
const BREATH_RESTART = 0.3;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/flute', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'sheet', slot: 'target', shape: 'music_sheet', source: 'vector', fx: 0.04, fy: 0.62, fw: 0.92, fh: 0.3, missingArt: '曲譜（五線譜，目前音符位置標記）' },
    { id: 'pitch', slot: 'target', shape: 'pitch_bar', source: 'vector', fx: 0.04, fy: 0.22, fw: 0.1, fh: 0.36, missingArt: '音高條（四格，標示目標音與現在音）' },
    { id: 'flute', slot: 'tool', shape: 'flute_pipe', source: 'vector', fx: 0.2, fy: 0.3, fw: 0.62, fh: 0.12, missingArt: '笛（Q 版竹笛，六孔）' },
    { id: 'note', slot: 'feedback', shape: 'music_note', source: 'vector', fx: 0.8, fy: 0.3, fw: 0.14, fh: 0.22, missingArt: '音符（飄出的小音符，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'blow', labelKey: 'life.play.flute.blow', kind: 'hold', shape: 'flute_pipe', fx: 0.04, fy: 0.02, fw: 0.36, fh: 0.16, tint: 'gold' },
    { id: 'hole_a', labelKey: 'life.play.flute.hole_a', kind: 'hold', shape: 'flute_pipe', fx: 0.44, fy: 0.02, fw: 0.24, fh: 0.16, tint: 'ok' },
    { id: 'hole_b', labelKey: 'life.play.flute.hole_b', kind: 'hold', shape: 'flute_pipe', fx: 0.72, fy: 0.02, fw: 0.24, fh: 0.16, tint: 'ok' },
];

export const FLUTE_DEF: SkillPlayDef = {
    skillId: 'flute', nameKey: 'life.play.flute.name', hintKey: 'life.play.flute.hint2',
    coreOp: '按住吹氣，用孔一孔二調音，氣用完要換氣',
    twist: '曲譜隨機，每次只升降一階；氣用完會斷音，要放開換氣',
    expGame: 'timing', durationSec: 30, art, controls,
};

/** 音高由孔決定：孔一＝+1、孔二＝+2，範圍 0～3 */
export function fluePitch(holeA: boolean, holeB: boolean): number {
    return (holeA ? 1 : 0) + (holeB ? 2 : 0);
}

class FluteInstance implements SkillPlayInstance {
    private t = 0;
    private readonly notes: number[] = [];
    private idx = 0;
    private noteT = 0;
    private good = 0;
    private total = 0;
    private breath = BREATH_MAX;
    private blowing = false;
    private stalled = false;
    private holeA = false;
    private holeB = false;
    private sounding = false;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        let p = Math.floor(this.rng() * 4) % 4;
        for (let i = 0; i < FLUTE_NOTES; i++) {
            this.notes.push(p);
            p = clamp(p + (this.rng() < 0.5 ? -1 : 1), 0, 3);
        }
    }

    /** 目前目標音（0～3） */
    targetPitch(): number { return this.idx < FLUTE_NOTES ? this.notes[this.idx] : -1; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.sounding = this.blowing && !this.stalled;
        if (this.blowing && !this.stalled) {
            this.breath = Math.max(0, this.breath - BREATH_USE * dt);
            if (this.breath <= 0) this.stalled = true;
        } else {
            this.breath = Math.min(BREATH_MAX, this.breath + BREATH_GAIN * dt);
            if (this.stalled && this.breath >= BREATH_RESTART) this.stalled = false;
        }
        if (this.idx < FLUTE_NOTES) {
            this.total += dt;
            this.noteT += dt;
            if (this.sounding && fluePitch(this.holeA, this.holeB) === this.notes[this.idx]) this.good += dt;
            if (this.noteT >= FLUTE_NOTE_SEC) this.nextNote();
        }
        if (!this.done && this.t > 40) this.finish('timeout');
    }

    private nextNote(): void {
        this.idx += 1;
        this.noteT = 0;
        if (this.idx >= FLUTE_NOTES) this.finish('clear');
    }

    private score(): number {
        return clamp(this.good / (FLUTE_NOTES * FLUTE_NOTE_SEC), 0, 1);
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'blow') this.blowing = down;
        else if (id === 'hole_a') this.holeA = down;
        else if (id === 'hole_b') this.holeB = down;
    }

    private finish(why: string): void {
        const s = this.score();
        const outcome = why === 'clear' && s >= FLUTE_SUCCESS ? 'success' : s >= FLUTE_DRAW ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(s, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const tgt = this.targetPitch();
        const parts: PartState[] = [
            { id: 'sheet', value: clamp(this.idx / FLUTE_NOTES, 0, 1) },
            { id: 'pitch', value: fluePitch(this.holeA, this.holeB) / 3, value2: tgt < 0 ? 0 : tgt / 3, tint: tgt >= 0 && fluePitch(this.holeA, this.holeB) === tgt ? 'good' : 'ok' },
            { id: 'flute', value: this.breath, tint: this.stalled ? 'bad' : 'none' },
            { id: 'note', visible: this.sounding, tint: tgt >= 0 && fluePitch(this.holeA, this.holeB) === tgt ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.flute.status', statusArgs: [String(Math.min(this.idx + 1, FLUTE_NOTES)), String(FLUTE_NOTES), String(Math.round(this.score() * 100))],
            progress: this.idx / FLUTE_NOTES,
            twistKey: this.stalled ? 'life.play.flute.twist.breath' : 'life.play.flute.twist.normal', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FLUTE_ENTRY: SkillPlayEntry = { def: FLUTE_DEF, create: (rng) => new FluteInstance(rng) };
