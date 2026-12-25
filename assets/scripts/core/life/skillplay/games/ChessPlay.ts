// @spec-source → 生活技能專屬玩法企劃表 chess_art（棋藝）；PROG-2-12013
/**
 * ChessPlay — 棋藝「殘局連四」
 * 5×5 的小棋盤，先連成 4 子的人贏。開局已經有兩顆隨機的白子（殘局），玩家執黑先走，對手會搶贏、擋你的四連。
 * 專屬變化：每局殘局不同；棋盤下滿算和局；30 秒內沒分出勝負算輸。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';

export const CHESS_SIZE = 5;
export const CHESS_WIN = 4;
const N = CHESS_SIZE * CHESS_SIZE;
const AI_DELAY = 0.5;
type Cell = 0 | 1 | 2;

/** 棋盤格線（畫在各格中心，棋子落在交叉點上）：回傳 [x1, y1, x2, y2] 線段 */
export function chessGridLines(w: number, h: number, size = CHESS_SIZE): [number, number, number, number][] {
    const cw = w / size;
    const ch = h / size;
    const lines: [number, number, number, number][] = [];
    for (let i = 0; i < size; i++) {
        const x = cw * (i + 0.5);
        const y = ch * (i + 0.5);
        lines.push([x, ch * 0.5, x, h - ch * 0.5], [cw * 0.5, y, w - cw * 0.5, y]);
    }
    return lines;
}

const BOARD = { fx: 0.18, fy: 0.04, fw: 0.64, fh: 0.88 };
const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', sprite: 'life/skill-art/popups/chess_art', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '棋藝彈出插圖（棋盤與棋罐）' },
    { id: 'board', slot: 'target', shape: 'chess_board', source: 'vector', fx: BOARD.fx, fy: BOARD.fy, fw: BOARD.fw, fh: BOARD.fh, missingArt: '木紋棋盤（5×5 格線）' },
    { id: 'glow', slot: 'feedback', shape: 'move_glow', source: 'vector', fx: BOARD.fx, fy: BOARD.fy, fw: BOARD.fw / CHESS_SIZE, fh: BOARD.fh / CHESS_SIZE, missingArt: '落子光圈（兩幀）' },
];
const controls: PlayControl[] = [];
for (let i = 0; i < N; i++) {
    const cw = BOARD.fw / CHESS_SIZE;
    const ch = BOARD.fh / CHESS_SIZE;
    const fx = BOARD.fx + (i % CHESS_SIZE) * cw;
    const fy = BOARD.fy + Math.floor(i / CHESS_SIZE) * ch;
    art.push({ id: `c${i}`, slot: 'tool', shape: 'chess_stone', source: 'vector', fx, fy, fw: cw, fh: ch, ...(i === 0 ? { missingArt: '黑白棋子（圓潤，附高光）' } : {}) });
    controls.push({ id: `c${i}`, labelKey: '', kind: 'tap', shape: 'chess_cell', fx, fy, fw: cw, fh: ch });
}

export const CHESS_DEF: SkillPlayDef = {
    skillId: 'chess_art', nameKey: 'life.play.chess.name', hintKey: 'life.play.chess.hint',
    coreOp: '點棋盤格落黑子，先連成四子的人贏',
    twist: '每局隨機兩顆白子殘局；對手會搶贏、擋棋；下滿和局',
    expGame: 'timing', durationSec: 30, art, controls,
};

/** 取得所有長度 CHESS_WIN 的連線（格子索引陣列） */
function buildLines(): number[][] {
    const lines: number[][] = [];
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let y = 0; y < CHESS_SIZE; y++) for (let x = 0; x < CHESS_SIZE; x++) for (const [dx, dy] of dirs) {
        const ex = x + dx * (CHESS_WIN - 1);
        const ey = y + dy * (CHESS_WIN - 1);
        if (ex < 0 || ex >= CHESS_SIZE || ey < 0 || ey >= CHESS_SIZE) continue;
        lines.push(Array.from({ length: CHESS_WIN }, (_, k) => (y + dy * k) * CHESS_SIZE + x + dx * k));
    }
    return lines;
}
export const CHESS_LINES = buildLines();

export function chessWinner(board: readonly Cell[]): Cell {
    for (const l of CHESS_LINES) {
        const c = board[l[0]];
        if (c !== 0 && l.every((i) => board[i] === c)) return c;
    }
    return 0;
}

/** 對手選點：能贏就贏、要輸就擋，否則挑連線潛力最高者（同分由亂數決定） */
export function chessAiMove(board: readonly Cell[], rng: () => number): number {
    const empty: number[] = [];
    board.forEach((c, i) => { if (c === 0) empty.push(i); });
    for (const who of [2, 1] as const) {
        for (const i of empty) {
            const b = board.slice() as Cell[];
            b[i] = who;
            if (chessWinner(b) === who) return i;
        }
    }
    let best = -1;
    let pool: number[] = [];
    for (const i of empty) {
        let s = 0;
        for (const l of CHESS_LINES) {
            if (!l.includes(i)) continue;
            if (l.every((j) => board[j] !== 1)) s += 1 + l.filter((j) => board[j] === 2).length * 2;
            if (l.every((j) => board[j] !== 2)) s += l.filter((j) => board[j] === 1).length;
        }
        if (s > best) { best = s; pool = [i]; } else if (s === best) pool.push(i);
    }
    return pool[Math.floor(rng() * pool.length) % pool.length];
}

class ChessInstance implements SkillPlayInstance {
    private t = 0;
    private readonly board: Cell[] = new Array<Cell>(N).fill(0);
    private aiWait = 0;
    private last = -1;
    private done: PlayResult | null = null;
    private moves = 0;

    constructor(private readonly rng: () => number) {
        let placed = 0;
        while (placed < 2) {
            const i = Math.floor(rng() * N) % N;
            if (this.board[i] === 0) { this.board[i] = 2; placed += 1; }
        }
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.aiWait > 0) {
            this.aiWait -= dt;
            if (this.aiWait <= 0) this.aiPlay();
        }
        if (!this.done && this.t >= CHESS_DEF.durationSec) this.finish('lose', 'fail');
    }

    private aiPlay(): void {
        const i = chessAiMove(this.board, this.rng);
        this.board[i] = 2;
        this.last = i;
        this.judge();
    }

    private judge(): void {
        const w = chessWinner(this.board);
        if (w === 1) this.finish('clear', 'success');
        else if (w === 2) this.finish('lose', 'fail');
        else if (this.board.every((c) => c !== 0)) this.finish('draw', 'draw');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || this.aiWait > 0 || !/^c\d+$/.test(id)) return;
        const i = Number(id.slice(1));
        if (i < 0 || i >= N || this.board[i] !== 0) return;
        this.board[i] = 1;
        this.last = i;
        this.moves += 1;
        this.judge();
        if (!this.done) this.aiWait = AI_DELAY;
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        // 贏得越快獎勵越高：用越少步贏，加成越大
        const bonus = outcome === 'success' ? Math.max(0, 1 - (this.moves - 3) / 8) : 0;
        this.done = { outcome, bonusRatio: Math.min(1, bonus), endedBy: why };
    }

    view(): PlayView {
        const tintOf = (c: Cell): PartTint => (c === 1 ? 'black' : c === 2 ? 'white' : 'none');
        const parts: PartState[] = this.board.map((c, i) => ({ id: `c${i}`, tint: tintOf(c), visible: c !== 0 }));
        const lx = this.last >= 0 ? (this.last % CHESS_SIZE) * BOARD.fw / CHESS_SIZE : 0;
        const ly = this.last >= 0 ? Math.floor(this.last / CHESS_SIZE) * BOARD.fh / CHESS_SIZE : 0;
        parts.push({ id: 'glow', dx: lx, dy: ly, visible: this.last >= 0 });
        return {
            parts,
            statusKey: 'life.play.chess.status', statusArgs: [String(this.moves)],
            twistKey: 'life.play.chess.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const CHESS_ENTRY: SkillPlayEntry = { def: CHESS_DEF, create: (rng) => new ChessInstance(rng) };
