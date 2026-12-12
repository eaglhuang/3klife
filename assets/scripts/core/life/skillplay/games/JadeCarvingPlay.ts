// @spec-source → 生活技能專屬玩法企劃表 jade_carving（玉匠）；PROG-2-12013
/**
 * JadeCarvingPlay — 玉匠「轉玉找紋」
 * 三塊玉料，每塊都有一條隱藏的紋路方向（八個方向之一）。先用「左轉」「右轉」轉動玉料，
 * 按住「照光」可以看到紋路貼合度（越亮越對），照光時不能轉。貼合度滿格時按「下刀」順紋切開；
 * 方向沒對準就下刀，玉料會崩裂。三塊裡順紋切開 3 塊且崩裂不超過 1 次成功；切開 2 塊平手；其餘失敗。
 * 專屬變化：每塊玉料的紋路方向與起始角度隨機。與篆刻的「格子上點廢料」不同，這裡是轉動與探測。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const JADE_STONES = 3;
export const JADE_DIRS = 8;
export const JADE_CRACK_LIMIT = 3;
const DUR = 40;

/** 每塊玉的紋路方向與起始角度（rng 呼叫順序固定，測試可重建；起始角度一定與紋路不同） */
export function jadeStones(rng: () => number): { vein: number; start: number }[] {
    return Array.from({ length: JADE_STONES }, () => {
        const vein = Math.floor(rng() * JADE_DIRS) % JADE_DIRS;
        const start = (vein + 1 + Math.floor(rng() * (JADE_DIRS - 1))) % JADE_DIRS;
        return { vein, start };
    });
}

/** 環形距離 0～4 */
function ringDist(a: number, b: number): number {
    const d = Math.abs(a - b) % JADE_DIRS;
    return Math.min(d, JADE_DIRS - d);
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/jade_carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '彈出插圖（缺，暫用牆面）' },
    { id: 'stone', slot: 'target', shape: 'jade_block', source: 'vector', fx: 0.16, fy: 0.2, fw: 0.68, fh: 0.66, missingArt: '玉石（半透明玉料，綠色雜質與白色玉心）' },
    { id: 'wheel', slot: 'tool', shape: 'pottery_wheel', source: 'vector', fx: 0.84, fy: 0.25, fw: 0.14, fh: 0.2, missingArt: '砂輪（腳踏砂輪，Q 版）' },
    { id: 'dust', slot: 'feedback', shape: 'wood_chip', source: 'vector', fx: 0.4, fy: 0.78, fw: 0.2, fh: 0.12, missingArt: '玉屑（磨下來的細粉）' },
];
const controls: PlayControl[] = [
    { id: 'rotL', labelKey: 'life.play.jade.rotL', kind: 'tap', shape: 'pottery_wheel', fx: 0.04, fy: 0.02, fw: 0.22, fh: 0.2, tint: 'ok' },
    { id: 'rotR', labelKey: 'life.play.jade.rotR', kind: 'tap', shape: 'pottery_wheel', fx: 0.28, fy: 0.02, fw: 0.22, fh: 0.2, tint: 'ok' },
    { id: 'light', labelKey: 'life.play.jade.light', kind: 'hold', shape: 'jade_speck', fx: 0.52, fy: 0.02, fw: 0.2, fh: 0.2, tint: 'white' },
    { id: 'cut', labelKey: 'life.play.jade.cut', kind: 'tap', shape: 'jade_speck', fx: 0.76, fy: 0.02, fw: 0.2, fh: 0.2, tint: 'hot' },
];

export const JADE_DEF: SkillPlayDef = {
    skillId: 'jade_carving', nameKey: 'life.play.jade.name', hintKey: 'life.play.jade.hint',
    coreOp: '轉動玉料，按住照光看紋路貼合度，對準後下刀順紋切開',
    twist: '每塊玉料的紋路方向與起始角度隨機',
    expGame: 'smithing', durationSec: DUR, art, controls,
};

class JadeInstance implements SkillPlayInstance {
    private t = 0;
    private readonly stones: { vein: number; start: number }[];
    private idx = 0;
    private angle: number;
    private lighting = false;
    private cracks = 0;
    private cut = 0;
    private flash = 0;
    private flashOk = false;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.stones = jadeStones(rng);
        this.angle = this.stones[0].start;
    }

    /** 測試用：目前這塊的紋路方向與目前角度 */
    peek(): { vein: number; angle: number } { return { vein: this.stones[Math.min(this.idx, JADE_STONES - 1)].vein, angle: this.angle }; }

    private fit(): number { return 1 - ringDist(this.angle, this.stones[Math.min(this.idx, JADE_STONES - 1)].vein) / (JADE_DIRS / 2); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.t >= DUR) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'light') { this.lighting = down; return; }
        if (!down || this.lighting) return;
        if (id === 'rotL') this.angle = (this.angle + JADE_DIRS - 1) % JADE_DIRS;
        else if (id === 'rotR') this.angle = (this.angle + 1) % JADE_DIRS;
        else if (id === 'cut') {
            const ok = this.angle === this.stones[this.idx].vein;
            if (ok) this.cut += 1; else this.cracks += 1;
            this.flash = 0.4;
            this.flashOk = ok;
            this.idx += 1;
            if (this.cracks >= JADE_CRACK_LIMIT) this.finish('crack');
            else if (this.idx >= JADE_STONES) this.finish('done');
            else this.angle = this.stones[this.idx].start;
        }
    }

    private finish(why: string): void {
        const outcome = why === 'crack' || why === 'timeout' ? 'fail' : this.cut === JADE_STONES && this.cracks <= 1 ? 'success' : this.cut >= JADE_STONES - 1 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.cut / JADE_STONES, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const fit = this.fit();
        const parts: PartState[] = [
            { id: 'stone', value: this.lighting ? fit : 0, tint: this.lighting ? (fit >= 1 ? 'good' : fit >= 0.5 ? 'ok' : 'cold') : 'none' },
            { id: 'wheel', dx: ((this.angle % JADE_DIRS) / JADE_DIRS - 0.5) * 0.2, value: this.angle / JADE_DIRS },
            { id: 'dust', visible: this.flash > 0, tint: this.flashOk ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.jade.status', statusArgs: [String(Math.min(this.idx + 1, JADE_STONES)), String(JADE_STONES), String(this.cracks)],
            twistKey: 'life.play.jade.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const JADE_ENTRY: SkillPlayEntry = { def: JADE_DEF, create: (rng) => new JadeInstance(rng) };
