// @spec-source → 生活技能專屬玩法企劃表 spear_drill（耍槍的）；PROG-2-12013
/**
 * SpearDrillPlay — 耍槍「連刺點靶」
 * 三個稻草人依序亮起，在亮起的瞬間點對應位置刺。
 * 專屬變化：每回合亮起順序與間隔隨機；約三成回合另亮一個假動作靶（會一直閃爍，真靶穩定亮著），刺假靶或刺沒亮的靶都算失手。
 */
import tuning from '../../../../../resources/data/skill-play-spear_drill.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const SPEAR_ROUNDS = 8;
export const SPEAR_SUCCESS_HITS: number = tuning.successHits;
export const SPEAR_DRAW_HITS: number = tuning.drawHits;
export const SPEAR_LIGHT_SEC: number = tuning.lightSec;
export const SPEAR_GAP_SEC = 0.4;
const FAKE_CHANCE = 0.3;
const SLOTS = 3;
const SPACING = 0.3;
const FLASH_SEC = 0.25;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/spear_drill', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'dummy0', slot: 'target', shape: 'scarecrow', source: 'vector', fx: 0.08, fy: 0.22, fw: 0.22, fh: 0.6, missingArt: '稻草人（木樁、草扎頭、布衣，亮起時有光圈）' },
    { id: 'dummy1', slot: 'target', shape: 'scarecrow', source: 'vector', fx: 0.39, fy: 0.22, fw: 0.22, fh: 0.6, missingArt: '稻草人（同上，第二個）' },
    { id: 'dummy2', slot: 'target', shape: 'scarecrow', source: 'vector', fx: 0.7, fy: 0.22, fw: 0.22, fh: 0.6, missingArt: '稻草人（同上，第三個）' },
    { id: 'spear', slot: 'tool', shape: 'spear', source: 'vector', fx: 0.3, fy: 0.5, fw: 0.4, fh: 0.08, missingArt: '長槍（槍頭加紅纓，橫向握持）' },
    { id: 'thrust', slot: 'feedback', shape: 'thrust_flash', source: 'vector', fx: 0.12, fy: 0.42, fw: 0.18, fh: 0.2, missingArt: '突刺閃光（三幀）' },
];
const controls: PlayControl[] = [0, 1, 2].map((i) => ({
    id: `stab${i}`, labelKey: `life.play.spear_drill.stab${i}`, kind: 'tap' as const, shape: 'spear' as const,
    fx: 0.04 + i * 0.32, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'gold' as const,
}));

export const SPEAR_DEF: SkillPlayDef = {
    skillId: 'spear_drill', nameKey: 'life.play.spear_drill.name', hintKey: 'life.play.spear_drill.hint2',
    coreOp: '稻草人亮起的瞬間點對應位置刺',
    twist: '每回合亮起順序隨機；約三成回合混進會閃爍的假動作靶，刺錯算失手',
    expGame: 'timing', durationSec: 30, art, controls,
};

/** 測試用：可窺見目前亮的真靶與假靶（畫面不用） */
export class SpearDrillInstance implements SkillPlayInstance {
    private t = 0;
    private round = 0;
    private gap = SPEAR_GAP_SEC;
    private lit = -1;
    private fake = -1;
    private litLeft = 0;
    private hits = 0;
    private flash = 0;
    private flashIdx = 0;
    private done: PlayResult | null = null;

    /** 本局亮燈秒數：每局快慢不同 */
    private readonly lightSec: number;

    constructor(private readonly rng: () => number) { this.lightSec = SPEAR_LIGHT_SEC * (1 + (rng() * 2 - 1) * tuning.paceVary); }

    peek(): { real: number; fake: number } { return { real: this.lit, fake: this.fake }; }

    private startRound(): void {
        this.lit = Math.min(SLOTS - 1, Math.floor(this.rng() * SLOTS));
        this.fake = -1;
        if (this.rng() < FAKE_CHANCE) this.fake = (this.lit + 1 + Math.min(1, Math.floor(this.rng() * 2))) % SLOTS;
        this.litLeft = this.lightSec;
    }

    private endRound(): void {
        this.lit = -1;
        this.fake = -1;
        this.round += 1;
        this.gap = SPEAR_GAP_SEC;
        if (this.round >= SPEAR_ROUNDS) this.finish('clear');
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.lit >= 0) {
            this.litLeft -= dt;
            if (this.litLeft <= 0) this.endRound();
        } else {
            this.gap -= dt;
            if (this.gap <= 0) this.startRound();
        }
        if (!this.done && this.t > 20) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || this.lit < 0) return;
        const m = /^stab(\d)$/.exec(id);
        if (!m) return;
        const idx = Number(m[1]);
        this.flash = FLASH_SEC;
        this.flashIdx = idx;
        if (idx === this.lit) this.hits += 1;
        this.endRound();
    }

    private finish(why: string): void {
        const outcome = this.hits >= SPEAR_SUCCESS_HITS ? 'success' : this.hits >= SPEAR_DRAW_HITS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.hits / SPEAR_ROUNDS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        // 真靶穩定亮著；假靶忽明忽暗
        const blinkOn = Math.floor((this.lightSec - this.litLeft) / tuning.fakeBlinkSec) % 2 === 0;
        const parts: PartState[] = [0, 1, 2].map((i) => {
            const on = i === this.lit || (i === this.fake && blinkOn);
            return { id: `dummy${i}`, value: on ? 1 : 0, tint: on ? 'gold' as const : 'none' as const };
        });
        parts.push({ id: 'spear', visible: this.flash > 0, dx: (this.flashIdx - 1) * SPACING });
        parts.push({ id: 'thrust', visible: this.flash > 0, dx: (this.flashIdx - 1) * SPACING });
        return {
            parts,
            statusKey: 'life.play.spear_drill.status', statusArgs: [String(Math.min(this.round + 1, SPEAR_ROUNDS)), String(SPEAR_ROUNDS), String(this.hits)],
            twistKey: 'life.play.spear_drill.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SPEAR_ENTRY: SkillPlayEntry = { def: SPEAR_DEF, create: (rng) => new SpearDrillInstance(rng) };
