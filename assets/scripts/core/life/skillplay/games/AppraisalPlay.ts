// @spec-source → 生活技能專屬玩法企劃表 appraisal（估價的／鑑定真偽）；PROG-2-12013
/**
 * AppraisalPlay — 估價的「鑑定真偽」
 * 三件寶物，點選其一放到檯上，按住「放大鏡」細看；看滿才會露出破綻（贗品才有破綻）。
 * 可用「標記」在選中的寶物上蓋記號，最後按「定案」。標中贗品且已細看到破綻才算成功，
 * 標中贗品但沒細看是平手，標錯或逾時失敗。
 * 專屬變化：每局寶物組合隨機，贗品破綻的位置（看得出來的花紋）每局不同。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

const LENS_SEC = 2.0;
const FLAW_PLACES = ['neck', 'base', 'rim'] as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'street_wall', sprite: 'life/skill-art/popups/appraisal', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'table', slot: 'target', shape: 'stall_table', source: 'vector', fx: 0.1, fy: 0.42, fw: 0.8, fh: 0.3 },
    { id: 'detail', slot: 'target', shape: 'relic', source: 'vector', fx: 0.36, fy: 0.46, fw: 0.28, fh: 0.3, missingArt: '寶物' },
    { id: 'lens', slot: 'tool', shape: 'magnifier', source: 'vector', fx: 0.62, fy: 0.46, fw: 0.22, fh: 0.3, missingArt: '放大鏡' },
    { id: 'flaw', slot: 'target', shape: 'seal_mark', source: 'vector', fx: 0.5, fy: 0.6, fw: 0.12, fh: 0.14, missingArt: '破綻點' },
    { id: 'spark', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.3, fy: 0.4, fw: 0.4, fh: 0.4, missingArt: '閃光' },
];
const controls: PlayControl[] = [
    ...[0, 1, 2].map((i): PlayControl => ({
        id: `r${i}`, labelKey: `life.play.appraisal.r${i}`, kind: 'tap', shape: 'relic', fx: 0.05 + i * 0.33, fy: 0.76, fw: 0.22, fh: 0.14, tint: `item${i}` as PlayControl['tint'],
    })),
    { id: 'lens', labelKey: 'life.play.appraisal.lens', kind: 'hold', shape: 'magnifier', fx: 0.03, fy: 0.02, fw: 0.3, fh: 0.2 },
    { id: 'mark', labelKey: 'life.play.appraisal.mark', kind: 'tap', shape: 'seal_mark', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.2 },
    { id: 'confirm', labelKey: 'life.play.appraisal.confirm', kind: 'tap', shape: 'button', fx: 0.68, fy: 0.02, fw: 0.29, fh: 0.2 },
];

export const APPRAISE_DEF: SkillPlayDef = {
    skillId: 'appraisal', nameKey: 'life.play.appraisal.name', hintKey: 'life.play.appraisal.hint',
    coreOp: '選寶物、按住放大鏡細看，標出贗品後定案',
    twist: '每局寶物組合隨機；贗品破綻的位置每局不同（頸、底、口緣）',
    expGame: 'calligraphy', durationSec: 30, art, controls,
};

class AppraisalInstance implements SkillPlayInstance {
    private t = 0;
    private sel = -1;
    private marked = -1;
    private looking = false;
    private readonly fake: number;
    private readonly place: string;
    private readonly insp = [0, 0, 0];
    private spark = 0;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.fake = Math.floor(rng() * 3) % 3;
        this.place = FLAW_PLACES[Math.floor(rng() * FLAW_PLACES.length) % FLAW_PLACES.length];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.spark = Math.max(0, this.spark - dt);
        if (this.looking && this.sel >= 0) this.insp[this.sel] = Math.min(1, this.insp[this.sel] + dt / LENS_SEC);
        if (this.t >= APPRAISE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'lens') { this.looking = down; return; }
        if (!down) return;
        if (id === 'confirm') { this.finish('confirm'); return; }
        if (id === 'mark') {
            if (this.sel >= 0) { this.marked = this.marked === this.sel ? -1 : this.sel; this.spark = 0.3; }
            return;
        }
        const m = /^r([0-2])$/.exec(id);
        if (m) this.sel = Number(m[1]);
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'confirm' && this.marked === this.fake) {
            outcome = this.insp[this.fake] >= 1 ? 'success' : 'draw';
        } else if (why === 'timeout' && this.marked === this.fake) {
            outcome = 'draw';
        }
        this.done = { outcome, bonusRatio: this.insp[this.fake], endedBy: why };
    }

    view(): PlayView {
        const shown = this.sel >= 0 ? this.sel : 0;
        const flawVisible = this.sel === this.fake && this.insp[this.fake] >= 1;
        const parts: PartState[] = [
            { id: 'detail', tint: this.sel >= 0 ? (`item${this.sel}` as PartState['tint']) : 'none', visible: true },
            { id: 'flaw', visible: flawVisible, value: 1, tint: flawVisible ? 'bad' : 'none' },
            { id: 'spark', visible: this.spark > 0, value: this.spark / 0.3 },
        ];
        const fmt = (i: number): string => (i < 0 ? '—' : String(i + 1));
        return {
            parts,
            statusKey: 'life.play.appraisal.status',
            statusArgs: [fmt(this.sel), fmt(this.marked), String(Math.round(this.insp[shown] * 100))],
            twistKey: `life.play.appraisal.place.${this.place}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const APPRAISE_ENTRY: SkillPlayEntry = { def: APPRAISE_DEF, create: (rng) => new AppraisalInstance(rng) };
