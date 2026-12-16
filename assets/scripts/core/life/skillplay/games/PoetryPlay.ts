// @spec-source → 生活技能專屬玩法企劃表 poetry（作詩）；PROG-2-12013
/**
 * PoetryPlay — 作詩「拼詩押韻」
 * 池中有 6 個字塊（每塊帶一種韻部顏色）。每句依序點 4 個字塊排成一句，句尾字要押本局的韻腳。
 * 連兩句都押韻算成功；一句押韻算平手；30 秒內沒排完算失敗。
 * 專屬變化：每局韻腳不同（紅／綠／藍三部之一）；每句的字塊池都保證有 2 塊押韻。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const POEM_TILES = 6;
export const POEM_LINE = 4;
export const POEM_LINES = 2;
const RHYME_CLASSES = 3;
const CLASS_TINT: readonly PartTint[] = ['item0', 'item1', 'item4'];
/** 三個韻部（紅／綠／藍）的字：每塊字塊帶一個字，韻腳字才上色 */
export const RHYME_CHARS: readonly (readonly string[])[] = [
    ['山', '寒', '關', '間', '還'],
    ['流', '秋', '舟', '愁', '休'],
    ['長', '江', '光', '鄉', '涼'],
];
/** 每題一句固定正解（自編短句）：末字屬該韻部。順序全對才算佳句 */
export const POEM_LINES_BY_CLASS: readonly (readonly string[])[] = [
    ['白雲繞山', '月落天寒', '春風過關', '歸人未還'],
    ['落葉知秋', '夜泊孤舟', '江水東流', '茶罷小休'],
    ['水闊天長', '月映波光', '夢回故鄉', '秋風送涼'],
];
const SLOT_X0 = 0.1;
const SLOT_W = 0.2;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'paper_poem', sprite: 'life/skill-art/popups/poetry', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '作詩彈出插圖（詩箋與硯台）' },
    { id: 'rhyme', slot: 'target', shape: 'rhyme_card', source: 'vector', fx: 0.72, fy: 0.82, fw: 0.2, fh: 0.12, missingArt: '韻腳牌（三種韻色）' },
    { id: 'ink', slot: 'feedback', shape: 'ink_dot', source: 'vector', fx: 0, fy: 0.62, fw: 0.1, fh: 0.1, missingArt: '墨點（落筆回饋，兩幀）' },
];
const controls: PlayControl[] = [];
for (let i = 0; i < POEM_TILES; i++) {
    const fx = 0.08 + (i % 3) * 0.3;
    const fy = 0.06 + Math.floor(i / 3) * 0.24;
    art.push({ id: `t${i}`, slot: 'tool', shape: 'word_tile', source: 'vector', fx, fy, fw: 0.26, fh: 0.2, ...(i === 0 ? { missingArt: '字塊（木牌或瓦當，三色韻部）' } : {}) });
    controls.push({ id: `t${i}`, labelKey: '', kind: 'tap', shape: 'word_tile', fx, fy, fw: 0.26, fh: 0.2 });
}
for (let k = 0; k < POEM_LINE; k++) {
    art.push({ id: `s${k}`, slot: 'target', shape: 'word_tile', source: 'vector', fx: SLOT_X0 + k * SLOT_W, fy: 0.64, fw: SLOT_W * 0.8, fh: 0.14 });
}

export const POETRY_DEF: SkillPlayDef = {
    skillId: 'poetry', nameKey: 'life.play.poetry.name', hintKey: 'life.play.poetry.hint2',
    coreOp: '把字塊排成通順的四字句，句尾字要押韻；順序全對才算佳句',
    twist: '每局韻腳不同（紅、綠、藍三部之一）；每題有一句固定正解，順序全對才算佳句',
    expGame: 'calligraphy', durationSec: 30, art, controls,
};

class PoetryInstance implements SkillPlayInstance {
    private t = 0;
    private readonly rhyme: number;
    private pool: (string | null)[] = [];
    private line = '';
    private picked: string[] = [];
    private shown: string[] = [];
    private lineIdx = 0;
    private rhymed = 0;
    private perfect = 0;
    private lastSlot = -1;
    private usedLines: string[] = [];
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.rhyme = Math.floor(rng() * RHYME_CLASSES) % RHYME_CLASSES;
        this.newPool();
    }

    private pick<T>(list: readonly T[]): T { return list[Math.floor(this.rng() * list.length) % list.length]; }

    /** 每句出一題：固定正解的四個字＋一個同韻干擾字＋一個別韻干擾字，洗牌 */
    private newPool(): void {
        const cands = POEM_LINES_BY_CLASS[this.rhyme].filter((l) => !this.usedLines.includes(l));
        this.line = this.pick(cands.length ? cands : POEM_LINES_BY_CLASS[this.rhyme]);
        this.usedLines.push(this.line);
        const used = new Set<string>(this.line.split(''));
        const sameDecoy = this.pick(RHYME_CHARS[this.rhyme].filter((c) => !used.has(c)));
        used.add(sameDecoy);
        const other = (this.rhyme + 1 + Math.floor(this.rng() * (RHYME_CLASSES - 1))) % RHYME_CLASSES;
        const otherDecoy = this.pick(RHYME_CHARS[other].filter((c) => !used.has(c)));
        const tiles = [...this.line.split(''), sameDecoy, otherDecoy];
        for (let i = tiles.length - 1; i > 0; i--) {
            const j = Math.floor(this.rng() * (i + 1)) % (i + 1);
            [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
        }
        this.pool = tiles;
        this.picked = [];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= POETRY_DEF.durationSec) this.finish('timeout', 'fail', 0);
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^t(\d+)$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        const ch = this.pool[i];
        if (ch === null || ch === undefined) return;
        this.pool[i] = null;
        this.picked.push(ch);
        this.lastSlot = this.picked.length - 1;
        if (this.picked.length < POEM_LINE) return;
        if (RHYME_CHARS[this.rhyme].includes(ch)) this.rhymed += 1;
        if (this.picked.join('') === this.line) this.perfect += 1;
        this.shown = this.picked.slice();
        this.lineIdx += 1;
        if (this.lineIdx >= POEM_LINES) {
            // 押韻就算過；兩句順序都全對才是「佳句」（success、多給熟練度）
            if (this.perfect === POEM_LINES) this.finish('lines', 'success', 0.8);
            else if (this.rhymed === POEM_LINES) this.finish('lines', 'draw', 0.3);
            else if (this.rhymed === 1) this.finish('lines', 'draw', 0.15);
            else this.finish('lines', 'fail', 0);
        } else {
            this.newPool();
        }
    }

    private finish(why: string, outcome: PlayResult['outcome'], bonus: number): void {
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    view(): PlayView {
        const rhymes = (ch: string | undefined): boolean => ch !== undefined && RHYME_CHARS[this.rhyme].includes(ch);
        const parts: PartState[] = [];
        this.pool.forEach((ch, i) => parts.push({ id: `t${i}`, visible: ch !== null, tint: rhymes(ch ?? undefined) ? CLASS_TINT[this.rhyme] : 'none', text: ch ?? '' }));
        const showPrev = this.picked.length === 0 && this.shown.length > 0;
        for (let k = 0; k < POEM_LINE; k++) {
            const txt = showPrev ? this.shown[k] : this.picked[k];
            const has = txt !== undefined;
            parts.push({ id: `s${k}`, visible: true, tint: !has ? 'gray' : k === POEM_LINE - 1 && rhymes(txt) ? CLASS_TINT[this.rhyme] : 'none', text: txt ?? '' });
        }
        parts.push({ id: 'rhyme', tint: CLASS_TINT[this.rhyme], text: RHYME_CHARS[this.rhyme][0] });
        const ix = this.lastSlot >= 0 ? SLOT_X0 + this.lastSlot * SLOT_W : 0;
        parts.push({ id: 'ink', dx: ix, dy: 0, visible: this.lastSlot >= 0 });
        return {
            parts,
            statusKey: 'life.play.poetry.status', statusArgs: [String(Math.min(this.lineIdx + 1, POEM_LINES)), String(POEM_LINES)],
            twistKey: `life.play.poetry.twist.r${this.rhyme}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const POETRY_ENTRY: SkillPlayEntry = { def: POETRY_DEF, create: (rng) => new PoetryInstance(rng) };
