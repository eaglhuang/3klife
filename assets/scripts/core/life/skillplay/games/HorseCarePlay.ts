// @spec-source → 生活技能專屬玩法企劃表 horse_care（養馬的）；PROG-2-12013；拖曳改版（總 PM 12/22）
/**
 * HorseCarePlay — 養馬「拖刷安撫」
 * 馬身上有六片灰塵（脖子、背、肚子、腿）。按住刷子在灰塵上來回拖，刷夠了灰塵就消失，六片都乾淨即完成。
 * 拖太快刷不掉灰塵，馬還會更焦躁；刷腿時焦躁漲得更快。焦躁過了紅線（0.6）就刷不動，要放手、輕拍安撫。
 * 焦躁條滿了馬會踢人（踢一次只算平手，踢兩次失敗）。刷子還按著、或馬還很平靜時亂拍，馬會受驚，焦躁反而上升。
 * 專屬變化：每局隨機馬性（暴躁：焦躁漲得快；溫順：比較好刷）。
 */
import tuning from '../../../../../resources/data/skill-play-horse_care.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const HORSE_RED = 0.6;
export const HORSE_KICK_LIMIT: number = tuning.kickLimit;
const TEMPER: { readonly hot: number; readonly gentle: number } = { hot: tuning.hotPerSec, gentle: tuning.gentlePerSec };
/** 六片灰塵的中心（操作區 0..1 座標，左下為原點）；leg＝腿部 */
export const HORSE_DUST: readonly { x: number; y: number; leg: boolean }[] = [
    { x: 0.57, y: 0.65, leg: false }, { x: 0.22, y: 0.57, leg: false }, { x: 0.4, y: 0.58, leg: false },
    { x: 0.31, y: 0.46, leg: false }, { x: 0.25, y: 0.33, leg: true }, { x: 0.47, y: 0.33, leg: true },
];
const DUST = { w: 0.14, h: 0.12 };

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'horse', slot: 'target', shape: 'horse', source: 'vector', fx: 0.08, fy: 0.22, fw: 0.62, fh: 0.6, missingArt: '馬（側身站立，鬃毛與馬鞍可辨）' },
    // 每片灰塵疊兩層：刷掉一半時先少一層，看得出有進度
    ...HORSE_DUST.flatMap((p, i): ArtPart[] => [0, 1].map((layer) => ({
        id: `dust${i}_${layer}`, slot: 'target', shape: 'dust_puff', source: 'vector',
        fx: p.x - DUST.w / 2, fy: p.y - DUST.h / 2 - layer * 0.03, fw: DUST.w, fh: DUST.h, missingArt: i === 0 && layer === 0 ? '灰塵毛屑（小片）' : undefined,
    }))),
    { id: 'agitation', slot: 'target', shape: 'burn_gauge', source: 'vector', fx: 0.82, fy: 0.28, fw: 0.09, fh: 0.64, missingArt: '焦躁條（紅線標示）' },
    { id: 'brush', slot: 'tool', shape: 'brush', source: 'vector', fx: 0.41, fy: 0.42, fw: 0.18, fh: 0.16, missingArt: '馬刷（木柄鬃刷）' },
    { id: 'sweat', slot: 'feedback', shape: 'sweat', source: 'vector', fx: 0.62, fy: 0.72, fw: 0.1, fh: 0.12, missingArt: '汗珠（小水滴三幀）' },
];
const controls: PlayControl[] = [
    // 刷子拖曳區讓出底部拍撫鈕帶（拇指區），兩者不重疊；拍撫鈕加高到約 80 設計 px
    { id: 'body', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0.16, fw: 1, fh: 0.84 },
    { id: 'pat', labelKey: 'life.play.horse_care.pat', kind: 'tap', shape: 'button', fx: 0.58, fy: 0, fw: 0.4, fh: 0.14, tint: 'good' },
];

export const HORSE_DEF: SkillPlayDef = {
    skillId: 'horse_care', nameKey: 'life.play.horse_care.name', hintKey: 'life.play.horse_care.hint2',
    coreOp: '拖刷子刷掉馬身上的灰塵，焦躁條超過紅線就放手，輕拍安撫',
    twist: '隨機馬性（暴躁：焦躁漲得快；溫順：比較好刷）；拖太快或刷腿更容易焦躁，焦躁條滿會被踢',
    expGame: 'timing', durationSec: 30, art, controls,
};

class HorseCareInstance implements SkillPlayInstance {
    private t = 0;
    private agitation = 0.2;
    private kicks = 0;
    private kickFlash = 0;
    private startleFlash = 0;
    /** 每片還剩多少灰塵（1＝全髒） */
    private readonly dirt: number[] = HORSE_DUST.map(() => 1);
    /** 刷子位置（手指按著才有） */
    private brush: { x: number; y: number } | null = null;
    /** 上次 tick 之後刷過的路，等 tick 知道經過多久才能算快慢 */
    private path: { x: number; y: number; len: number }[] = [];
    private speed = 0;
    private readonly rate: number;
    private readonly temper: 'hot' | 'gentle';
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.temper = rng() < 0.5 ? 'hot' : 'gentle';
        this.rate = TEMPER[this.temper];
    }

    private progress(): number { return 1 - this.dirt.reduce((a, b) => a + b, 0) / this.dirt.length; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.kickFlash = Math.max(0, this.kickFlash - dt);
        this.startleFlash = Math.max(0, this.startleFlash - dt);
        this.agitation += this.rate * dt;
        this.stroke(dt);
        if (this.agitation >= 1) {
            this.kicks += 1;
            this.kickFlash = 0.8;
            this.agitation = 0.4;
            this.brush = null; // 被踢開：要重新按下才能再刷
            if (this.kicks >= HORSE_KICK_LIMIT) { this.finish('kick'); return; }
        }
        if (this.dirt.every((d) => d <= 0)) this.finish(this.kicks === 0 ? 'clear' : 'hurt');
        else if (this.t >= HORSE_DEF.durationSec) this.finish('timeout');
    }

    /** 結算這一格刷過的路 */
    private stroke(dt: number): void {
        const path = this.path;
        this.path = [];
        const len = path.reduce((a, p) => a + p.len, 0);
        // 觸控事件不會每格剛好一次，速度取約 0.12 秒的平均
        this.speed += (len / dt - this.speed) * Math.min(1, dt / 0.12);
        if (!this.brush) { this.speed = 0; return; }
        if (this.agitation >= HORSE_RED) { this.agitation += tuning.overRedAgitationPerSec * dt; return; }
        if (this.speed > tuning.fastSpeed) { this.agitation += tuning.fastAgitationPerSec * dt; return; }
        let onLeg = false;
        for (const p of path) {
            const i = this.dustAt(p.x, p.y);
            if (i < 0) continue;
            if (HORSE_DUST[i].leg) onLeg = true;
            const left = this.dirt[i] - p.len / tuning.cleanLength;
            this.dirt[i] = left < 1e-6 ? 0 : left;
        }
        if (len > 0) this.agitation += tuning.brushAgitationPerSec * (onLeg ? tuning.legFactor : 1) * dt;
    }

    /** 這一點刷到哪片還髒的灰塵；沒有回 -1 */
    private dustAt(x: number, y: number): number {
        return HORSE_DUST.findIndex((p, i) => this.dirt[i] > 0 && Math.hypot(p.x - x, p.y - y) <= tuning.dustRadius);
    }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'body') return;
        if (d.phase === 'start') { this.brush = { x: d.x, y: d.y }; return; }
        if (!this.brush) return;
        const a = this.brush;
        const len = Math.hypot(d.x - a.x, d.y - a.y);
        const n = Math.ceil(len / 0.02);
        for (let k = 1; k <= n; k++) this.path.push({ x: a.x + (d.x - a.x) * k / n, y: a.y + (d.y - a.y) * k / n, len: len / n });
        this.brush = d.phase === 'move' ? { x: d.x, y: d.y } : null;
    }

    press(id: string, down: boolean): void {
        if (this.done || id !== 'pat' || !down) return;
        if (this.brush || this.agitation < tuning.patMinAgitation) { this.agitation += tuning.startleAgitation; this.startleFlash = 0.4; }
        else this.agitation = Math.max(0, this.agitation - tuning.patCalm);
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'hurt') outcome = 'draw';
        this.brush = null;
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.t / HORSE_DEF.durationSec, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const red = this.agitation >= HORSE_RED;
        const fast = this.brush !== null && this.speed > tuning.fastSpeed;
        const at = this.brush ?? { x: 0.72, y: 0.36 };
        const parts: PartState[] = [
            { id: 'horse', dx: this.kickFlash > 0 || this.startleFlash > 0 ? 0.02 * Math.sin(this.t * 40) : 0, tint: red ? 'bad' : 'good' },
            { id: 'agitation', value: this.agitation, tint: red ? 'hot' : 'ok' },
            { id: 'brush', dx: at.x - 0.5, dy: at.y - 0.5, visible: true },
            { id: 'sweat', visible: red || fast },
            // 下一步提示：焦躁過紅線時拍撫鈕亮起（hot），平時維持 good 樣式
            { id: 'pat', tint: red ? 'hot' : 'good' },
        ];
        this.dirt.forEach((d, i) => {
            parts.push({ id: `dust${i}_0`, visible: d > 0, value: d });
            parts.push({ id: `dust${i}_1`, visible: d > 0.5, value: d });
        });
        return {
            parts,
            statusKey: 'life.play.horse_care.status', statusArgs: [String(Math.floor(this.progress() * 100 + 1e-6))],
            progress: this.progress(),
            twistKey: `life.play.horse_care.twist.${this.temper}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const HORSE_ENTRY: SkillPlayEntry = { def: HORSE_DEF, create: (rng) => new HorseCareInstance(rng) };
