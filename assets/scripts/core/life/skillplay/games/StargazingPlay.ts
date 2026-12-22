// @spec-source → 生活技能專屬玩法企劃表 stargazing（看星的）；PROG-2-12013；拖曳改版（總 PM 12/22）
/**
 * StargazingPlay — 看星「拖線連星座」
 * 星盤上有六顆星，金色是已連上的，亮綠的是下一顆。從最後連上的星拖出星線，拖到亮綠的星上放手就連上。
 * 線斷了算失誤：放手處不是下一顆、手指碰到別的未連星、或手指被雲碰到。雲遮住的星不能起線也不能接線。
 * 專屬變化：隨機星座圖（每局順序不同）；雲飄的高度與速度不同。
 */
import tuning from '../../../../../resources/data/skill-play-stargazing.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const STAR_COUNT = 6;
export const STAR_MISS_OK: number = tuning.missOk;
/** 雲的半寬、半高：判定範圍等於畫面上的雲 */
const CLOUD_HW = 0.13;
const CLOUD_HH = 0.09;
/** 每條線用幾個光點畫 */
const DOTS = 5;

export const STAR_SLOTS: readonly { x: number; y: number }[] = [
    { x: 0.16, y: 0.62 }, { x: 0.34, y: 0.82 }, { x: 0.52, y: 0.56 }, { x: 0.8, y: 0.76 }, { x: 0.26, y: 0.26 }, { x: 0.68, y: 0.28 },
];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'pond', sprite: 'life/skill-art/popups/stargazing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'chart', slot: 'tool', shape: 'star_chart', source: 'vector', fx: 0.03, fy: 0.06, fw: 0.94, fh: 0.88, missingArt: '星盤（青銅圓盤，刻有方位）' },
    ...Array.from({ length: STAR_COUNT * DOTS }, (_, i): ArtPart => ({
        id: `dot${i}`, slot: 'feedback', shape: 'star_point', source: 'vector', fx: 0.4875, fy: 0.4875, fw: 0.025, fh: 0.025,
        missingArt: i === 0 ? '星光連線（發光小點）' : undefined,
    })),
    ...STAR_SLOTS.map((p, i): ArtPart => ({
        id: `star${i}`, slot: 'target', shape: 'star_point', source: 'vector',
        fx: p.x - 0.05, fy: p.y - 0.05, fw: 0.1, fh: 0.1, missingArt: i === 0 ? '星點（發光小星）' : undefined,
    })),
    { id: 'cloud', slot: 'target', shape: 'cloud', source: 'vector', fx: 0.5 - 0.15, fy: 0.4, fw: 0.3, fh: 0.2, missingArt: '雲（半透明，三朵）' },
];
const controls: PlayControl[] = [
    { id: 'sky', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
];

export const STAR_DEF: SkillPlayDef = {
    skillId: 'stargazing', nameKey: 'life.play.stargazing.name', hintKey: 'life.play.stargazing.hint3',
    coreOp: '從亮星拖線到下一顆星放手，把整個星座連起來',
    twist: '隨機星座圖（每局順序不同）；雲飄過會遮住星點，線碰到雲會斷',
    expGame: 'calligraphy', durationSec: 40, art, controls,
};

class StargazingInstance implements SkillPlayInstance {
    private t = 0;
    /** 已連上的星數（開局第一顆就亮著） */
    private linked = 1;
    private mistakes = 0;
    private readonly order: number[];
    private readonly cloudSpeed: number;
    private readonly cloudY: number;
    private finger: { x: number; y: number } | null = null;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const idx = Array.from({ length: STAR_COUNT }, (_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1)) % (i + 1);
            [idx[i], idx[j]] = [idx[j], idx[i]];
        }
        this.order = idx;
        this.cloudSpeed = tuning.cloudSpeedMin + rng() * tuning.cloudSpeedSpan;
        this.cloudY = STAR_SLOTS[Math.floor(rng() * STAR_COUNT) % STAR_COUNT].y;
    }

    /** 雲中心的水平位置（從左飄到右，出界後重來） */
    private cloudX(): number { return (this.t * this.cloudSpeed) % 1.3 - 0.15; }

    private inCloud(x: number, y: number): boolean {
        return Math.abs(this.cloudX() - x) < CLOUD_HW && Math.abs(this.cloudY - y) < CLOUD_HH;
    }

    private covered(slot: number): boolean { return this.inCloud(STAR_SLOTS[slot].x, STAR_SLOTS[slot].y); }

    private near(slot: number, x: number, y: number, r: number): boolean {
        return Math.hypot(STAR_SLOTS[slot].x - x, STAR_SLOTS[slot].y - y) <= r;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.finger && this.inCloud(this.finger.x, this.finger.y)) this.snap();
        if (this.linked >= STAR_COUNT) this.finish(this.mistakes <= STAR_MISS_OK ? 'clear' : 'tangled');
        else if (this.mistakes > tuning.missMax) this.finish('lost');
        else if (this.t >= STAR_DEF.durationSec) this.finish(this.linked >= tuning.drawStars ? 'short' : 'timeout');
    }

    press(): void { /* 只用拖曳 */ }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'sky' || this.linked >= STAR_COUNT) return;
        if (d.phase === 'start') {
            const from = this.order[this.linked - 1];
            this.finger = this.near(from, d.x, d.y, tuning.linkRadius) && !this.covered(from) && !this.inCloud(d.x, d.y) ? { x: d.x, y: d.y } : null;
            return;
        }
        if (!this.finger) return;
        if (d.phase === 'cancel') { this.finger = null; return; }
        const a = this.finger;
        this.finger = { x: d.x, y: d.y };
        // 手指移得快時兩次事件隔很遠，沿途逐點檢查才不會跳過雲和星
        const steps = Math.max(1, Math.ceil(Math.hypot(d.x - a.x, d.y - a.y) / 0.02));
        for (let k = 1; k <= steps; k++) {
            if (this.blocked(a.x + (d.x - a.x) * k / steps, a.y + (d.y - a.y) * k / steps)) { this.snap(); return; }
        }
        if (d.phase !== 'end') return;
        const next = this.order[this.linked];
        const back = this.near(this.order[this.linked - 1], d.x, d.y, tuning.linkRadius);
        if (this.near(next, d.x, d.y, tuning.linkRadius)) { this.linked += 1; this.finger = null; }
        else if (back) this.finger = null; // 拖回起點放手＝取消
        else this.snap();
    }

    /** 這一點會讓線斷：碰到雲，或碰到別的未連星 */
    private blocked(x: number, y: number): boolean {
        if (this.inCloud(x, y)) return true;
        return this.order.some((slot, rank) => rank > this.linked && this.near(slot, x, y, tuning.wrongRadius));
    }

    private snap(): void { this.mistakes += 1; this.finger = null; }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'tangled' || why === 'short') outcome = 'draw';
        this.finger = null;
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.mistakes / 4, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let slot = 0; slot < STAR_COUNT; slot++) {
            const rank = this.order.indexOf(slot);
            const on = rank < this.linked;
            parts.push({ id: `star${slot}`, visible: on || !this.covered(slot), tint: on ? 'gold' : rank === this.linked ? 'good' : 'none', value: rank === this.linked - 1 ? 1 : 0 });
        }
        for (let line = 0; line < STAR_COUNT; line++) {
            const a = line < this.linked ? STAR_SLOTS[this.order[line]] : null;
            const b = line < this.linked - 1 ? STAR_SLOTS[this.order[line + 1]] : line === this.linked - 1 ? this.finger : null;
            for (let k = 0; k < DOTS; k++) {
                const f = (k + 1) / (DOTS + 1);
                parts.push(a && b
                    ? { id: `dot${line * DOTS + k}`, visible: true, tint: 'gold', dx: a.x + (b.x - a.x) * f - 0.5, dy: a.y + (b.y - a.y) * f - 0.5 }
                    : { id: `dot${line * DOTS + k}`, visible: false });
            }
        }
        parts.push({ id: 'cloud', dx: this.cloudX() - 0.5, dy: this.cloudY - 0.5 });
        return {
            parts,
            statusKey: 'life.play.stargazing.status', statusArgs: [String(this.linked), String(STAR_COUNT), String(this.mistakes)],
            progress: this.linked / STAR_COUNT,
            twistKey: 'life.play.stargazing.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STAR_ENTRY: SkillPlayEntry = { def: STAR_DEF, create: (rng) => new StargazingInstance(rng) };
