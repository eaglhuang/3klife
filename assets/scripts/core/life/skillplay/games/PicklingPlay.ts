// @spec-source → 生活技能專屬玩法企劃表 pickling（醃菜）；PROG-2-12013
/**
 * PicklingPlay — 醃菜「配料挑對，鹽量剛好」
 * 五種配料中挑三樣放進菜缸（今日菜偏好其中三樣，畫面上會標出來），再按住「鹽勺」加鹽，
 * 鹽量落在綠區時點「封缸」。鹽加過頭會發苦，直接失敗。
 * 專屬變化：每局今日菜的偏好配料不同；挑對配料與鹽量各計分，合計五分以上為成功。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const PICK_INGREDIENTS = 5;
export const PICK_NEED = 3;
export const SALT_GREEN: readonly [number, number] = [0.5, 0.7];
export const SALT_EDGE: readonly [number, number] = [0.4, 0.8];
export const SALT_BITTER = 0.9;
const SALT_RATE = 0.35;
const DURATION = 30;
const TINTS = ['item0', 'item1', 'item2', 'item3', 'item4'] as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/pickling', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'jar', slot: 'target', shape: 'jar', source: 'vector', fx: 0.36, fy: 0.3, fw: 0.3, fh: 0.42, missingArt: '菜缸' },
    { id: 'salt', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.84, fy: 0.3, fw: 0.08, fh: 0.5, missingArt: '鹽量條' },
    { id: 'spoon', slot: 'tool', shape: 'salt_spoon', source: 'vector', fx: 0.04, fy: 0.5, fw: 0.2, fh: 0.3, missingArt: '鹽勺' },
    { id: 'bubble', slot: 'feedback', shape: 'bubble', source: 'vector', fx: 0.68, fy: 0.5, fw: 0.14, fh: 0.2, missingArt: '氣泡' },
];
for (let k = 0; k < PICK_NEED; k++) {
    art.push({ id: `want${k}`, slot: 'target', shape: 'ingredient', source: 'vector', fx: 0.04 + k * 0.1, fy: 0.72, fw: 0.09, fh: 0.16 });
}
const controls: PlayControl[] = [];
for (let i = 0; i < PICK_INGREDIENTS; i++) {
    controls.push({ id: `ing${i}`, labelKey: `life.play.pickling.ing.${i}`, kind: 'tap', shape: 'ingredient', fx: 0.04 + i * 0.12, fy: 0.04, fw: 0.11, fh: 0.2, tint: TINTS[i] });
}
controls.push({ id: 'salt', labelKey: 'life.play.pickling.salt', kind: 'hold', shape: 'salt_spoon', fx: 0.04, fy: 0.27, fw: 0.2, fh: 0.2 });
controls.push({ id: 'seal', labelKey: 'life.play.pickling.seal', kind: 'tap', shape: 'jar', fx: 0.7, fy: 0.27, fw: 0.26, fh: 0.2 });

export const PICKLING_DEF: SkillPlayDef = {
    skillId: 'pickling', nameKey: 'life.play.pickling.name', hintKey: 'life.play.pickling.hint',
    coreOp: '從五種配料挑出今日菜偏好的三樣，按住加鹽，鹽量落綠區時封缸',
    twist: '每局今日菜偏好的配料不同；鹽加過 0.9 會發苦直接失敗',
    expGame: 'cooking', durationSec: DURATION, art, controls,
};

/** 隨機挑三種偏好配料（洗牌取前三） */
function pickPrefs(rng: () => number): number[] {
    const pool = [0, 1, 2, 3, 4];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1)) % (i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, PICK_NEED);
}

class PicklingInstance implements SkillPlayInstance {
    private t = 0;
    private salt = 0;
    private saltDown = false;
    private picked: number[] = [];
    private done: PlayResult | null = null;
    private readonly prefs: number[];

    constructor(rng: () => number) {
        this.prefs = pickPrefs(rng);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.saltDown) {
            this.salt = clamp(this.salt + SALT_RATE * dt, 0, 1);
            if (this.salt >= SALT_BITTER) { this.finishWith('bitter'); return; }
        }
        if (this.t >= DURATION) this.finishWith('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'salt') { this.saltDown = down; return; }
        if (!down) return;
        if (id === 'seal') { this.finishWith('seal'); return; }
        const m = /^ing(\d)$/.exec(id);
        if (!m) return;
        const idx = Number(m[1]);
        if (this.picked.length >= PICK_NEED || this.picked.includes(idx)) return;
        this.picked.push(idx);
    }

    private score(): { total: number; matches: number; saltScore: number } {
        const matches = this.picked.filter((i) => this.prefs.includes(i)).length;
        const inGreen = this.salt >= SALT_GREEN[0] && this.salt <= SALT_GREEN[1];
        const inEdge = this.salt >= SALT_EDGE[0] && this.salt <= SALT_EDGE[1];
        const saltScore = inGreen ? 2 : inEdge ? 1 : 0;
        return { total: matches + saltScore, matches, saltScore };
    }

    private finishWith(endedBy: string): void {
        if (endedBy === 'bitter') { this.done = { outcome: 'fail', bonusRatio: 0, endedBy }; return; }
        const s = this.score();
        const outcome: PlayResult['outcome'] = s.total >= 5 ? 'success' : s.total >= 3 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(s.total / 5, 0, 1), endedBy };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'salt', value: this.salt, value2: SALT_GREEN[1], tint: this.salt >= SALT_GREEN[0] && this.salt <= SALT_GREEN[1] ? 'good' : 'ok' },
            { id: 'bubble', visible: this.saltDown, value: this.salt },
            ...this.prefs.map((ing, k) => ({ id: `want${k}`, tint: TINTS[ing], visible: k >= this.picked.length || !this.picked.includes(ing), value: this.picked.includes(ing) ? 1 : 0.5 })),
        ];
        return {
            parts,
            statusKey: 'life.play.pickling.status', statusArgs: [String(this.picked.length), String(Math.round(this.salt * 100))],
            twistKey: 'life.play.pickling.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PICKLING_ENTRY: SkillPlayEntry = { def: PICKLING_DEF, create: (rng) => new PicklingInstance(rng) };
