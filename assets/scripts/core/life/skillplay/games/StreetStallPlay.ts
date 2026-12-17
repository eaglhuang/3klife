// @spec-source → 生活技能專屬玩法企劃表 street_stall（擺攤的／吆喝招客）；PROG-2-12013
/**
 * StreetStallPlay — 擺攤的「吆喝招客」
 * 客人從左右兩邊走向攤位，走到窗口時點對應那一側的「吆喝」就成交；太早或太晚吆喝會嚇跑熱度。
 * 熱度條會慢慢降，歸零攤子就冷清失敗。成交五筆即成功。
 * 專屬變化：每局客人性子隨機——貪便宜（窗口寬）或挑剔（窗口窄，要抓準時機）。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const STALL_GOAL = 5;
const SPEED = 0.14;
const HEAT_DECAY = 0.03;
const HEAT_SALE = 0.15;
const HEAT_MISS = 0.1;
const WINDOW = { cheap: [0.45, 0.85], picky: [0.8, 0.9] } as const;
const SPAWN_MIN = 2.0;
const SPAWN_RANGE = 1.5;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'street_wall', sprite: 'life/skill-art/popups/street_stall', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'table', slot: 'target', shape: 'stall_table', source: 'vector', fx: 0.35, fy: 0.12, fw: 0.3, fh: 0.3, missingArt: '商品' },
    { id: 'c0', slot: 'target', shape: 'customer', source: 'vector', fx: 0, fy: 0.3, fw: 0.16, fh: 0.42, missingArt: '客人' },
    { id: 'c1', slot: 'target', shape: 'customer', source: 'vector', fx: 0.84, fy: 0.3, fw: 0.16, fh: 0.42, missingArt: '客人' },
    { id: 'heat', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.92, fy: 0.3, fw: 0.05, fh: 0.5, missingArt: '熱度條' },
    { id: 'bell', slot: 'tool', shape: 'shout_bubble', source: 'vector', fx: 0.4, fy: 0.22, fw: 0.2, fh: 0.16, missingArt: '吆喝鈕' },
    { id: 'coin', slot: 'feedback', shape: 'coin_stack', source: 'vector', fx: 0.38, fy: 0.46, fw: 0.24, fh: 0.2, missingArt: '銅錢' },
];
const controls: PlayControl[] = [
    { id: 'call_0', labelKey: 'life.play.street_stall.call_l', kind: 'tap', shape: 'shout_bubble', fx: 0.02, fy: 0.03, fw: 0.45, fh: 0.2, tint: 'cold' },
    { id: 'call_1', labelKey: 'life.play.street_stall.call_r', kind: 'tap', shape: 'shout_bubble', fx: 0.53, fy: 0.03, fw: 0.45, fh: 0.2, tint: 'hot' },
];

export const STALL_DEF: SkillPlayDef = {
    skillId: 'street_stall', nameKey: 'life.play.street_stall.name', hintKey: 'life.play.street_stall.hint2',
    coreOp: '客人走到窗口時，點對應那側的吆喝成交',
    twist: '每局客人性子隨機：貪便宜（窗口寬）或挑剔（窗口窄，要抓準時機）',
    expGame: 'timing', durationSec: 30, art, controls,
};

type Kind = keyof typeof WINDOW;
interface Customer { kind: Kind; pos: number }

class StreetStallInstance implements SkillPlayInstance {
    private t = 0;
    private heat = 1;
    private sales = 0;
    private coin = 0;
    private done: PlayResult | null = null;
    private readonly lanes: (Customer | null)[] = [null, null];
    private readonly cool = [0, 0];
    private readonly rng: () => number;

    constructor(rng: () => number) {
        this.rng = rng;
        this.cool[0] = SPAWN_MIN + rng() * SPAWN_RANGE;
        this.cool[1] = SPAWN_MIN + rng() * SPAWN_RANGE;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.coin = Math.max(0, this.coin - dt);
        this.heat = Math.max(0, this.heat - HEAT_DECAY * dt);
        for (let lane = 0; lane < 2; lane++) {
            const c = this.lanes[lane];
            if (c) {
                c.pos = Math.min(1, c.pos + SPEED * dt);
                if (c.pos >= 1) { this.lanes[lane] = null; this.heat = Math.max(0, this.heat - HEAT_MISS); this.cool[lane] = SPAWN_MIN + this.rng() * SPAWN_RANGE; }
            } else {
                this.cool[lane] -= dt;
                if (this.cool[lane] <= 0) {
                    this.lanes[lane] = { kind: this.rng() < 0.5 ? 'cheap' : 'picky', pos: 0 };
                }
            }
        }
        if (this.heat <= 0) { this.finish('crowd'); return; }
        if (this.t >= STALL_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^call_([01])$/.exec(id);
        if (!m) return;
        const lane = Number(m[1]);
        const c = this.lanes[lane];
        if (!c) return;
        const [lo, hi] = WINDOW[c.kind];
        if (c.pos >= lo && c.pos <= hi) {
            this.sales += 1;
            this.heat = Math.min(1, this.heat + HEAT_SALE);
            this.coin = 0.4;
            this.lanes[lane] = null;
            this.cool[lane] = SPAWN_MIN + this.rng() * SPAWN_RANGE;
            if (this.sales >= STALL_GOAL) this.finish('clear');
        } else {
            this.heat = Math.max(0, this.heat - HEAT_MISS);
            if (this.heat <= 0) this.finish('crowd');
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.heat >= 0.5 ? 'success' : 'draw';
        else if (why === 'timeout' && this.sales >= 3) outcome = 'draw';
        this.done = { outcome, bonusRatio: Math.min(1, this.sales / STALL_GOAL), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'c0', visible: !!this.lanes[0], dx: (this.lanes[0]?.pos ?? 0) * 0.3, tint: this.lanes[0]?.kind === 'picky' ? 'item3' : 'item1' },
            { id: 'c1', visible: !!this.lanes[1], dx: -(this.lanes[1]?.pos ?? 0) * 0.3, tint: this.lanes[1]?.kind === 'picky' ? 'item3' : 'item1' },
            { id: 'heat', value: this.heat },
            { id: 'coin', visible: this.coin > 0, value: this.coin / 0.4 },
        ];
        return {
            parts,
            statusKey: 'life.play.street_stall.status', statusArgs: [String(this.sales), String(STALL_GOAL), String(Math.round(this.heat * 100))],
            progress: clamp(this.sales / STALL_GOAL, 0, 1),
            twistKey: 'life.play.street_stall.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STALL_ENTRY: SkillPlayEntry = { def: STALL_DEF, create: (rng) => new StreetStallInstance(rng) };
