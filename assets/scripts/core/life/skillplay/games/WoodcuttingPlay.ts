// @spec-source → 生活技能專屬玩法企劃表 woodcutting（砍柴的）；PROG-2-12013
/**
 * WoodcuttingPlay — 砍柴「斧劈木柴」
 * 斧頭來回擺盪，斧刃經過木柴的紋路（目標線）時點「劈」才劈得開。
 * 劈歪的算失手。5 根柴劈完即完成。
 * 專屬變化：隨機木柴（有的直紋一劈就開；有節疤的要劈兩下，第一下只劈進去一半）。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const WOOD_LOGS = 5;
export const WOOD_WINDOW = 0.07;
export const WOOD_MISS_OK = 1;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', sprite: 'life/skill-art/popups/woodcutting', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'track', slot: 'target', shape: 'lane', source: 'vector', fx: 0.1, fy: 0.5, fw: 0.8, fh: 0.12 },
    { id: 'log', slot: 'target', shape: 'log', source: 'vector', fx: 0.3, fy: 0.22, fw: 0.4, fh: 0.22, missingArt: '木柴（橫放截面，依紋路）' },
    { id: 'axe', slot: 'tool', shape: 'axe', source: 'vector', fx: 0.4, fy: 0.6, fw: 0.2, fh: 0.3, missingArt: '斧頭（木柄鐵刃）' },
    { id: 'chip', slot: 'feedback', shape: 'chip', source: 'vector', fx: 0.44, fy: 0.3, fw: 0.12, fh: 0.12, missingArt: '木屑（三幀飛散）' },
    { id: 'count', slot: 'target', shape: 'catch_gauge', source: 'vector', fx: 0.86, fy: 0.12, fw: 0.07, fh: 0.8 },
];
const controls: PlayControl[] = [
    { id: 'chop', labelKey: 'life.play.woodcutting.chop', kind: 'tap', shape: 'axe', fx: 0.3, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'black' },
];

export const WOOD_DEF: SkillPlayDef = {
    skillId: 'woodcutting', nameKey: 'life.play.woodcutting.name', hintKey: 'life.play.woodcutting.hint',
    coreOp: '斧頭擺盪時，對準木柴紋路點劈',
    twist: '隨機木柴（有的一劈就開；節疤柴要劈兩下）；劈歪算失手',
    expGame: 'smithing', durationSec: 40, art, controls,
};

class WoodcuttingInstance implements SkillPlayInstance {
    private t = 0;
    private split = 0;
    private misses = 0;
    private hitsOnLog = 0;
    private grain: number;
    private logNeed: number;
    private flash = 0;
    private readonly ph: number;

    constructor(private readonly rng: () => number) {
        this.ph = 2.2 + rng() * 1.0;
        this.grain = this.rollGrain();
        this.logNeed = this.rollNeed();
    }

    private rollGrain(): number { return 0.3 + this.rng() * 0.4; }
    private rollNeed(): number { return this.rng() < 0.35 ? 2 : 1; }
    private axe(): number { return (Math.sin(this.t * this.ph) + 1) / 2; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.split >= WOOD_LOGS) this.finish(this.misses <= WOOD_MISS_OK ? 'clear' : 'rough');
        else if (this.misses >= 4) this.finish('lost');
        else if (this.t >= WOOD_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'chop') return;
        if (Math.abs(this.axe() - this.grain) <= WOOD_WINDOW) {
            this.hitsOnLog += 1;
            this.flash = 0.3;
            if (this.hitsOnLog >= this.logNeed) {
                this.split += 1;
                this.hitsOnLog = 0;
                this.grain = this.rollGrain();
                this.logNeed = this.rollNeed();
            }
        } else {
            this.misses += 1;
        }
    }

    private done: PlayResult | null = null;

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'rough') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.misses / 4, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const a = this.axe();
        const parts: PartState[] = [
            { id: 'axe', dx: (a - 0.5) * 0.5 },
            { id: 'log', value: this.grain, value2: this.hitsOnLog / this.logNeed, tint: this.logNeed > 1 ? 'ok' : 'good' },
            { id: 'chip', visible: this.flash > 0, dx: (a - 0.5) * 0.5 },
            { id: 'count', value: this.split / WOOD_LOGS, tint: 'good' },
        ];
        return {
            parts,
            statusKey: 'life.play.woodcutting.status', statusArgs: [String(this.split), String(WOOD_LOGS), String(this.misses)],
            twistKey: 'life.play.woodcutting.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const WOOD_ENTRY: SkillPlayEntry = { def: WOOD_DEF, create: (rng) => new WoodcuttingInstance(rng) };
