// @spec-source → 生活技能專屬玩法企劃表 horse_care（養馬的）；PROG-2-12013
/**
 * HorseCarePlay — 養馬「刷馬安撫」
 * 按住刷毛就刷馬、刷毛進度累積；焦躁條超過紅線（0.6）就刷不動，要放開刷子、輕拍安撫降焦躁。
 * 焦躁條滿了馬會踢人（踢一次扣一條命，踢兩次失敗）。刷滿全身即完成。
 * 拍的時機要對：刷子還按著、或馬還很平靜時亂拍，馬會受驚，焦躁反而上升。
 * 專屬變化：每局隨機馬性（暴躁：焦躁漲得快；溫順：比較好刷）。
 */
import tuning from '../../../../../resources/data/skill-play-horse_care.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const HORSE_RED = 0.6;
export const HORSE_KICK_LIMIT: number = tuning.kickLimit;
const TEMPER: { readonly hot: number; readonly gentle: number } = { hot: tuning.hotPerSec, gentle: tuning.gentlePerSec };

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'horse', slot: 'target', shape: 'horse', source: 'vector', fx: 0.08, fy: 0.22, fw: 0.62, fh: 0.6, missingArt: '馬（側身站立，鬃毛與馬鞍可辨）' },
    { id: 'agitation', slot: 'target', shape: 'burn_gauge', source: 'vector', fx: 0.82, fy: 0.12, fw: 0.09, fh: 0.8, missingArt: '焦躁條（紅線標示）' },
    { id: 'brush', slot: 'tool', shape: 'brush', source: 'vector', fx: 0.3, fy: 0.42, fw: 0.22, fh: 0.22, missingArt: '馬刷（木柄鬃刷）' },
    { id: 'sweat', slot: 'feedback', shape: 'sweat', source: 'vector', fx: 0.56, fy: 0.5, fw: 0.1, fh: 0.12, missingArt: '汗珠（小水滴三幀）' },
];
const controls: PlayControl[] = [
    { id: 'brush', labelKey: 'life.play.horse_care.brush', kind: 'hold', shape: 'brush', fx: 0.06, fy: 0.04, fw: 0.5, fh: 0.2, tint: 'item2' },
    { id: 'pat', labelKey: 'life.play.horse_care.pat', kind: 'tap', shape: 'button', fx: 0.6, fy: 0.04, fw: 0.34, fh: 0.2, tint: 'good' },
];

export const HORSE_DEF: SkillPlayDef = {
    skillId: 'horse_care', nameKey: 'life.play.horse_care.name', hintKey: 'life.play.horse_care.hint',
    coreOp: '按住刷毛刷馬，焦躁條超過紅線就放開，輕拍安撫',
    twist: '隨機馬性（暴躁：焦躁漲得快；溫順：比較好刷）；焦躁條滿會被踢',
    expGame: 'timing', durationSec: 30, art, controls,
};

class HorseCareInstance implements SkillPlayInstance {
    private t = 0;
    private progress = 0;
    private agitation = 0.2;
    private kicks = 0;
    private pats = 0;
    private brushing = false;
    private kickFlash = 0;
    private startleFlash = 0;
    private readonly rate: number;
    private readonly temper: 'hot' | 'gentle';
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.temper = rng() < 0.5 ? 'hot' : 'gentle';
        this.rate = TEMPER[this.temper];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.kickFlash = Math.max(0, this.kickFlash - dt);
        this.startleFlash = Math.max(0, this.startleFlash - dt);
        this.agitation += this.rate * dt;
        if (this.brushing && this.agitation < HORSE_RED) {
            this.progress = clamp(this.progress + tuning.brushPerSec * dt, 0, 1);
            this.agitation += tuning.brushAgitationPerSec * dt;
        } else if (this.brushing) this.agitation += tuning.overRedAgitationPerSec * dt;
        if (this.agitation >= 1) {
            this.kicks += 1;
            this.kickFlash = 0.8;
            this.agitation = 0.4;
            this.brushing = false;
            if (this.kicks >= HORSE_KICK_LIMIT) { this.finish('kick'); return; }
        }
        if (this.progress >= 1) this.finish(this.kicks === 0 ? 'clear' : 'hurt');
        else if (this.t >= HORSE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'brush') this.brushing = down;
        else if (id === 'pat' && down) {
            this.pats += 1;
            const startled = this.brushing || this.agitation < tuning.patMinAgitation;
            if (startled) { this.agitation += tuning.startleAgitation; this.startleFlash = 0.4; }
            else this.agitation = Math.max(0, this.agitation - tuning.patCalm);
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'hurt') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.t / HORSE_DEF.durationSec, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'horse', dx: this.kickFlash > 0 || this.startleFlash > 0 ? 0.02 * Math.sin(this.t * 40) : 0, tint: this.agitation >= HORSE_RED ? 'bad' : 'good' },
            { id: 'agitation', value: this.agitation, tint: this.agitation >= HORSE_RED ? 'hot' : 'ok' },
            { id: 'brush', dx: this.brushing ? 0.06 * Math.sin(this.t * 9) : 0, visible: true },
            { id: 'sweat', visible: this.brushing && this.agitation < HORSE_RED },
        ];
        return {
            parts,
            statusKey: 'life.play.horse_care.status', statusArgs: [String(Math.round(this.progress * 100))],
            progress: this.progress,
            twistKey: `life.play.horse_care.twist.${this.temper}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const HORSE_ENTRY: SkillPlayEntry = { def: HORSE_DEF, create: (rng) => new HorseCareInstance(rng) };
