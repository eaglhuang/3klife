// @spec-source → 生活技能專屬玩法企劃表 riddles（猜謎）；PROG-2-12013
/**
 * RiddlesPlay — 猜燈謎「看謎面選燈」
 * 掛著四盞彩燈（紅、橙、綠、藍），每盞寫著一個答案。看謎面，在限時內點中答案那盞。
 * 題數、限時、成功與平手的答對數見設定檔（四題全對成功、對三題平手、其餘失敗）。
 * 專屬變化：每題限時見設定檔（逾時算錯）；答錯後之後的題會多掛一盞黑燈，那是干擾，點了就錯。
 */
import tuning from '../../../../../resources/data/skill-play-riddles.json';
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const TOTAL: number = tuning.total;
export const PER_RIDDLE: number = tuning.perRiddleSec;
/** 題庫：每題的正確燈號（0 紅、1 橙、2 綠、3 藍）；題目文字與燈面答案在 i18n life.play.riddles.q／opt */
export const RIDDLE_ANSWER: readonly number[] = [0, 1, 3, 1];
const RIDDLE_COUNT = RIDDLE_ANSWER.length;
const LANTERN_TINT: readonly PartTint[] = ['item0', 'item2', 'item1', 'item4'];
export const DECOY = 4;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'paper_poem', sprite: 'life/skill-art/popups/riddles', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '猜燈謎彈出插圖（燈市與謎條）' },
    { id: 'riddle', slot: 'target', shape: 'scroll_hook', source: 'vector', fx: 0.1, fy: 0.12, fw: 0.8, fh: 0.22, missingArt: '謎條（寫有謎面的卷軸）' },
    { id: 'flame', slot: 'feedback', shape: 'lantern', source: 'vector', fx: 0.3, fy: 0.02, fw: 0.4, fh: 0.12, missingArt: '燈火（燈芯，三幀閃爍）' },
];
const controls: PlayControl[] = [];
for (let i = 0; i <= DECOY; i++) {
    const fx = 0.06 + i * 0.18;
    art.push({ id: `lan${i}`, slot: 'tool', shape: 'lantern', source: 'vector', fx, fy: 0.5, fw: 0.14, fh: 0.3, ...(i === 0 ? { missingArt: '燈籠（紅、橙、綠、藍、黑五色，附流蘇）' } : {}) });
    controls.push({ id: `lan${i}`, labelKey: '', kind: 'tap', shape: 'lantern', fx, fy: 0.5, fw: 0.14, fh: 0.3 });
}

export const RIDDLES_DEF: SkillPlayDef = {
    skillId: 'riddles', nameKey: 'life.play.riddles.name', hintKey: 'life.play.riddles.hint2',
    coreOp: '看謎面，限時內點中答案那盞燈',
    twist: '四題全對才成功，錯一題平手；每題限時，答錯後會多掛一盞黑燈干擾',
    expGame: 'timing', durationSec: TOTAL * PER_RIDDLE + 3, art, controls,
};

class RiddlesInstance implements SkillPlayInstance {
    private t = 0;
    private readonly order: number[] = [];
    private idx = 0;
    private left = PER_RIDDLE;
    private correct = 0;
    private decoyOn = false;
    private lastHit = -1;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const pool = Array.from({ length: RIDDLE_COUNT }, (_, i) => i);
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1)) % (i + 1);
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        this.order = pool.slice(0, TOTAL);
    }

    private get riddle(): number { return this.order[this.idx]; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.left -= dt;
        if (this.left <= 0) this.advance(false);
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^lan(\d)$/.exec(id);
        if (!m) return;
        const i = Number(m[1]);
        if (i === DECOY) {
            if (this.decoyOn) this.advance(false);
            return;
        }
        this.lastHit = i;
        this.advance(i === RIDDLE_ANSWER[this.riddle]);
    }

    private advance(ok: boolean): void {
        if (ok) this.correct += 1; else this.decoyOn = true;
        this.idx += 1;
        this.left = PER_RIDDLE;
        if (this.idx >= TOTAL) {
            this.done = {
                outcome: this.correct >= tuning.successCorrect ? 'success' : this.correct >= tuning.drawCorrect ? 'draw' : 'fail',
                bonusRatio: this.correct >= tuning.successCorrect ? 0.6 : this.correct >= tuning.drawCorrect ? 0.25 : 0,
                endedBy: 'riddles',
            };
        }
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let i = 0; i < DECOY; i++) parts.push({ id: `lan${i}`, tint: LANTERN_TINT[i] });
        parts.push({ id: `lan${DECOY}`, tint: 'black', visible: this.decoyOn });
        parts.push({ id: 'flame', visible: this.lastHit >= 0, tint: 'hot' });
        const cur = this.done ? this.order[TOTAL - 1] : this.riddle;
        return {
            parts,
            statusKey: `life.play.riddles.opt${cur}`,
            statusArgs: [String(Math.min(this.idx + 1, TOTAL))],
            twistKey: `life.play.riddles.q${cur}`,
            twistArgs: [String(Math.ceil(Math.max(this.left, 0)))],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const RIDDLES_ENTRY: SkillPlayEntry = { def: RIDDLES_DEF, create: (rng) => new RiddlesInstance(rng) };
