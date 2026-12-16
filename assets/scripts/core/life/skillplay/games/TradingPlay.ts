// @spec-source → 生活技能專屬玩法企劃表 trading（做買賣的／採買裝籃）；PROG-2-12013
/**
 * TradingPlay — 做買賣的「採買裝籃」
 * 四種貨品，點一下放進籃子，再點一下取出；籃子容量五格（貨品佔 1～3 格），放不下就不能裝。
 * 按「成交」結算：籃中貨值達最佳組合的九成成功，七成以上平手。
 * 專屬變化：每局隨機行情，其中一種貨品價格大漲（看狀態列的報價）。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const TRADE_CAP = 5;
export const TRADE_OK = 0.9;
export const TRADE_DRAW = 0.7;
const HOT_MUL = 1.6;
const COIN_SEC = 0.4;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'street_wall', sprite: 'life/skill-art/popups/trading', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'stall', slot: 'target', shape: 'stall_table', source: 'vector', fx: 0.08, fy: 0.46, fw: 0.84, fh: 0.3, missingArt: '貨品' },
    { id: 'basket', slot: 'tool', shape: 'goods_basket', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.2, missingArt: '容量條' },
    { id: 'coins', slot: 'feedback', shape: 'coin_stack', source: 'vector', fx: 0.66, fy: 0.3, fw: 0.2, fh: 0.2, missingArt: '銅錢閃光' },
];
const controls: PlayControl[] = [
    ...[0, 1, 2, 3].map((i): PlayControl => ({
        id: `g${i}`, labelKey: `life.play.trading.g${i}`, kind: 'tap', shape: 'goods', fx: 0.03 + i * 0.24, fy: 0.22, fw: 0.2, fh: 0.2, tint: `item${i}` as PlayControl['tint'],
    })),
    { id: 'clear', labelKey: 'life.play.trading.clear', kind: 'tap', shape: 'button', fx: 0.03, fy: 0.02, fw: 0.3, fh: 0.16 },
    { id: 'sell', labelKey: 'life.play.trading.sell', kind: 'tap', shape: 'coin_stack', fx: 0.66, fy: 0.02, fw: 0.31, fh: 0.16 },
];

export const TRADE_DEF: SkillPlayDef = {
    skillId: 'trading', nameKey: 'life.play.trading.name', hintKey: 'life.play.trading.hint',
    coreOp: '點貨品放進籃子，不超過容量，按成交結算',
    twist: '每局隨機行情，其中一種貨品價格大漲',
    expGame: 'pack', durationSec: 30, art, controls,
};

function pickIdx(rng: () => number, n: number): number { return Math.floor(rng() * n) % n; }

class TradingInstance implements SkillPlayInstance {
    private t = 0;
    private coin = 0;
    private over = 0;
    private done: PlayResult | null = null;
    private readonly price: number[] = [];
    private readonly weight: number[] = [];
    private readonly hot: number;
    private readonly best: number;
    private readonly basket = new Set<number>();

    constructor(rng: () => number) {
        this.hot = pickIdx(rng, 4);
        for (let i = 0; i < 4; i++) {
            const base = 10 + Math.floor(rng() * 31);
            this.price.push(i === this.hot ? Math.round(base * HOT_MUL) : base);
            this.weight.push(1 + pickIdx(rng, 3));
        }
        let best = 0;
        for (let mask = 0; mask < 16; mask++) {
            let w = 0; let v = 0;
            for (let i = 0; i < 4; i++) if (mask & (1 << i)) { w += this.weight[i]; v += this.price[i]; }
            if (w <= TRADE_CAP && v > best) best = v;
        }
        this.best = best;
    }

    private load(): number { let w = 0; for (const i of this.basket) w += this.weight[i]; return w; }
    private value(): number { let v = 0; for (const i of this.basket) v += this.price[i]; return v; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.coin = Math.max(0, this.coin - dt);
        if (this.t >= TRADE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (id === 'clear') { this.basket.clear(); return; }
        if (id === 'sell') { this.finish('sold'); return; }
        const m = /^g([0-3])$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        if (this.basket.has(i)) { this.basket.delete(i); return; }
        if (this.load() + this.weight[i] > TRADE_CAP) { this.over += 1; return; }
        this.basket.add(i);
        this.coin = COIN_SEC;
    }

    private finish(why: string): void {
        const ratio = this.value() / this.best;
        let outcome: PlayResult['outcome'] = 'fail';
        if (ratio >= TRADE_OK) outcome = 'success';
        else if (ratio >= TRADE_DRAW) outcome = 'draw';
        this.done = { outcome, bonusRatio: Math.min(1, ratio), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'basket', value: this.load() / TRADE_CAP },
            { id: 'coins', visible: this.coin > 0, value: this.coin / COIN_SEC },
        ];
        return {
            parts,
            statusKey: 'life.play.trading.status',
            statusArgs: [...this.price.map(String), String(this.value()), String(this.load()), String(TRADE_CAP)],
            twistKey: 'life.play.trading.twist', twistArgs: [String(this.hot + 1)],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const TRADE_ENTRY: SkillPlayEntry = { def: TRADE_DEF, create: (rng) => new TradingInstance(rng) };
