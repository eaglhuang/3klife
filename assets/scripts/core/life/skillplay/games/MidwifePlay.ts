// @spec-source → 生活技能專屬玩法企劃表 midwife（接生的／接生節拍）；PROG-2-12013
/**
 * MidwifePlay — 接生的「跟著節拍」
 * 呼吸節拍條上的光點每隔一段時間到達「拍點」，要在拍點附近按對「吸」或「吐」（吸、吐交替）。
 * 漏拍或按錯會讓緊張度上升；按對會安撫產婦。緊張度滿了就失敗。十二拍中按對十拍以上成功。
 * 專屬變化：每局隨機節奏（慢／中／快），第六拍之後節拍會突然變快。
 */
import tuning from '../../../../../resources/data/skill-play-midwife.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const MID_BEATS = 12;
export const MID_WINDOW: number = tuning.window;
const MID_BEAT_TIMEOUT = 40;
const SURGE_AT = 6;
const SURGE_MUL = 0.7;
const TENSION_MISS = 0.12;
const TENSION_WRONG = 0.08;
const TENSION_MAX = 1;
const CALM_HIT = 0.12;
const RHYTHMS = [
    { id: 'slow', period: 2.4 },
    { id: 'normal', period: 2.0 },
    { id: 'fast', period: 1.6 },
] as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'clinic_wall', sprite: 'life/skill-art/popups/midwife', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'track', slot: 'target', shape: 'beat_track', source: 'vector', fx: 0.08, fy: 0.5, fw: 0.8, fh: 0.08, missingArt: '呼吸節拍條' },
    { id: 'marker', slot: 'tool', shape: 'beat_marker', source: 'vector', fx: 0.08, fy: 0.46, fw: 0.8, fh: 0.16 },
    { id: 'glow', slot: 'feedback', shape: 'warm_glow', source: 'vector', fx: 0.25, fy: 0.2, fw: 0.5, fh: 0.5, missingArt: '暖光' },
];
const controls: PlayControl[] = [
    { id: 'in', labelKey: 'life.play.midwife.in', kind: 'tap', shape: 'lung', fx: 0.08, fy: 0.04, fw: 0.38, fh: 0.2, tint: 'cold' },
    { id: 'out', labelKey: 'life.play.midwife.out', kind: 'tap', shape: 'lung', fx: 0.54, fy: 0.04, fw: 0.38, fh: 0.2, tint: 'hot' },
];

export const MIDWIFE_DEF: SkillPlayDef = {
    skillId: 'midwife', nameKey: 'life.play.midwife.name', hintKey: 'life.play.midwife.hint',
    coreOp: '跟著節拍點「吸」「吐」，吸吐交替',
    twist: '每局隨機節奏（慢中快）；第六拍之後節拍突然變快',
    expGame: 'timing', durationSec: 40, art, controls,
};

class MidwifeInstance implements SkillPlayInstance {
    private t = 0;
    private readonly beatAt: number[] = [];
    private readonly rhythm: (typeof RHYTHMS)[number];
    private beat = 0;
    private handled = false;
    private hits = 0;
    private tension = 0;
    private calm = 0;
    private glow = 0;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.rhythm = RHYTHMS[Math.floor(rng() * RHYTHMS.length) % RHYTHMS.length];
        let at = 1.0;
        for (let i = 0; i < MID_BEATS; i++) {
            this.beatAt.push(at);
            at += (i + 1 >= SURGE_AT ? this.rhythm.period * SURGE_MUL : this.rhythm.period);
        }
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.glow = Math.max(0, this.glow - dt);
        while (this.beat < MID_BEATS && this.t > this.beatAt[this.beat] + MID_WINDOW) {
            if (!this.handled) this.addTension(TENSION_MISS);
            this.beat += 1;
            this.handled = false;
        }
        if (this.beat >= MID_BEATS) { this.finish('end'); return; }
        if (this.t >= MID_BEAT_TIMEOUT) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || (id !== 'in' && id !== 'out')) return;
        if (this.beat >= MID_BEATS) return;
        const near = Math.abs(this.t - this.beatAt[this.beat]) <= MID_WINDOW;
        if (!near || this.handled) { this.addTension(TENSION_WRONG); return; }
        this.handled = true;
        const expect = this.beat % 2 === 0 ? 'in' : 'out';
        if (id === expect) {
            this.hits += 1;
            this.calm = Math.min(1, this.calm + CALM_HIT);
            this.tension = Math.max(0, this.tension - CALM_HIT / 2);
            this.glow = 0.3;
        } else {
            this.addTension(TENSION_WRONG);
        }
    }

    private addTension(v: number): void {
        this.tension = Math.min(TENSION_MAX, this.tension + v);
        if (this.tension >= TENSION_MAX) this.finish('panic');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'end') outcome = this.hits >= tuning.successHits ? 'success' : this.hits >= tuning.drawHits ? 'draw' : 'fail';
        else if (why === 'timeout') outcome = this.hits >= tuning.successHits ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: Math.min(1, this.hits / MID_BEATS), endedBy: why };
    }

    view(): PlayView {
        const cur = Math.min(this.beat, MID_BEATS - 1);
        const prev = cur > 0 ? this.beatAt[cur - 1] : this.beatAt[0] - this.rhythm.period;
        const frac = Math.min(1, Math.max(0, (this.t - prev) / (this.beatAt[cur] - prev)));
        const parts: PartState[] = [
            { id: 'marker', value: frac },
            { id: 'glow', visible: this.glow > 0, value: this.glow / 0.3 },
        ];
        return {
            parts,
            statusKey: 'life.play.midwife.status', statusArgs: [String(this.hits), String(MID_BEATS), String(Math.round(this.tension * 100))],
            twistKey: `life.play.midwife.rhythm.${this.rhythm.id}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const MIDWIFE_ENTRY: SkillPlayEntry = { def: MIDWIFE_DEF, create: (rng) => new MidwifeInstance(rng) };
