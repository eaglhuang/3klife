// @spec-source → 生活技能專屬玩法企劃表 paper_making（造紙）；PROG-2-12013
/**
 * PaperPlay — 造紙「撈紙抖漿」
 * 紙簾在漿槽裡一上一下。紙簾到最高點時按「上」、到最低點時按「下」，上下要交替；
 * 節奏對了漿就均勻，抖夠次數紙就成形。時機抓錯或連按同一顆會濺水。
 * 專屬變化：每局隨機漿濃度（稀漿 6 下、中漿 8 下、濃漿 10 下）。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const PAPER_FREQ = 0.8;
export const PAPER_WINDOW = 0.95;
export const PAPER_FLASH_SEC = 0.3;
export const PAPER_DENSITIES = [
    { id: 'thin', need: 6 },
    { id: 'mid', need: 8 },
    { id: 'thick', need: 10 },
] as const;

/** 依 rng 決定漿濃度（呼叫順序固定） */
export function paperSetup(rng: () => number): { densityId: string; need: number } {
    const d = PAPER_DENSITIES[Math.floor(rng() * PAPER_DENSITIES.length) % PAPER_DENSITIES.length];
    return { densityId: d.id, need: d.need };
}

/** 紙簾在 t 秒的位置（sin 值，-1 最低、+1 最高） */
export function screenWave(t: number): number {
    return Math.sin(2 * Math.PI * PAPER_FREQ * t);
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/paper_making', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '彈出插圖（缺，暫用牆面）' },
    { id: 'vat', slot: 'target', shape: 'pulp_vat', source: 'vector', fx: 0.1, fy: 0.2, fw: 0.8, fh: 0.5, missingArt: '紙漿槽（木槽，漿液表面有纖維）' },
    { id: 'sheet', slot: 'target', shape: 'paper_sheet', source: 'vector', fx: 0.34, fy: 0.3, fw: 0.32, fh: 0.2, missingArt: '紙面（撈起的濕紙，逐漸成形）' },
    { id: 'screen', slot: 'tool', shape: 'paper_screen', source: 'vector', fx: 0.3, fy: 0.46, fw: 0.4, fh: 0.3, missingArt: '紙簾（竹編簾，Q 版）' },
    { id: 'drop', slot: 'feedback', shape: 'water_drop', source: 'vector', fx: 0.4, fy: 0.72, fw: 0.2, fh: 0.16, missingArt: '水珠（濺起的水滴，三幀）' },
];

const controls: PlayControl[] = [
    { id: 'up', labelKey: 'life.play.paper.up', kind: 'tap', shape: 'paper_screen', fx: 0.04, fy: 0.02, fw: 0.44, fh: 0.2, tint: 'white' },
    { id: 'down', labelKey: 'life.play.paper.down', kind: 'tap', shape: 'paper_screen', fx: 0.52, fy: 0.02, fw: 0.44, fh: 0.2, tint: 'black' },
];

export const PAPER_DEF: SkillPlayDef = {
    skillId: 'paper_making', nameKey: 'life.play.paper.name', hintKey: 'life.play.paper.hint',
    coreOp: '上下抖動撈紙簾（交替點上、下）讓紙漿均勻',
    twist: '每局隨機漿濃度（稀漿 6 下、中漿 8 下、濃漿 10 下）；時機抓錯會濺水',
    expGame: 'timing', durationSec: 30, art, controls,
};

class PaperInstance implements SkillPlayInstance {
    private t = 0;
    private good = 0;
    private splashes = 0;
    private last: 'up' | 'down' | null = null;
    private flash = 0;
    private done: PlayResult | null = null;
    private readonly densityId: string;
    private readonly need: number;

    constructor(rng: () => number) {
        const s = paperSetup(rng);
        this.densityId = s.densityId;
        this.need = s.need;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.t >= PAPER_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (id !== 'up' && id !== 'down') return;
        const w = screenWave(this.t);
        const onTime = id === 'up' ? w >= PAPER_WINDOW : w <= -PAPER_WINDOW;
        if (onTime && this.last !== id) {
            this.good += 1;
            this.last = id;
            this.flash = PAPER_FLASH_SEC;
            if (this.good >= this.need) this.finish('done');
        } else {
            this.splashes += 1;
            this.flash = PAPER_FLASH_SEC;
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.splashes <= 1 ? 'success' : this.splashes <= 3 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.good / this.need - this.splashes * 0.1, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const w = screenWave(this.t);
        const parts: PartState[] = [
            { id: 'vat', value: this.densityId === 'thick' ? 1 : this.densityId === 'mid' ? 0.6 : 0.3 },
            { id: 'sheet', value: clamp(this.good / this.need, 0, 1) },
            { id: 'screen', dy: w * 0.04 },
            { id: 'drop', visible: this.flash > 0, value: this.flash / PAPER_FLASH_SEC },
        ];
        return {
            parts,
            statusKey: 'life.play.paper.status', statusArgs: [String(this.good), String(this.need), String(this.splashes)],
            twistKey: `life.play.paper.twist.${this.densityId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PAPER_ENTRY: SkillPlayEntry = { def: PAPER_DEF, create: (rng) => new PaperInstance(rng) };
