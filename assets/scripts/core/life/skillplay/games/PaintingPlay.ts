// @spec-source → 生活技能專屬玩法企劃表 painting（畫畫）；PROG-2-12013
/**
 * PaintingPlay — 畫畫「潑墨作畫」
 * 依序畫山、水、樹三個題材。按住畫筆蓄墨，墨量隨按住時間增加（滿格約 2.5 秒）；放開即落墨。
 * 每個題材的濃淡要落在題材的帶內：山偏濃、水偏淡、樹最濃。太濃糊成一團（留白不足）也算不過。
 * 三筆都過算成功；兩筆過算平手；其餘失敗。30 秒內沒畫完算失敗。
 * 專屬變化：每局各題材的濃淡帶隨機微調。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const MOTIFS = ['mountain', 'water', 'tree'] as const;
export const HOLD_FULL = 2.5;
const BASE_BAND: readonly (readonly [number, number])[] = [[0.4, 0.6], [0.2, 0.35], [0.65, 0.85]];
const DUR = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'paper_sheet', sprite: 'life/skill-art/popups/painting', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '潑墨彈出插圖（畫紙與硯台）' },
    { id: 'paper', slot: 'target', shape: 'paper_sheet', source: 'vector', fx: 0.06, fy: 0.22, fw: 0.78, fh: 0.7 },
    { id: 'mountain', slot: 'target', shape: 'mountain', source: 'vector', fx: 0.08, fy: 0.5, fw: 0.36, fh: 0.36, missingArt: '山（墨染山形，三段濃淡）' },
    { id: 'water', slot: 'target', shape: 'water_wave', source: 'vector', fx: 0.5, fy: 0.5, fw: 0.42, fh: 0.2, missingArt: '水波（淡墨橫紋）' },
    { id: 'tree', slot: 'target', shape: 'tree_mark', source: 'vector', fx: 0.56, fy: 0.12, fw: 0.3, fh: 0.36, missingArt: '樹（墨點枝幹）' },
    { id: 'ink', slot: 'target', shape: 'ink_gauge', source: 'vector', fx: 0.88, fy: 0.22, fw: 0.08, fh: 0.58, missingArt: '墨量條' },
    { id: 'band', slot: 'target', shape: 'thermo_band', source: 'vector', fx: 0.88, fy: 0.22, fw: 0.08, fh: 0.58, labelKey: 'life.play.painting2.zone' },
    { id: 'brush', slot: 'tool', shape: 'brush', source: 'vector', partSprite: 'life/skill-art/play/brush', fx: 0.12, fy: 0.22, fw: 0.1, fh: 0.2, missingArt: '畫筆（筆鋒飽蘸墨色）' },
    { id: 'bloom', slot: 'feedback', shape: 'ink_bloom', source: 'vector', fx: 0.04, fy: 0.04, fw: 0.92, fh: 0.92, missingArt: '墨暈（落墨時擴散）' },
];
const controls: PlayControl[] = [
    { id: 'brush', labelKey: 'life.play.painting2.brush', kind: 'hold', shape: 'button', fx: 0.25, fy: 0.02, fw: 0.5, fh: 0.16, tint: 'ok' },
];

export const PAINTING_DEF: SkillPlayDef = {
    skillId: 'painting', nameKey: 'life.play.painting2.name', hintKey: 'life.play.painting2.hint',
    coreOp: '按住畫筆蓄墨，依序在山、水、樹的位置放開落墨，濃淡要落在帶內',
    twist: '每局濃淡帶微調；墨太濃留白不足也算不過',
    expGame: 'tea', durationSec: DUR, art, controls,
};

class PaintingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly band: [number, number][];
    private stamp = 0;
    private held = 0;
    private holding = false;
    private good = 0;
    private lastDensity = 0;
    private lastGood: boolean | null = null;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.band = BASE_BAND.map(([lo, hi]) => {
            const j = (rng() - 0.5) * 0.08;
            return [clamp(lo + j, 0, 1), clamp(hi + j, 0, 1)] as [number, number];
        });
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.holding) this.held += dt;
        if (this.t >= DUR) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done || id !== 'brush') return;
        if (down) {
            if (!this.holding) { this.holding = true; this.held = 0; }
            return;
        }
        if (!this.holding) return;
        this.holding = false;
        this.drop();
    }

    private drop(): void {
        const density = clamp(this.held / HOLD_FULL, 0, 1);
        const [lo, hi] = this.band[this.stamp];
        // 滿格（已經糊成一團）算留白不足
        const ok = this.held < HOLD_FULL && density >= lo && density <= hi;
        this.lastDensity = density;
        this.lastGood = ok;
        if (ok) this.good += 1;
        this.held = 0;
        this.stamp += 1;
        if (this.stamp >= MOTIFS.length) {
            this.finish('paint', this.good === MOTIFS.length ? 'success' : this.good === 2 ? 'draw' : 'fail');
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 0.6 : outcome === 'draw' ? 0.2 : 0;
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    view(): PlayView {
        const density = this.holding ? clamp(this.held / HOLD_FULL, 0, 1) : 0;
        const s = Math.min(this.stamp, MOTIFS.length - 1);
        const parts: PartState[] = [
            { id: 'band', value: this.band[s][0], value2: this.band[s][1] },
            { id: 'paper', value: 1 },
            { id: 'ink', value: density },
            { id: 'brush', value: density, visible: this.stamp < MOTIFS.length },
            { id: 'bloom', visible: this.lastGood !== null, value: this.lastDensity, tint: this.lastGood ? 'good' : 'bad' },
        ];
        MOTIFS.forEach((m, i) => {
            const done = i < this.stamp;
            parts.push({ id: m, visible: done, value: done ? 0.5 : 0, tint: done ? 'black' : 'none' });
        });
        return {
            parts,
            statusKey: `life.play.painting2.next.${this.stamp < MOTIFS.length ? MOTIFS[this.stamp] : 'done'}`,
            statusArgs: [],
            twistKey: 'life.play.painting2.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PAINTING_ENTRY: SkillPlayEntry = { def: PAINTING_DEF, create: (rng) => new PaintingInstance(rng) };
