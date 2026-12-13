// @spec-source → 生活技能專屬玩法企劃表 jade_carving（玉匠）；PROG-2-12013
/**
 * JadeCarvingPlay — 玉匠「琢玉去料」
 * 玉石上有九個磨點，點綠色雜質逐一磨掉；白色玉心紋路不能碰，碰到會裂。
 * 磨掉全部雜質且玉心完好為成功；裂兩次整塊廢掉。
 * 專屬變化：每局隨機玉料，雜質數與玉心紋路位置都不同。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const JADE_CELLS = 9;
export const JADE_CRACK_LIMIT = 2;

/** 依 rng 決定雜質格與玉心格（呼叫順序固定，測試可重建） */
export function jadeLayout(rng: () => number): { impure: number[]; vein: number[] } {
    const pool = Array.from({ length: JADE_CELLS }, (_, i) => i);
    const shuffle = (): void => {
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
    };
    shuffle();
    const nImpure = 4 + Math.floor(rng() * 2);
    const impure = pool.slice(0, nImpure).sort((a, b) => a - b);
    const nVein = 2 + Math.floor(rng() * 2);
    const vein = pool.slice(nImpure, nImpure + nVein).sort((a, b) => a - b);
    return { impure, vein };
}

/** 格子座標（3×3，左上角起）：列 0 在上 */
function cellRect(i: number): { fx: number; fy: number } {
    const col = i % 3;
    const row = Math.floor(i / 3);
    return { fx: 0.2 + col * 0.22, fy: 0.5 - row * 0.2 };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/jade_carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '彈出插圖（缺，暫用牆面）' },
    { id: 'stone', slot: 'target', shape: 'jade_block', source: 'vector', fx: 0.16, fy: 0.2, fw: 0.68, fh: 0.66, missingArt: '玉石（半透明玉料，綠色雜質與白色玉心）' },
    ...Array.from({ length: JADE_CELLS }, (_, i): ArtPart => {
        const c = cellRect(i);
        return { id: `mark${i}`, slot: 'target', shape: 'jade_speck', source: 'vector', fx: c.fx, fy: c.fy, fw: 0.16, fh: 0.14, missingArt: i === 0 ? '雜質片（綠色碎片，邊緣磨圓）' : undefined };
    }),
    { id: 'wheel', slot: 'tool', shape: 'pottery_wheel', source: 'vector', fx: 0.84, fy: 0.25, fw: 0.14, fh: 0.2, missingArt: '砂輪（腳踏砂輪，Q 版）' },
    { id: 'dust', slot: 'feedback', shape: 'wood_chip', source: 'vector', fx: 0.4, fy: 0.78, fw: 0.2, fh: 0.12, missingArt: '玉屑（磨下來的細粉）' },
];

const controls: PlayControl[] = Array.from({ length: JADE_CELLS }, (_, i): PlayControl => {
    const c = cellRect(i);
    return { id: `c${i}`, labelKey: '', kind: 'tap', shape: 'jade_speck', fx: c.fx, fy: c.fy, fw: 0.16, fh: 0.14, tint: 'none' };
});

export const JADE_DEF: SkillPlayDef = {
    skillId: 'jade_carving', nameKey: 'life.play.jade2.name', hintKey: 'life.play.jade2.hint',
    coreOp: '點擊玉石上的綠色雜質片逐片打磨，避開玉心紋路',
    twist: '每局隨機玉料，雜質數與玉心紋路位置不同；磨到玉心會裂',
    expGame: 'smithing', durationSec: 30, art, controls,
};

class JadeInstance implements SkillPlayInstance {
    private t = 0;
    private cracks = 0;
    private readonly impure: Set<number>;
    private readonly vein: Set<number>;
    private readonly cleared = new Set<number>();
    private done: PlayResult | null = null;
    private dust = 0;
    private lastTap = -1;

    constructor(rng: () => number) {
        const l = jadeLayout(rng);
        this.impure = new Set(l.impure);
        this.vein = new Set(l.vein);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.dust = Math.max(0, this.dust - dt);
        if (this.t >= JADE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^c(\d)$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        if (this.cleared.has(i)) return;
        this.lastTap = i;
        this.dust = 0.35;
        if (this.vein.has(i)) {
            this.cracks += 1;
            if (this.cracks >= JADE_CRACK_LIMIT) this.finish('crack');
        } else if (this.impure.has(i)) {
            this.cleared.add(i);
            if (this.cleared.size === this.impure.size) this.finish('done');
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.cracks === 0 ? 'success' : this.cracks === 1 ? 'draw' : 'fail';
        const ratio = this.impure.size ? this.cleared.size / this.impure.size : 0;
        this.done = { outcome, bonusRatio: clamp(ratio - this.cracks * 0.3, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let i = 0; i < JADE_CELLS; i++) {
            if (this.vein.has(i)) parts.push({ id: `mark${i}`, tint: 'white' });
            else if (this.impure.has(i) && !this.cleared.has(i)) parts.push({ id: `mark${i}`, tint: 'item1' });
            else parts.push({ id: `mark${i}`, visible: false });
        }
        parts.push({ id: 'dust', visible: this.dust > 0 && this.lastTap >= 0 });
        const left = this.impure.size - this.cleared.size;
        const twist = this.vein.size >= 3 ? 'many' : 'few';
        return {
            parts,
            statusKey: 'life.play.jade2.status', statusArgs: [String(left), String(this.cracks)],
            twistKey: `life.play.jade2.twist.${twist}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const JADE_ENTRY: SkillPlayEntry = { def: JADE_DEF, create: (rng) => new JadeInstance(rng) };
