// @spec-source → 生活技能專屬玩法企劃表 jade_carving（玉匠）；改版「轉面琢玉」（總 PM 12/17 審過）
/**
 * JadeCarvingPlay — 玉匠「轉面琢玉」
 * 一塊玉有三個面。按住砂輪拖到雜質上磨掉，按「轉面」換下一面；白色玉心不能磨，磨太久會裂。
 * 三面雜質磨乾淨為成功（裂一次算平手），裂兩次整塊廢掉；沒磨完也依磨掉的比例給小收穫。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const JADE_FACES = 3;
export const JADE_CELLS = 6;
export const JADE_CRACK_LIMIT = 2;
/** 磨掉一塊雜質／磨裂玉心所需秒數 */
export const JADE_GRIND_SEC = 0.5;
export const JADE_VEIN_SEC = 0.45;

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export const jadeCell = (i: number): Box => ({ x: 0.15 + (i % 3) * 0.19, y: i < 3 ? 0.56 : 0.26, w: 0.15, h: 0.18 });
const inside = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const WHEEL_HOME = { x: 0.78, y: 0.42, w: 0.2, h: 0.24 };

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/jade_carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'stone', slot: 'target', shape: 'jade_block', source: 'vector', partSprite: 'life/skill-art/play/jade_face_1', fx: 0.06, fy: 0.14, fw: 0.68, fh: 0.72 },
    ...Array.from({ length: JADE_CELLS }, (_, i): ArtPart => {
        const c = jadeCell(i);
        return { id: `mark${i}`, slot: 'target', shape: 'jade_speck', source: 'vector', partSprite: 'life/skill-art/play/jade_impurity', fx: c.x, fy: c.y, fw: c.w, fh: c.h };
    }),
    { id: 'wheel', slot: 'tool', shape: 'pottery_wheel', source: 'vector', fx: WHEEL_HOME.x, fy: WHEEL_HOME.y, fw: WHEEL_HOME.w, fh: WHEEL_HOME.h, missingArt: '手持砂輪' },
    { id: 'dust', slot: 'feedback', shape: 'wood_chip', source: 'vector', partSprite: 'life/skill-art/play/jade_chips', fx: 0, fy: 0, fw: 0.14, fh: 0.1 },
];
const controls: PlayControl[] = [
    { id: 'grind', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'turn', labelKey: 'life.play.jade3.turn', kind: 'tap', shape: 'button', fx: 0.76, fy: 0.04, fw: 0.22, fh: 0.16, tint: 'ok' },
];

export const JADE_DEF: SkillPlayDef = {
    skillId: 'jade_carving', nameKey: 'life.play.jade2.name', hintKey: 'life.play.jade3.hint',
    coreOp: '拖砂輪磨掉三個面的雜質，避開白色玉心',
    twist: '每局隨機玉料，每一面的雜質與玉心位置都不同',
    expGame: 'smithing', durationSec: 30, art, controls,
};

/** 依 rng 決定三個面各自的雜質格與玉心格 */
export function jadeFaces(rng: () => number): { impure: number[]; vein: number }[] {
    return Array.from({ length: JADE_FACES }, () => {
        const pool = Array.from({ length: JADE_CELLS }, (_, i) => i);
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)) % (i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        const n = rng() < 0.5 ? 1 : 2;
        return { impure: pool.slice(0, n), vein: pool[n] };
    });
}

class JadeInstance implements SkillPlayInstance {
    private t = 0;
    private face = 0;
    private cracks = 0;
    private cleared = 0;
    private readonly total: number;
    private readonly faces: { impure: number[]; vein: number }[];
    private readonly gone = new Set<string>();
    private readonly wear = new Map<string, number>();
    private veinHeld = 0;
    private finger: { x: number; y: number } | null = null;
    private grinding = false;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.faces = jadeFaces(rng);
        this.total = this.faces.reduce((n, f) => n + f.impure.length, 0);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.grinding = false;
        const f = this.finger;
        if (f) {
            const cell = Array.from({ length: JADE_CELLS }, (_, i) => i).find((i) => inside(jadeCell(i), f.x, f.y));
            const face = this.faces[this.face];
            if (cell === face.vein) {
                this.grinding = true;
                this.veinHeld += dt;
                if (this.veinHeld >= JADE_VEIN_SEC) {
                    this.veinHeld = 0;
                    this.finger = null;
                    this.cracks += 1;
                    if (this.cracks >= JADE_CRACK_LIMIT) this.finish('crack');
                }
            } else {
                this.veinHeld = 0;
                const key = `${this.face}:${cell}`;
                if (cell !== undefined && face.impure.includes(cell) && !this.gone.has(key)) {
                    this.grinding = true;
                    const w = (this.wear.get(key) ?? 0) + dt;
                    this.wear.set(key, w);
                    if (w >= JADE_GRIND_SEC) {
                        this.gone.add(key);
                        this.cleared += 1;
                        if (this.cleared === this.total) this.finish('done');
                    }
                }
            }
        }
        if (this.t >= JADE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'turn') return;
        this.face = (this.face + 1) % JADE_FACES;
        this.veinHeld = 0;
    }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'grind') return;
        this.finger = d.phase === 'start' || d.phase === 'move' ? { x: d.x, y: d.y } : null;
        if (!this.finger) { this.veinHeld = 0; this.grinding = false; }
    }

    private finish(why: string): void {
        if (this.done) return;
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.cracks === 0 ? 'success' : 'draw';
        this.done = { outcome, bonusRatio: clamp(this.cleared / this.total - this.cracks * 0.2, this.cleared > 0 ? 0.1 : 0, 1), endedBy: why };
    }

    view(): PlayView {
        const face = this.faces[this.face];
        const parts: PartState[] = [{ id: 'stone', value: this.face / (JADE_FACES - 1) }];
        for (let i = 0; i < JADE_CELLS; i++) {
            const key = `${this.face}:${i}`;
            if (i === face.vein) parts.push({ id: `mark${i}`, visible: true, tint: 'white' });
            else if (face.impure.includes(i) && !this.gone.has(key)) parts.push({ id: `mark${i}`, visible: true, tint: 'item1', value: 1 - (this.wear.get(key) ?? 0) / JADE_GRIND_SEC });
            else parts.push({ id: `mark${i}`, visible: false });
        }
        const f = this.finger;
        parts.push({ id: 'wheel', dx: f ? f.x - WHEEL_HOME.x - WHEEL_HOME.w / 2 : 0, dy: f ? f.y - WHEEL_HOME.y - WHEEL_HOME.h / 2 : 0 });
        parts.push({ id: 'dust', visible: this.grinding && f !== null, dx: f ? f.x - 0.07 : 0, dy: f ? f.y - 0.12 : 0 });
        return {
            parts,
            statusKey: 'life.play.jade3.status', statusArgs: [String(this.total - this.cleared), String(this.cracks), String(JADE_CRACK_LIMIT)],
            twistKey: 'life.play.jade3.face', twistArgs: [String(this.face + 1), String(JADE_FACES)],
            progress: this.cleared / this.total,
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const JADE_ENTRY: SkillPlayEntry = { def: JADE_DEF, create: (rng) => new JadeInstance(rng) };
