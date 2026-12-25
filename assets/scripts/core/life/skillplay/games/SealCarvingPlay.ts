// @spec-source → 生活技能專屬玩法企劃表 seal_carving（刻章）；PROG-2-12013
/**
 * SealCarvingPlay — 刻章「刻章去料」
 * 印面是 6×6 的格子：紅點是要刻掉的廢料，黑線是字的筆畫（要保留），空白格本來就是石面（點了無效）。
 * 點紅點刻掉廢料；誤刻到筆畫就斷一筆（刻壞）。刻壞三次就失敗。
 * 全部紅點刻掉且筆畫完整算成功；刻掉全部但有 1～2 處刻壞算平手。25 秒內沒刻完算失敗。
 * 專屬變化：每局印文隨機（姓名章或閒章）；印面的字形與廢料位置隨機。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const SEAL_SIZE = 6;
const N = SEAL_SIZE * SEAL_SIZE;
const KEEP_CELLS = 10;
const WASTE_CELLS = 14;
const MAX_NICKS = 3;
const DUR = 25;

type Kind = 'keep' | 'waste' | 'blank';

const BOARD = { fx: 0.2, fy: 0.1, fw: 0.6, fh: 0.8 };
const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'seal_stone', sprite: 'life/skill-art/popups/seal_carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '刻章彈出插圖（印石與印泥）' },
    { id: 'face', slot: 'target', shape: 'seal_stone', source: 'vector', fx: BOARD.fx, fy: BOARD.fy, fw: BOARD.fw, fh: BOARD.fh, missingArt: '印石印面（石紋）' },
];
const controls: PlayControl[] = [];
const cw = BOARD.fw / SEAL_SIZE;
const ch = BOARD.fh / SEAL_SIZE;
for (let i = 0; i < N; i++) {
    const fx = BOARD.fx + (i % SEAL_SIZE) * cw;
    const fy = BOARD.fy + Math.floor(i / SEAL_SIZE) * ch;
    art.push({ id: `cell${i}`, slot: 'tool', shape: 'seal_cell', source: 'vector', fx, fy, fw: cw, fh: ch, ...(i === 0 ? { missingArt: '印面格（筆畫、廢料、石面三態）' } : {}) });
    controls.push({ id: `cell${i}`, labelKey: '', kind: 'tap', shape: 'seal_cell', fx, fy, fw: cw, fh: ch });
}
art.push({ id: 'chisel', slot: 'feedback', shape: 'chisel', source: 'vector', fx: 0, fy: 0, fw: 0.12, fh: 0.12, missingArt: '刻刀（刀尖與木柄）' });
art.push({ id: 'dust', slot: 'feedback', shape: 'stone_dust', source: 'vector', fx: 0, fy: 0, fw: cw, fh: ch, missingArt: '石屑（崩落的碎屑，兩幀）' });

export const SEAL_DEF: SkillPlayDef = {
    skillId: 'seal_carving', nameKey: 'life.play.seal.name', hintKey: 'life.play.seal.hint',
    coreOp: '點紅色廢料刻掉，避開黑色筆畫',
    twist: '隨機印文（姓名章或閒章）；印面字形與廢料位置隨機',
    expGame: 'smithing', durationSec: DUR, art, controls,
};

/** 印文字形（由上到下 6 列，# 為筆畫；每個字剛好 KEEP_CELLS 格） */
export const SEAL_GLYPHS: readonly (readonly string[])[] = [
    ['..#...', '..#...', '#####.', '..#...', '..#...', '..#...'], // 十
    ['......', '.####.', '..#...', '..#...', '####..', '......'], // 工
    ['......', '.###..', '.#.#..', '.#.#..', '.###..', '......'], // 口
    ['#####.', '..#...', '..#...', '..#...', '..#...', '..#...'], // 丁
    ['.###..', '......', '.##...', '......', '#####.', '......'], // 三
];

/** 字形轉成格子索引（格子列 0 在最下面） */
export function sealGlyphCells(glyph: readonly string[]): number[] {
    const out: number[] = [];
    glyph.forEach((row, r) => {
        for (let x = 0; x < SEAL_SIZE; x++) if (row[x] === '#') out.push((SEAL_SIZE - 1 - r) * SEAL_SIZE + x);
    });
    return out;
}

/** 筆畫格與哪幾邊的筆畫相連：上 1、右 2、下 4、左 8 */
export function sealLinks(isStroke: (i: number) => boolean, i: number): number {
    const x = i % SEAL_SIZE;
    const y = Math.floor(i / SEAL_SIZE);
    return (y < SEAL_SIZE - 1 && isStroke(i + SEAL_SIZE) ? 1 : 0)
        | (x < SEAL_SIZE - 1 && isStroke(i + 1) ? 2 : 0)
        | (y > 0 && isStroke(i - SEAL_SIZE) ? 4 : 0)
        | (x > 0 && isStroke(i - 1) ? 8 : 0);
}

/** 筆畫排成一個字形；其餘格子隨機打散出 WASTE 個廢料，剩下空白 */
function dealCells(rng: () => number): Kind[] {
    const glyph = SEAL_GLYPHS[Math.floor(rng() * SEAL_GLYPHS.length) % SEAL_GLYPHS.length];
    const keep = new Set(sealGlyphCells(glyph));
    const rest: Kind[] = [];
    for (let i = 0; i < N - keep.size; i++) rest.push(i < WASTE_CELLS ? 'waste' : 'blank');
    for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1)) % (i + 1);
        [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    let n = 0;
    return Array.from({ length: N }, (_, i): Kind => (keep.has(i) ? 'keep' : rest[n++]));
}

class SealCarvingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly kinds: Kind[];
    private readonly state: ('idle' | 'carved' | 'nicked')[];
    private carved = 0;
    private nicks = 0;
    private last = -1;
    private readonly isName: boolean;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.kinds = dealCells(rng);
        this.state = new Array<'idle' | 'carved' | 'nicked'>(N).fill('idle');
        this.isName = rng() < 0.5;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= DUR) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^cell(\d+)$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        if (i < 0 || i >= N || this.state[i] !== 'idle') return;
        const k = this.kinds[i];
        if (k === 'blank') return;
        this.last = i;
        if (k === 'waste') {
            this.state[i] = 'carved';
            this.carved += 1;
        } else {
            this.state[i] = 'nicked';
            this.nicks += 1;
            if (this.nicks >= MAX_NICKS) { this.finish('crack', 'fail'); return; }
        }
        if (this.carved === WASTE_CELLS) {
            this.finish('carved', this.nicks === 0 ? 'success' : 'draw');
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 0.6 : outcome === 'draw' ? 0.2 : 0;
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = this.kinds.map((k, i): PartState => {
            const s = this.state[i];
            if (s === 'carved') return { id: `cell${i}`, tint: 'white' };
            const links = k === 'keep' ? sealLinks((j) => this.kinds[j] === 'keep', i) : 0;
            if (s === 'nicked') return { id: `cell${i}`, tint: 'gold', value: links };
            return { id: `cell${i}`, tint: k === 'keep' ? 'black' : k === 'waste' ? 'bad' : 'none', value: links };
        });
        const lx = this.last >= 0 ? BOARD.fx + (this.last % SEAL_SIZE) * cw : 0;
        const ly = this.last >= 0 ? BOARD.fy + Math.floor(this.last / SEAL_SIZE) * ch : 0;
        parts.push({ id: 'chisel', dx: lx, dy: ly, visible: this.last >= 0 });
        parts.push({ id: 'dust', dx: lx, dy: ly, visible: this.last >= 0 && this.state[this.last] === 'carved' });
        return {
            parts,
            statusKey: 'life.play.seal.status',
            statusArgs: [String(this.carved), String(WASTE_CELLS), String(this.nicks)],
            twistKey: this.isName ? 'life.play.seal.twist.name' : 'life.play.seal.twist.leisure', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SEAL_ENTRY: SkillPlayEntry = { def: SEAL_DEF, create: (rng) => new SealCarvingInstance(rng) };
