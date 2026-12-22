// @spec-source → 生活技能專屬玩法企劃表 divination（算命）；PROG-2-12013
/**
 * DivinationPlay — 算命「卜卦選象」
 * 每卦翻開 3 張卦牌，每張牌吉（+1）或凶（−1）；帶「反」字的牌，要把牌面的吉凶對調來算。
 * 三張全翻開後，依加總的吉凶（正吉負凶）選「吉」或「凶」。解對幾卦算成功／平手見設定檔。
 * 專屬變化：每局卦牌與反轉隨機；卦牌未全翻前不能下結論。
 */
import tuning from '../../../../../resources/data/skill-play-divination.json';
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

const ROUNDS: number = tuning.rounds;
const CARDS = 3;
const DUR: number = tuning.durationSec;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', sprite: 'life/skill-art/popups/divination', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '卜卦彈出插圖（龜甲與籤筒）' },
    { id: 'shell', slot: 'tool', shape: 'turtle_shell', source: 'vector', fx: 0.05, fy: 0.64, fw: 0.42, fh: 0.24, missingArt: '龜甲（燒灼紋路，可分三塊）' },
    { id: 'tube', slot: 'tool', shape: 'lot_tube', source: 'vector', fx: 0.55, fy: 0.64, fw: 0.4, fh: 0.24, missingArt: '籤筒（竹製，附籤）' },
    { id: 'glow', slot: 'feedback', shape: 'gold_glow', source: 'vector', fx: 0.3, fy: 0.2, fw: 0.4, fh: 0.5, missingArt: '金光（卦成時的光暈，兩幀）' },
];
const controls: PlayControl[] = [];
for (let i = 0; i < CARDS; i++) {
    const fx = 0.08 + i * 0.3;
    art.push({ id: `card${i}`, slot: 'target', shape: 'oracle_card', source: 'vector', fx, fy: 0.24, fw: 0.24, fh: 0.36, ...(i === 0 ? { missingArt: '卦牌（正面吉、凶兩式，背面共用）' } : {}) });
    controls.push({ id: `card${i}`, labelKey: '', kind: 'tap', shape: 'oracle_card', fx, fy: 0.24, fw: 0.24, fh: 0.36 });
}
controls.push({ id: 'good', labelKey: 'life.play.divination.good', kind: 'tap', shape: 'button', fx: 0.1, fy: 0.02, fw: 0.36, fh: 0.16, tint: 'gray' });
controls.push({ id: 'bad', labelKey: 'life.play.divination.bad', kind: 'tap', shape: 'button', fx: 0.54, fy: 0.02, fw: 0.36, fh: 0.16, tint: 'gray' });

export const DIVINATION_DEF: SkillPlayDef = {
    skillId: 'divination', nameKey: 'life.play.divination.name', hintKey: 'life.play.divination.hint2',
    coreOp: '翻開三張卦牌，依加總的吉凶選「吉」或「凶」',
    twist: '卦牌有反轉，會把吉凶對調；三張未全翻開不能下結論',
    expGame: 'medicine', durationSec: DUR, art, controls,
};

class DivinationInstance implements SkillPlayInstance {
    private t = 0;
    private round = 0;
    private pol: number[] = [];
    private revealed: boolean[] = [];
    private reversed: boolean[] = [];
    private wins = 0;
    private lastReveal = -1;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) { this.dealRound(); }

    private dealRound(): void {
        this.pol = []; this.revealed = []; this.reversed = [];
        for (let i = 0; i < CARDS; i++) {
            this.pol.push(this.rng() < 0.5 ? 1 : -1);
            this.reversed.push(this.rng() < 0.35);
            this.revealed.push(false);
        }
        this.lastReveal = -1;
    }

    /** 牌面吉凶：反轉牌對調 */
    private face(i: number): number { return this.reversed[i] ? -this.pol[i] : this.pol[i]; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= DUR) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^card(\d)$/.exec(id);
        if (m) {
            const i = Number(m[1]);
            if (i < 0 || i >= CARDS || this.revealed[i]) return;
            this.revealed[i] = true;
            this.lastReveal = i;
            return;
        }
        if (id !== 'good' && id !== 'bad') return;
        if (!this.revealed.every(Boolean)) return;
        const net = this.revealed.reduce((s, _, i) => s + this.face(i), 0);
        const answer = net > 0 ? 'good' : 'bad';
        if (id === answer) this.wins += 1;
        this.round += 1;
        if (this.round >= ROUNDS) {
            this.finish('readings', this.wins >= tuning.successWins ? 'success' : this.wins >= tuning.drawWins ? 'draw' : 'fail');
        } else {
            this.dealRound();
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 0.5 : outcome === 'draw' ? 0.15 : 0;
        this.done = { outcome, bonusRatio: bonus, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let i = 0; i < CARDS; i++) {
            const shown = this.revealed[i];
            parts.push({ id: `card${i}`, tint: shown ? (this.pol[i] > 0 ? 'good' : 'bad') : 'none', text: shown ? `${this.reversed[i] ? '反·' : ''}${this.pol[i] > 0 ? '吉' : '凶'}` : '？' });
        }
        // 三張沒翻完不能下結論：吉／凶鈕變灰
        const ready = this.revealed.every(Boolean);
        parts.push({ id: 'good', tint: ready ? 'good' : 'gray' }, { id: 'bad', tint: ready ? 'bad' : 'gray' });
        // 金光標出剛翻開的反轉牌（牌面是原本的吉凶，玩家自己對調）
        const r = this.lastReveal;
        parts.push({ id: 'glow', dx: Math.max(0, r) * 0.3 - 0.22, dy: 0, visible: r >= 0 && this.reversed[r] });
        return {
            parts,
            statusKey: 'life.play.divination.status', statusArgs: [String(Math.min(this.round + 1, ROUNDS)), String(ROUNDS), String(this.revealed.filter(Boolean).length)],
            twistKey: 'life.play.divination.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const DIVINATION_ENTRY: SkillPlayEntry = { def: DIVINATION_DEF, create: (rng) => new DivinationInstance(rng) };
