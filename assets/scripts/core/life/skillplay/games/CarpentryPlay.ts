// @spec-source → 生活技能專屬玩法企劃表 carpentry（木匠）；改版「榫卯拼裝」（總 PM 12/17 審過）
/**
 * CarpentryPlay — 榫卯拼裝小凳
 * 把料盤裡的兩支凳腳與一根橫檔拖進對應榫眼；點一下零件轉 90 度，方向不對裝不進去。
 * 裝上去還是鬆的：游標走到綠區時按「敲槌」敲緊。裝錯、敲歪各算一次失誤，四次失敗。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const JOINT_MISTAKES = 4;
export const KNOCK_ZONE: readonly [number, number] = [0.38, 0.62];
export const KNOCK_PERIOD = 1.6;
const TAP_SLOP = 0.03;

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** 料盤三格（0、1＝凳腳，2＝橫檔）與凳面下的三個榫眼 */
export const JOINT_TRAY: readonly Box[] = [{ x: 0.7, y: 0.52, w: 0.13, h: 0.3 }, { x: 0.85, y: 0.52, w: 0.13, h: 0.3 }, { x: 0.7, y: 0.18, w: 0.28, h: 0.28 }];
export const JOINT_SLOTS: readonly Box[] = [{ x: 0.08, y: 0.26, w: 0.13, h: 0.34 }, { x: 0.45, y: 0.26, w: 0.13, h: 0.34 }, { x: 0.19, y: 0.3, w: 0.28, h: 0.14 }];
/** 零件 p 可以裝的榫眼：凳腳左右通用，橫檔只有一個 */
export const jointFits = (piece: number, slot: number): boolean => (piece < 2 ? slot < 2 : slot === 2);
/** 轉向是否正確：凳腳榫頭要朝上（0）；橫檔橫放（0 或 2） */
export const jointUpright = (piece: number, rot: number): boolean => (piece < 2 ? rot === 0 : rot % 2 === 0);

const inside = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const part = (id: string, shape: ArtPart['shape'], slot: ArtPart['slot'], b: Box, missingArt?: string): ArtPart =>
    ({ id, slot, shape, source: 'vector', fx: b.x, fy: b.y, fw: b.w, fh: b.h, missingArt });

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/carpentry', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    part('top', 'stool_top', 'target', { x: 0.04, y: 0.58, w: 0.58, h: 0.16 }, '凳面（含兩榫眼）'),
    ...JOINT_SLOTS.map((b, i) => part(`slot${i}`, 'mortise', 'target', b)),
    part('plan', 'bench_plan', 'target', { x: 0.7, y: 0.86, w: 0.28, h: 0.14 }, '小凳完成圖'),
    ...[0, 1, 2].map((i) => part(`p${i}`, 'tenon_piece', 'tool', JOINT_TRAY[i], i < 2 ? '帶榫頭的凳腳' : '橫檔')),
    part('meter', 'knock_meter', 'feedback', { x: 0.1, y: 0.1, w: 0.54, h: 0.08 }, '木槌'),
];
const controls: PlayControl[] = [
    { id: 'bench', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'knock', labelKey: 'life.play.carpentry2.knock', kind: 'tap', shape: 'button', fx: 0.68, fy: 0, fw: 0.3, fh: 0.13, tint: 'good' },
];

export const SAW_DEF: SkillPlayDef = {
    skillId: 'carpentry', nameKey: 'life.play.carpentry.name', hintKey: 'life.play.carpentry3.hint',
    coreOp: '把榫頭拖進榫眼（點一下轉向），抓節拍敲緊',
    twist: '每局隨機零件方向與槌拍起點；裝錯或敲歪四次就散架',
    expGame: 'smithing', durationSec: 30, art, controls,
};

class CarpentryInstance implements SkillPlayInstance {
    private t = 0;
    private mistakes = 0;
    private readonly rot: number[];
    /** 零件裝在哪個榫眼（null＝還在料盤） */
    private readonly at: (number | null)[] = [null, null, null];
    private readonly tight = [false, false, false];
    private readonly phase: number;
    private grab: number | null = null;
    private gx = 0;
    private gy = 0;
    private moved = false;
    /** 第一次抓起零件後熄掉起點提示（開局三件都亮 gold，讓玩家知道要從哪裡抓） */
    private grabbedOnce = false;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const r = (n: number): number => Math.floor(rng() * n) % n;
        this.rot = [1 + r(3), 1 + r(3), 1 + 2 * r(2)];
        this.phase = rng();
    }

    /** 敲槌游標 0..1 來回 */
    private knockAt(): number {
        const u = (this.t / KNOCK_PERIOD + this.phase) % 1;
        return u < 0.5 ? u * 2 : 2 - u * 2;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= SAW_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'knock') return;
        const loose = [0, 1, 2].find((i) => this.at[i] !== null && !this.tight[i]);
        if (loose === undefined) return;
        const k = this.knockAt();
        if (k < KNOCK_ZONE[0] || k > KNOCK_ZONE[1]) { this.miss(); return; }
        this.tight[loose] = true;
        if (this.tight.every(Boolean)) this.finish('done');
    }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'bench') return;
        this.gx = d.x;
        this.gy = d.y;
        if (d.phase === 'start') {
            const i = [0, 1, 2].find((k) => this.at[k] === null && inside(JOINT_TRAY[k], d.x, d.y));
            this.grab = i ?? null;
            this.moved = false;
            if (this.grab !== null) this.grabbedOnce = true;
        }
        if (this.grab === null) return;
        if (Math.hypot(d.x - d.startX, d.y - d.startY) > TAP_SLOP) this.moved = true;
        if (d.phase === 'end') {
            const p = this.grab;
            if (!this.moved) this.rot[p] = (this.rot[p] + 1) % 4;
            else {
                const slot = JOINT_SLOTS.findIndex((b, s) => inside(b, d.x, d.y) && jointFits(p, s) && !this.at.includes(s));
                if (slot >= 0 && jointUpright(p, this.rot[p])) this.at[p] = slot;
                else if (JOINT_SLOTS.some((b) => inside(b, d.x, d.y))) this.miss();
            }
        }
        if (d.phase === 'end' || d.phase === 'cancel') this.grab = null;
    }

    private miss(): void {
        this.mistakes += 1;
        if (this.mistakes >= JOINT_MISTAKES) this.finish('broken');
    }

    private finish(why: string): void {
        const n = this.tight.filter(Boolean).length;
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.mistakes <= 1 ? 'success' : 'draw';
        else if (why === 'timeout' && n >= 2) outcome = 'draw';
        this.done = { outcome, bonusRatio: clamp(n / 3 - this.mistakes * 0.1, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [0, 1, 2].map((i): PartState => {
            const home = JOINT_TRAY[i];
            const slot = this.at[i];
            let dx = 0, dy = 0;
            if (slot !== null) { dx = JOINT_SLOTS[slot].x - home.x; dy = JOINT_SLOTS[slot].y - home.y; }
            else if (this.grab === i && this.moved) { dx = this.gx - home.x - home.w / 2; dy = this.gy - home.y - home.h / 2; }
            return { id: `p${i}`, dx, dy, value: this.rot[i] / 4, value2: i < 2 ? 0 : 1, tint: this.tight[i] ? 'good' : slot !== null ? 'bad' : this.grabbedOnce ? 'none' : 'gold' };
        });
        const n = this.tight.filter(Boolean).length;
        parts.push({ id: 'meter', value: this.knockAt(), visible: this.at.some((s, i) => s !== null && !this.tight[i]) });
        return {
            parts,
            statusKey: 'life.play.carpentry2.status', statusArgs: [String(n), String(this.mistakes), String(JOINT_MISTAKES)],
            progress: n / 3,
            twistKey: '', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SAW_ENTRY: SkillPlayEntry = { def: SAW_DEF, create: (rng) => new CarpentryInstance(rng) };
