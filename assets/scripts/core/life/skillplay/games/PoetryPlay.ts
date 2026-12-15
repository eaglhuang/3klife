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
    coreOp: '從字塊依序挑四字排成一句，句尾字要押韻',
    twist: '每局韻腳不同（紅、綠、藍三部之一）；每句池中保證有押韻字塊',
    expGame: 'calligraphy', durationSec: 30, art, controls,
};

class PoetryInstance implements SkillPlayInstance {
    private t = 0;
    private readonly rhyme: number;
    private pool: (number | null)[] = [];
    private chars: string[] = [];
    private picked: string[] = [];
    private shown: string[] = [];
    private picks: number[] = [];
    private lineIdx = 0;
    private good = 0;
    private lastSlot = -1;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.rhyme = Math.floor(rng() * RHYME_CLASSES) % RHYME_CLASSES;
        this.newPool();
    }

    /** 每句重抽字塊池：保證 2 塊押韻，其餘隨機，最後洗牌 */
    private newPool(): void {
        const cls: number[] = [this.rhyme, this.rhyme];
        while (cls.length < POEM_TILES) cls.push((this.rhyme + 1 + Math.floor(this.rng() * (RHYME_CLASSES - 1))) % RHYME_CLASSES);
        for (let i = cls.length - 1; i > 0; i--) {
            const j = Math.floor(this.rng() * (i + 1)) % (i + 1);
            [cls[i], cls[j]] = [cls[j], cls[i]];
        }
        this.pool = cls;
        this.picks = [];
        this.picked = [];
        const used = new Set<string>();
        this.chars = cls.map((c) => {
            const list = RHYME_CHARS[c].filter((ch) => !used.has(ch));
            const ch = list[Math.floor(this.rng() * list.length) % list.length];
            used.add(ch);
            return ch;
        });
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= POETRY_DEF.durationSec) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^t(\d+)$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        const c = this.pool[i];
        if (c === null || c === undefined) return;
        this.pool[i] = null;
        this.picks.push(c);
        this.picked.push(this.chars[i]);
        this.lastSlot = this.picks.length - 1;
        if (this.picks.length < POEM_LINE) return;
        if (c === this.rhyme) this.good += 1;
        this.shown = this.picked.slice();
        this.lineIdx += 1;
        if (this.lineIdx >= POEM_LINES) {
            this.finish('lines', this.good === POEM_LINES ? 'success' : this.good === 1 ? 'draw' : 'fail');
        } else {
            this.newPool();
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 0.6 : outcome === 'draw' ? 0.2 : 0;
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        this.pool.forEach((c, i) => parts.push({ id: `t${i}`, visible: c !== null, tint: c === null || c !== this.rhyme ? 'none' : CLASS_TINT[c], text: this.chars[i] }));
        for (let k = 0; k < POEM_LINE; k++) {
            const has = k < this.picks.length || (this.picks.length === 0 && this.shown.length > 0);
            const txt = k < this.picks.length ? this.picked[k] : this.picks.length === 0 ? this.shown[k] : undefined;
            parts.push({ id: `s${k}`, visible: has, tint: has && k === POEM_LINE - 1 && txt !== undefined && this.shownRhymes(k) ? CLASS_TINT[this.rhyme] : 'none', text: txt ?? '' });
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

    private shownRhymes(k: number): boolean {
        const ch = k < this.picks.length ? this.picked[k] : this.shown[k];
        return RHYME_CHARS[this.rhyme].includes(ch);
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const POETRY_ENTRY: SkillPlayEntry = { def: POETRY_DEF, create: (rng) => new PoetryInstance(rng) };
