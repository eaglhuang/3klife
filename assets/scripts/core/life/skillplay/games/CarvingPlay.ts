// @spec-source → 生活技能專屬玩法企劃表 carving（雕刻）；PROG-2-12013
/**
 * CarvingPlay — 雕刻「落刀點深淺」
 * 輪廓上有六個落刀點，依序亮起一個（顏色表示要淺刀或深刀）。先點對那個點，再選對刀法（淺刀／深刀）。
 * 點錯點、刀法錯、或超時都算失手；六刀中失手不超過 1 次成功、3 次內平手。
 * 專屬變化：每局隨機落刀順序與深淺；硬紋木料落刀時限更短。與鋸木的「按住沿線推」不同，這裡是分段選點選刀。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const CARVE_POINTS = 6;
export const CARVE_SUCCESS_FAILS = 1;
export const CARVE_DRAW_FAILS = 3;
const PICK_WINDOW = 3.0;
const CUT_WINDOW_SOFT = 2.0;
const CUT_WINDOW_HARD = 1.3;
const MAX_SEC = 40;

/** 落刀順序與深淺（rng 呼叫順序固定，測試可重建）：order 是點編號，depth 是對應要淺（0）或深（1） */
export function carveLayout(rng: () => number): { order: number[]; depth: number[]; hard: boolean } {
    const order = Array.from({ length: CARVE_POINTS }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const depth = order.map(() => (rng() < 0.5 ? 0 : 1));
    return { order, depth, hard: rng() < 0.5 };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'block', slot: 'target', shape: 'carving_block', source: 'vector', fx: 0.1, fy: 0.2, fw: 0.8, fh: 0.5, missingArt: '木塊（方形木料，木紋清楚）' },
    { id: 'outline', slot: 'target', shape: 'outline', source: 'vector', fx: 0.2, fy: 0.27, fw: 0.6, fh: 0.36, missingArt: '淡色輪廓圖樣（鳥、花、魚三款線稿）' },
    { id: 'blade', slot: 'tool', shape: 'chisel', source: 'vector', fx: 0.44, fy: 0.5, fw: 0.12, fh: 0.2, missingArt: '刻刀（小平口刀，Q 版）' },
    { id: 'chips', slot: 'feedback', shape: 'wood_chip', source: 'vector', fx: 0.5, fy: 0.22, fw: 0.2, fh: 0.12, missingArt: '木屑飛濺（三幀）' },
];
const pointCtl = (i: number): PlayControl => ({
    id: `pt${i}`, labelKey: `life.play.carving.pt${i}`, kind: 'tap', shape: 'chisel',
    fx: 0.02 + i * 0.1, fy: 0.24, fw: 0.09, fh: 0.14, tint: 'oolong',
});
const controls: PlayControl[] = [
    ...[0, 1, 2, 3, 4, 5].map(pointCtl),
    { id: 'shallow', labelKey: 'life.play.carving.shallow', kind: 'tap', shape: 'button', fx: 0.1, fy: 0.02, fw: 0.36, fh: 0.18, tint: 'ok' },
    { id: 'deep', labelKey: 'life.play.carving.deep', kind: 'tap', shape: 'button', fx: 0.54, fy: 0.02, fw: 0.36, fh: 0.18, tint: 'hot' },
];

export const CARVE_DEF: SkillPlayDef = {
    skillId: 'carving', nameKey: 'life.play.carving.name', hintKey: 'life.play.carving.hint',
    coreOp: '依序點亮起的落刀點，再選淺刀或深刀（分段選點選刀）',
    twist: '每局隨機落刀順序與深淺；硬紋木料落刀時限更短',
    expGame: 'calligraphy', durationSec: MAX_SEC, art, controls,
};

class CarvingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly layout: { order: number[]; depth: number[]; hard: boolean };
    private step = 0;
    private picked = false;
    private left = PICK_WINDOW;
    private fails = 0;
    private good = 0;
    private flash = 0;
    private flashOk = false;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.layout = carveLayout(rng);
    }

    /** 測試用：目前要落刀的點與深淺、是否已點到點 */
    peek(): { point: number; depth: number; picked: boolean } {
        return { point: this.layout.order[Math.min(this.step, CARVE_POINTS - 1)], depth: this.layout.depth[Math.min(this.step, CARVE_POINTS - 1)], picked: this.picked };
    }

    private advance(ok: boolean): void {
        if (ok) this.good += 1; else this.fails += 1;
        this.flash = 0.3;
        this.flashOk = ok;
        this.step += 1;
        this.picked = false;
        this.left = PICK_WINDOW;
        if (this.step >= CARVE_POINTS) this.finish('done');
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        this.left -= dt;
        if (this.left <= 0) this.advance(false);
        if (!this.done && this.t >= MAX_SEC) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const pm = /^pt(\d)$/.exec(id);
        if (pm) {
            if (this.picked) return;
            if (Number(pm[1]) === this.layout.order[this.step]) {
                this.picked = true;
                this.left = this.layout.hard ? CUT_WINDOW_HARD : CUT_WINDOW_SOFT;
            } else this.advance(false);
            return;
        }
        if (!this.picked) return;
        if (id === 'shallow') this.advance(this.layout.depth[this.step] === 0);
        else if (id === 'deep') this.advance(this.layout.depth[this.step] === 1);
    }

    private finish(why: string): void {
        const outcome = why !== 'done' ? 'fail' : this.fails <= CARVE_SUCCESS_FAILS ? 'success' : this.fails <= CARVE_DRAW_FAILS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.good / CARVE_POINTS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const cur = Math.min(this.step, CARVE_POINTS - 1);
        const depth = this.layout.depth[cur];
        const parts: PartState[] = [
            { id: 'outline', value: this.step / CARVE_POINTS },
            { id: 'blade', dx: ((this.layout.order[cur] - 2.5) / 6) * 0.8, tint: this.picked ? (depth ? 'hot' : 'ok') : 'none' },
            { id: 'chips', visible: this.flash > 0, tint: this.flashOk ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.carving.status', statusArgs: [String(Math.min(this.step + 1, CARVE_POINTS)), String(CARVE_POINTS), String(this.layout.order[cur] + 1), String(this.fails)],
            twistKey: `life.play.carving.twist.${this.layout.hard ? 'hard' : 'soft'}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const CARVE_ENTRY: SkillPlayEntry = { def: CARVE_DEF, create: (rng) => new CarvingInstance(rng) };
