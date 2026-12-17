// @spec-source → 生活技能專屬玩法企劃表 stargazing（看星的）；PROG-2-12013
/**
 * StargazingPlay — 看星「連星座」
 * 星盤上有六顆星，依星座的順序（下一顆會亮起來）依序點，把星座連完。
 * 點錯了星算失誤；雲飄過來遮住的星點不到。
 * 專屬變化：隨機星座圖（每局順序不同）；雲飄的位置與速度不同。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const STAR_COUNT = 6;
export const STAR_MISS_OK = 2;
const COVER_X = 0.13;
const COVER_Y = 0.2;

const SLOT_X = [0.16, 0.34, 0.52, 0.7, 0.26, 0.6];
const SLOT_Y = [0.66, 0.72, 0.56, 0.7, 0.4, 0.38];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'pond', sprite: 'life/skill-art/popups/stargazing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'chart', slot: 'tool', shape: 'star_chart', source: 'vector', fx: 0.05, fy: 0.15, fw: 0.9, fh: 0.7, missingArt: '星盤（青銅圓盤，刻有方位）' },
    ...Array.from({ length: STAR_COUNT }, (_, i) => ({
        id: `star${i}`, slot: 'target' as const, shape: 'star_point' as const, source: 'vector' as const,
        fx: SLOT_X[i] - 0.04, fy: SLOT_Y[i] - 0.04, fw: 0.08, fh: 0.08, missingArt: i === 0 ? '星點（發光小星）' : undefined,
    })),
    { id: 'cloud', slot: 'target', shape: 'cloud', source: 'vector', fx: 0, fy: 0.3, fw: 0.3, fh: 0.2, missingArt: '雲（半透明，三朵）' },
    { id: 'trace', slot: 'feedback', shape: 'constellation_line', source: 'vector', fx: 0.16, fy: 0.84, fw: 0.68, fh: 0.06, missingArt: '星光連線（發光）' },
];
const controls: PlayControl[] = Array.from({ length: STAR_COUNT }, (_, i) => ({
    id: `star${i}`, labelKey: 'life.play.stargazing.star', kind: 'tap' as const, shape: 'star_point' as const,
    fx: 0.02 + i * 0.16, fy: 0.02, fw: 0.14, fh: 0.14, tint: 'gold' as const,
}));

export const STAR_DEF: SkillPlayDef = {
    skillId: 'stargazing', nameKey: 'life.play.stargazing.name', hintKey: 'life.play.stargazing.hint2',
    coreOp: '依星座順序點星，把整個星座連起來',
    twist: '隨機星座圖（每局順序不同）；雲飄過會遮住星點',
    expGame: 'calligraphy', durationSec: 40, art, controls,
};

class StargazingInstance implements SkillPlayInstance {
    private t = 0;
    private next = 0;
    private mistakes = 0;
    private readonly order: number[];
    private readonly cloudSpeed: number;
    private readonly cloudY: number;
    private flash = 0;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const idx = Array.from({ length: STAR_COUNT }, (_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1)) % (i + 1);
            [idx[i], idx[j]] = [idx[j], idx[i]];
        }
        this.order = idx;
        this.cloudSpeed = 0.06 + rng() * 0.08;
        this.cloudY = SLOT_Y[Math.floor(rng() * STAR_COUNT) % STAR_COUNT];
    }

    /** 雲的水平位置（0～1，會循環） */
    private cloudX(): number { return (this.t * this.cloudSpeed) % 1.3 - 0.15; }

    private covered(slot: number): boolean {
        return Math.abs(this.cloudX() - SLOT_X[slot]) < COVER_X && Math.abs(this.cloudY - SLOT_Y[slot]) < COVER_Y;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.next >= STAR_COUNT) this.finish(this.mistakes <= STAR_MISS_OK ? 'clear' : 'tangled');
        else if (this.mistakes > STAR_MISS_OK + 1) this.finish('lost');
        else if (this.t >= STAR_DEF.durationSec) this.finish(this.next >= 4 ? 'short' : 'timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^star(\d)$/.exec(id);
        if (!m) return;
        const slot = Number(m[1]);
        if (this.next >= STAR_COUNT || this.covered(slot)) return;
        if (this.order[this.next] === slot) { this.next += 1; this.flash = 0.4; }
        else this.mistakes += 1;
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'tangled' || why === 'short') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.mistakes / 4, 0, 1) : 0, endedBy: why };
    }

    /** 目前應點的星（給畫面亮起來） */
    nextSlot(): number { return this.next < STAR_COUNT ? this.order[this.next] : -1; }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let slot = 0; slot < STAR_COUNT; slot++) {
            const rank = this.order.indexOf(slot);
            const connected = rank < this.next;
            parts.push({
                id: `star${slot}`,
                visible: !this.covered(slot) || connected,
                tint: connected ? 'gold' : rank === this.next ? 'good' : 'none',
                value: rank === this.next ? 1 : 0,
            });
        }
        parts.push({ id: 'cloud', dx: this.cloudX() - 0.1, dy: this.cloudY - 0.4 });
        parts.push({ id: 'trace', value: this.next / STAR_COUNT, visible: this.next > 0 });
        return {
            parts,
            statusKey: 'life.play.stargazing.status', statusArgs: [String(this.next), String(STAR_COUNT), String(this.mistakes)],
            progress: this.next / STAR_COUNT,
            twistKey: 'life.play.stargazing.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STAR_ENTRY: SkillPlayEntry = { def: STAR_DEF, create: (rng) => new StargazingInstance(rng) };
