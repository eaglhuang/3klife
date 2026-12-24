// @spec-source → 生活技能專屬玩法企劃表 herbal（辨藥配方）；改版「抓藥上戥秤」（總 PM 12/17 審過）
/**
 * HerbalPlay — 抓藥上戥秤
 * 藥籤列出兩味藥與錢數（另有一味劃叉的禁藥）。先把秤砣拖到藥籤的錢數，再把藥從藥櫃拖上秤盤
 * （一撮 1 或 2 錢），秤桿持平按「包起來」。抓過頭把秤盤拖回藥櫃倒掉重抓。
 * 拖到禁藥當場失敗；抓錯藥或沒持平就包，算一次失誤，三次失敗。
 */
import type { ArtPart, PartState, PartTint, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const HERB_SYMPTOMS = ['cold', 'fever', 'belly'] as const;
export const HERB_NEED = 2;
export const HERB_MISTAKES = 3;
export const HERB_MARK_MAX = 6;
const POWDER_SEC = 0.6;
const TINTS: readonly PartTint[] = ['item0', 'item1', 'item2', 'item3', 'item4', 'gold'];

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export const HERB_DRAWERS: readonly Box[] = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 0.02 + (i % 3) * 0.15, y: i < 3 ? 0.7 : 0.44, w: 0.13, h: 0.18 }));
export const HERB_PAN: Box = { x: 0.08, y: 0.04, w: 0.26, h: 0.24 };
export const HERB_TRACK: Box = { x: 0.5, y: 0.12, w: 0.46, h: 0.3 };
/** 秤砣刻度 1..6 對應的中心 x */
export const herbMarkX = (mark: number): number => 0.54 + ((mark - 1) / (HERB_MARK_MAX - 1)) * 0.38;

const inside = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const part = (id: string, shape: ArtPart['shape'], b: Box, extra: Partial<ArtPart> = {}): ArtPart =>
    ({ id, slot: 'target', shape, source: 'vector', fx: b.x, fy: b.y, fw: b.w, fh: b.h, ...extra });

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'herb_wall', sprite: 'life/skill-art/popups/herbal', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    part('slip', 'rx_slip', { x: 0.54, y: 0.52, w: 0.44, h: 0.44 }, { missingArt: '藥籤紙' }),
    ...[0, 1, 2].map((i) => part(`rx${i}`, 'herb_icon', { x: 0.58 + i * 0.13, y: 0.6, w: 0.1, h: 0.2 }, { missingArt: '藥材圖（六種）' })),
    ...HERB_DRAWERS.map((b, i) => part(`h${i}`, 'herb_icon', b, { slot: 'tool', labelKey: `life.play.herbal.h${i}`, missingArt: '藥櫃抽屜與藥材圖' })),
    part('beam', 'steelyard_beam', { x: 0.14, y: 0.26, w: 0.82, h: 0.12 }, { missingArt: '秤桿含提繩' }),
    part('pan', 'steelyard_pan', HERB_PAN, { missingArt: '秤盤' }),
    part('weight', 'steelyard_weight', { x: herbMarkX(1) - 0.045, y: 0.14, w: 0.09, h: 0.18 }, { missingArt: '秤砣' }),
    { id: 'powder', slot: 'feedback', shape: 'powder', source: 'vector', fx: 0.08, fy: 0.24, fw: 0.26, fh: 0.14, missingArt: '藥粉' },
    { id: 'carry', slot: 'feedback', shape: 'herb_icon', source: 'vector', fx: 0, fy: 0, fw: 0.1, fh: 0.14 },
];
const controls: PlayControl[] = [
    // 拖曳區讓出底部按鈕帶（手機拇指區），拖曳與按鈕不重疊；包起來鈕加高到約 80 設計 px
    { id: 'scale', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0.14, fw: 1, fh: 0.86 },
    { id: 'wrap', labelKey: 'life.play.herbal2.wrap', kind: 'tap', shape: 'button', fx: 0.6, fy: 0, fw: 0.38, fh: 0.14, tint: 'good' },
];

export const HERBAL_DEF: SkillPlayDef = {
    skillId: 'herbal', nameKey: 'life.play.herbal.name', hintKey: 'life.play.herbal2.hint',
    coreOp: '把藥拖上秤盤、拖秤砣對準藥方錢數，秤桿持平就包起來',
    twist: '每局隨機症狀、藥方錢數與禁藥，碰到禁藥當場失敗',
    expGame: 'medicine', durationSec: 30, art, controls,
};

function pickIdx(rng: () => number, n: number): number { return Math.floor(rng() * n) % n; }

type Grab = { readonly kind: 'herb'; readonly herb: number } | { readonly kind: 'pan' } | { readonly kind: 'weight' };

class HerbalInstance implements SkillPlayInstance {
    private t = 0;
    private powder = 0;
    private correct = 0;
    private mistakes = 0;
    private mark = 1;
    private onPan: number | null = null;
    private amount = 0;
    private grab: Grab | null = null;
    private gx = 0;
    private gy = 0;
    private readonly sym: number;
    private readonly needs: readonly { herb: number; qian: number }[];
    private readonly harm: number;
    private readonly packed = new Set<number>();
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.sym = pickIdx(rng, HERB_SYMPTOMS.length);
        const order = [0, 1, 2, 3, 4, 5];
        for (let i = order.length - 1; i > 0; i--) { const j = pickIdx(rng, i + 1); [order[i], order[j]] = [order[j], order[i]]; }
        this.needs = [order[0], order[1]].map((herb) => ({ herb, qian: 2 + pickIdx(rng, 4) }));
        this.harm = order[2];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.powder = Math.max(0, this.powder - dt);
        if (this.t >= HERBAL_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'wrap' || this.onPan === null) return;
        const need = this.needs.find((n) => n.herb === this.onPan && !this.packed.has(n.herb));
        if (need && this.amount === need.qian && this.mark === need.qian) {
            this.packed.add(need.herb);
            this.correct += 1;
            this.clearPan();
            if (this.correct >= HERB_NEED) this.finish('clear');
            return;
        }
        this.miss();
        this.clearPan();
    }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'scale') return;
        this.gx = d.x;
        this.gy = d.y;
        if (d.phase === 'start') {
            const herb = HERB_DRAWERS.findIndex((b) => inside(b, d.x, d.y));
            if (herb >= 0) this.grab = { kind: 'herb', herb };
            else if (this.onPan !== null && inside(HERB_PAN, d.x, d.y)) this.grab = { kind: 'pan' };
            else if (inside(HERB_TRACK, d.x, d.y)) this.grab = { kind: 'weight' };
            else this.grab = null;
        }
        const g = this.grab;
        if (!g) return;
        if (g.kind === 'weight') {
            const step = (d.x - herbMarkX(1)) / (herbMarkX(2) - herbMarkX(1));
            this.mark = Math.max(1, Math.min(HERB_MARK_MAX, Math.round(step) + 1));
        }
        if (d.phase === 'end') {
            if (g.kind === 'herb' && inside(HERB_PAN, d.x, d.y)) this.add(g.herb);
            else if (g.kind === 'pan' && d.y >= HERB_DRAWERS[3].y - 0.04 && d.x <= 0.5) this.clearPan();
        }
        if (d.phase === 'end' || d.phase === 'cancel') this.grab = null;
    }

    private add(herb: number): void {
        this.powder = POWDER_SEC;
        if (herb === this.harm) { this.finish('poison'); return; }
        if (!this.needs.some((n) => n.herb === herb)) { this.miss(); return; }
        if (this.onPan !== null && this.onPan !== herb) this.clearPan();
        this.onPan = herb;
        this.amount = Math.min(HERB_MARK_MAX, this.amount + (this.rng() < 0.65 ? 1 : 2));
    }

    private clearPan(): void { this.onPan = null; this.amount = 0; }

    private miss(): void {
        this.mistakes += 1;
        if (this.mistakes >= HERB_MISTAKES) this.finish('wrong');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.mistakes === 0 ? 'success' : 'draw';
        else if (why === 'timeout' && this.correct > 0) outcome = 'draw';
        this.done = { outcome, bonusRatio: Math.max(0, Math.min(1, this.correct / HERB_NEED - this.mistakes * 0.2)), endedBy: why };
    }

    view(): PlayView {
        // 秤桿傾角：盤重－秤砣刻度；0.5＝持平
        const diff = Math.max(-2, Math.min(2, this.amount - this.mark));
        const tilt = diff / 2;
        const level = this.onPan !== null && diff === 0;
        const rx = [...this.needs.map((n) => ({ herb: n.herb, text: String(n.qian), done: this.packed.has(n.herb) })), { herb: this.harm, text: '✕', done: false }];
        const carry = this.grab && this.grab.kind !== 'weight' ? this.grab : null;
        const carried = carry ? (carry.kind === 'herb' ? carry.herb : this.onPan) : null;
        // 下一步提示：藥與錢數都對、秤桿持平時，「包起來」鈕亮起（good），否則維持暗色
        const ready = this.onPan !== null && this.needs.some((n) => n.herb === this.onPan && !this.packed.has(n.herb) && this.amount === n.qian && this.mark === n.qian);
        const parts: PartState[] = [
            { id: 'wrap', tint: ready ? 'good' : 'none' },
            { id: 'slip', tint: (['cold', 'hot', 'ok'] as const)[this.sym] },
            ...rx.map((r, i): PartState => ({ id: `rx${i}`, tint: r.done ? 'gray' : TINTS[r.herb], text: r.done ? '✓' : r.text })),
            ...HERB_DRAWERS.map((_, i): PartState => ({ id: `h${i}`, tint: TINTS[i] })),
            { id: 'beam', value: 0.5 + tilt / 2, tint: level ? 'good' : 'none' },
            { id: 'pan', dy: -tilt * 0.05, value: this.amount / HERB_MARK_MAX, tint: this.onPan === null ? 'none' : TINTS[this.onPan] },
            { id: 'weight', dx: herbMarkX(this.mark) - herbMarkX(1), dy: tilt * 0.05, text: String(this.mark) },
            { id: 'powder', visible: this.powder > 0, value: this.powder / POWDER_SEC },
            { id: 'carry', visible: carried !== null, dx: this.gx - 0.05, dy: this.gy - 0.07, tint: carried === null ? 'none' : TINTS[carried] },
        ];
        return {
            parts,
            statusKey: 'life.play.herbal2.status', statusArgs: [String(this.correct), String(HERB_NEED), String(this.mistakes), String(HERB_MISTAKES)],
            twistKey: `life.play.herbal.sym.${HERB_SYMPTOMS[this.sym]}`, twistArgs: [],
            progress: this.correct / HERB_NEED,
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const HERBAL_ENTRY: SkillPlayEntry = { def: HERBAL_DEF, create: (rng) => new HerbalInstance(rng) };
