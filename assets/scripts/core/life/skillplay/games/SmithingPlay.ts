// @spec-source → 生活技能專屬玩法企劃表 smithing（打鐵）；PROG-2-12013
/**
 * SmithingPlay — 打鐵「趁熱打鐵」
 * 鐵條會越來越冷：要在通紅的時候按「敲」（太冷會裂，太燙是白敲），冷了就按住「回爐」加熱（燒過頭會燒壞）。
 * 專屬變化：每局隨機一種鐵料（軟鐵冷得慢但要敲 6 下；鋼冷得快敲 5 下；隕鐵最快只敲 4 下）。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';

export const SMITH_METALS = [
    { id: 'iron', cool: 0.07, need: 6 },
    { id: 'steel', cool: 0.11, need: 5 },
    { id: 'meteor', cool: 0.17, need: 4 },
] as const;
export const SMITH_GOOD_LO = 0.45;
export const SMITH_GOOD_HI = 0.78;
const REHEAT_PER_SEC = 0.4;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'smithy_wall', sprite: 'life/skill-art/popups/smithing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'furnace', slot: 'target', shape: 'furnace', source: 'vector', fx: 0.04, fy: 0.3, fw: 0.2, fh: 0.5, missingArt: '爐火（磚爐＋火光，Q 版，兩幀亮暗）' },
    { id: 'anvil', slot: 'target', shape: 'anvil', source: 'vector', fx: 0.34, fy: 0.3, fw: 0.34, fh: 0.22, missingArt: '鐵砧（側面，金屬光澤）' },
    { id: 'bar', slot: 'target', shape: 'iron_bar', source: 'vector', fx: 0.38, fy: 0.5, fw: 0.28, fh: 0.08, missingArt: '紅熱鐵條（冷灰到亮橙四階）' },
    { id: 'hammer', slot: 'tool', shape: 'hammer', source: 'vector', fx: 0.5, fy: 0.62, fw: 0.16, fh: 0.22, missingArt: '鐵錘（Q 版，握柄朝右上）' },
    { id: 'spark', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.4, fy: 0.5, fw: 0.24, fh: 0.2, missingArt: '敲擊火花（三幀）' },
    { id: 'gauge', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.78, fy: 0.3, fw: 0.1, fh: 0.5 },
    // 敲鈕外圈：火候在綠區時顯示，離開綠區就收（不擋點擊）
    { id: 'hitglow', slot: 'feedback', shape: 'move_glow', source: 'vector', fx: 0.27, fy: 0, fw: 0.36, fh: 0.26 },
];
const controls: PlayControl[] = [
    { id: 'hit', labelKey: 'life.play.smithing.hit', kind: 'tap', shape: 'button', fx: 0.3, fy: 0.02, fw: 0.3, fh: 0.2, tint: 'gold' },
    { id: 'reheat', labelKey: 'life.play.smithing.reheat', kind: 'hold', shape: 'button', fx: 0.64, fy: 0.02, fw: 0.3, fh: 0.2, tint: 'hot' },
];

export const SMITH_DEF: SkillPlayDef = {
    skillId: 'smithing', nameKey: 'life.play.smithing.name', hintKey: 'life.play.smithing2.hint',
    coreOp: '鐵條通紅時按敲；冷了按住回爐加熱',
    twist: '隨機鐵料決定冷卻速度與要敲幾下；太冷會裂（兩裂失敗）；燒過頭燒壞',
    expGame: 'smithing', durationSec: 30, art, controls,
};

class SmithingInstance implements SkillPlayInstance {
    private t = 0;
    private heat = 0.9;
    private good = 0;
    private cracks = 0;
    private reheating = false;
    private spark = 0;
    private swing = 0;
    private done: PlayResult | null = null;
    private readonly metal: (typeof SMITH_METALS)[number];

    constructor(rng: () => number) {
        this.metal = SMITH_METALS[Math.floor(rng() * SMITH_METALS.length) % SMITH_METALS.length];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.spark = Math.max(0, this.spark - dt);
        this.swing = Math.max(0, this.swing - dt);
        this.heat = Math.max(0, this.heat - this.metal.cool * dt + (this.reheating ? (REHEAT_PER_SEC + this.metal.cool) * dt : 0));
        if (this.heat > 1) { this.heat = 1; this.finish('burn'); return; }
        if (this.t >= SMITH_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'reheat') { this.reheating = down; return; }
        if (id !== 'hit' || !down) return;
        this.swing = 0.2;
        if (this.heat >= SMITH_GOOD_LO && this.heat <= SMITH_GOOD_HI) {
            this.good += 1;
            this.spark = 0.3;
            if (this.good >= this.metal.need) this.finish('clear');
        } else if (this.heat < SMITH_GOOD_LO) {
            this.cracks += 1;
            if (this.cracks >= 2) this.finish('crack');
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.cracks === 0 ? 'success' : 'draw';
        else if (why === 'timeout' && this.good >= this.metal.need - 2) outcome = 'draw';
        this.done = { outcome, bonusRatio: Math.min(1, this.good / this.metal.need), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'bar', value: this.heat, tint: this.heat > SMITH_GOOD_HI ? 'hot' : this.heat >= SMITH_GOOD_LO ? 'ok' : 'cold' },
            { id: 'gauge', value: this.heat },
            { id: 'hammer', dy: this.swing > 0 ? -0.1 : 0 },
            { id: 'spark', visible: this.spark > 0, value: this.spark / 0.3 },
            { id: 'furnace', value: this.reheating ? 1 : 0.4 },
            { id: 'hitglow', visible: this.heat >= SMITH_GOOD_LO && this.heat <= SMITH_GOOD_HI },
        ];
        return {
            parts,
            statusKey: 'life.play.smithing.status', statusArgs: [String(this.good), String(this.metal.need), String(this.cracks)],
            twistKey: `life.play.smithing.twist.${this.metal.id}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SMITH_ENTRY: SkillPlayEntry = { def: SMITH_DEF, create: (rng) => new SmithingInstance(rng) };
