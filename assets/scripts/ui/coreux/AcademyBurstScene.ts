// @spec-source → docs/ui-ux/academy-storyboard-1226/SPEC.md「② 爆發演出」（使用者核准 2026-12-26）
/**
 * AcademyBurstScene — 爆發三段演出的畫面：教官大頭震動 → 爆炸 → 飛向學生 → 數值彈跳 → 彩虹光暈 → 大字總增益。
 * 分段、秒數、大頭／數字／鏡頭狀態都在 AcademyBurstTimeline（純函式）；這裡只把某一刻畫出來。
 * 直拿：透明蓋在選課畫面上（學生＝畫面上的大立繪）；橫拿：自帶課程場景與學生 Q 版（左 → 中）。
 * 特效用幾個 Graphics 圖層每幀重畫；大頭走全遊戲共用讀取器 GeneralArtView（缺圖寫名字）。
 * 結束、跳過、離頁都走 cleanup：停 tween、鏡頭復位、銷毀節點、歸還圖。
 */
import { mentorRingLit } from './AcademyMobileTypes';
import {
    Color, Graphics, Label, LabelOutline, Layers, Mask, Node, Sprite, SpriteFrame, sys,
    tween, Tween, UIOpacity, UITransform,
} from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadFirstAvailableArtCandidate } from '../../core/systems/GeneralArtPaths';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { GeneralArtView } from '../components/GeneralArtView';
import type { LessonSceneInput, LessonSceneHandle } from './AcademyMobileTypes';
import { sceneOf, studentChibiOf } from './AcademyMobileArt';
import { BUTTON, SKIN } from './AcademyMobileSkin';
import { LessonClock, lessonFriendBonus } from './AcademyLessonTimeline';
import {
    burstCameraAt, burstConfig, burstDimAlpha, burstFlashAlpha, burstHeadAt, burstImpacts, burstNumberAt, burstNumbers, burstMentorTagAt, burstStarTrail,
    burstRandom, burstStage, burstTotalAt, burstVignetteAlpha, clamp01,
} from './AcademyBurstTimeline';
import type { BurstHead, BurstPoint } from './AcademyBurstTimeline';

export interface BurstEnd {
    /** 玩家按了跳過（整段上課演出一起略過） */
    skipped: boolean;
    speed: number;
}

/** 擋點擊根節點與膠囊鈕由上課場景提供（同一套繪製與接點擊程式，不另寫一份） */
export interface BurstUi {
    /** 全螢幕、擋住底下點擊的根節點 */
    blockingRoot(parent: Node, name: string, w: number, h: number): Node;
    /** 平面膠囊鈕 120×56，回傳鈕上的字 */
    pillButton(parent: Node, name: string, x: number, y: number, scale: number, paint: typeof BUTTON.white, onTap: () => void): Label;
}

export interface BurstPlan {
    mentors: { id: string; name: string }[];
    gain: number;
}

/** 這次上課要不要播爆發：有教官彩圈、練成、而且真的有增益；大頭數量＝本課參與的教官數 */
export function burstPlanOf(input: LessonSceneInput): BurstPlan | null {
    const gain = Math.max(0, Math.floor(input.after - input.before));
    if (input.failed || gain <= 0 || !input.split.mentors.some((m) => mentorRingLit(m))) return null;
    return { mentors: input.split.mentors.map((m) => ({ id: m.id, name: m.name })), gain };
}

type RGB = readonly [number, number, number];
const RAINBOW: readonly RGB[] = [[255, 70, 80], [255, 150, 40], [255, 225, 50], [70, 225, 110], [50, 200, 255], [90, 120, 255], [200, 95, 255]];
const RING: readonly RGB[] = [[255, 90, 60], [255, 190, 40], [60, 190, 255], [80, 225, 120], [200, 100, 255]];
const NUM_COLORS: readonly (readonly [RGB, RGB])[] = [
    [[255, 190, 20], [110, 40, 0]], [[235, 45, 90], [90, 0, 30]], [[20, 180, 100], [0, 75, 45]],
    [[40, 150, 245], [5, 45, 110]], [[165, 75, 235], [60, 10, 100]],
];
const FIREWORK: readonly RGB[] = [[255, 190, 40], [255, 60, 70], [40, 225, 120], [50, 150, 255], [200, 90, 255], [255, 90, 190], [40, 225, 235]];
const SCRAP: readonly RGB[] = [[230, 40, 30], [230, 40, 30], [255, 200, 40], [255, 95, 40], [255, 80, 170], [60, 200, 255], [90, 225, 110]];
/** 四段煙火的起點（第二段）：時刻、x、y、半徑（示範座標） */
const FIREWORKS_2: readonly (readonly [number, number, number, number])[] = [
    [1.08, 58, 112, 52], [1.38, 262, 92, 56], [1.66, 92, 75, 58], [2.05, 252, 175, 50], [2.5, 55, 190, 48], [2.95, 235, 105, 54], [3.15, 75, 120, 46],
];
const SKY_3: readonly (readonly [number, number])[] = [[55, 105], [270, 95], [165, 62], [45, 260], [285, 265], [100, 75], [245, 165], [60, 470], [275, 480], [150, 80]];

const col = (c: RGB, a: number): Color => new Color(c[0], c[1], c[2], Math.max(0, Math.min(255, Math.round(a * 255))));
const hex = (v: string): Color => new Color().fromHEX(v);

function mk(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    return n;
}

/** 畫筆：輸入示範單位（y 向下），輸出畫面單位 */
class Pen {
    constructor(public readonly g: Graphics, private readonly _s: number) {}

    circle(x: number, y: number, r: number, c: Color): void {
        if (r <= 0 || c.a <= 0) return;
        this.g.fillColor = c;
        this.g.circle(x * this._s, -y * this._s, r * this._s);
        this.g.fill();
    }

    ring(x: number, y: number, r: number, w: number, c: Color): void {
        if (r <= 0 || c.a <= 0) return;
        this.g.strokeColor = c;
        this.g.lineWidth = w * this._s;
        this.g.circle(x * this._s, -y * this._s, r * this._s);
        this.g.stroke();
    }

    line(points: readonly BurstPoint[], w: number, c: Color): void {
        if (points.length < 2 || c.a <= 0) return;
        this.g.strokeColor = c;
        this.g.lineWidth = w * this._s;
        points.forEach((p, i) => (i === 0 ? this.g.moveTo(p.x * this._s, -p.y * this._s) : this.g.lineTo(p.x * this._s, -p.y * this._s)));
        this.g.stroke();
    }

    seg(x0: number, y0: number, x1: number, y1: number, w: number, c: Color): void {
        this.line([{ x: x0, y: y0 }, { x: x1, y: y1 }], w, c);
    }

    poly(points: readonly (readonly [number, number])[], c: Color): void {
        if (c.a <= 0) return;
        this.g.fillColor = c;
        points.forEach(([x, y], i) => (i === 0 ? this.g.moveTo(x * this._s, -y * this._s) : this.g.lineTo(x * this._s, -y * this._s)));
        this.g.close();
        this.g.fill();
    }

    /** 弧：角度 a0→a1（弧度，y 向下座標） */
    arc(x: number, y: number, r: number, a0: number, a1: number, w: number, c: Color): void {
        const pts: BurstPoint[] = [];
        const n = 20;
        for (let i = 0; i <= n; i++) {
            const a = a0 + ((a1 - a0) * i) / n;
            pts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
        }
        this.line(pts, w, c);
    }
}

/** 彩虹圈：七色各一段弧，繞著 spin 轉；外圈加一層淡光 */
function halo(p: Pen, x: number, y: number, r: number, w: number, a: number, spin: number): void {
    RAINBOW.forEach((c, i) => {
        const a0 = ((i / 7 + spin) * Math.PI) * 2;
        const a1 = a0 + Math.PI * 2 / 7 + 0.04;
        p.arc(x, y, r, a0, a1, w * 2.2, col(c, a * 0.3));
        p.arc(x, y, r, a0, a1, w, col(c, a * 0.9));
    });
}

/** 橫跨的彩虹弧（由外紅到內紫），sweep＝由左往右展開的進度 */
function rainbowArc(p: Pen, x: number, y: number, r: number, w: number, a: number, sweep: number): void {
    if (a <= 0 || sweep <= 0) return;
    const band = w / 7;
    RAINBOW.forEach((c, i) => {
        p.arc(x, y, r + w / 2 - band * (i + 0.5), Math.PI, Math.PI + Math.PI * clamp01(sweep), band + 1.5, col(c, a * 0.9));
    });
}

/** 爆炸星形＋衝擊圈 */
function boom(p: Pen, t: number, t0: number, x: number, y: number, R: number, seed: number): void {
    const u = t - t0;
    if (u < 0 || u >= 0.32) return;
    const rnd = burstRandom(seed);
    const k = 1 - (1 - clamp01(u / 0.2)) ** 3;
    const fade = clamp01(1 - (u - 0.14) / 0.18);
    const layers: readonly (readonly [RGB, number])[] = [[[255, 60, 40], 1], [[255, 170, 30], 0.74], [[255, 240, 90], 0.52], [[255, 255, 245], 0.3]];
    for (const [c, m] of layers) {
        const pts: [number, number][] = [];
        for (let i = 0; i < 22; i++) {
            const an = (Math.PI * i) / 11 + m;
            const r = R * m * k * (i % 2 === 0 ? 1 : 0.55) * (0.85 + rnd() * 0.3);
            pts.push([x + Math.cos(an) * r, y + Math.sin(an) * r]);
        }
        p.poly(pts, col(c, fade));
    }
    p.ring(x, y, R * 1.45 * k, 4, col([255, 255, 255], 0.82 * fade));
}

/** 紅金紙屑 */
function scraps(p: Pen, t: number, t0: number, x: number, y: number, n: number, seed: number, power: number, life = 1.1): void {
    const u = t - t0;
    if (u < 0 || u >= life) return;
    const rnd = burstRandom(seed);
    const k = ((1 - Math.exp(-u * 5)) / 5) * 4.2;
    for (let i = 0; i < n; i++) {
        const an = rnd() * Math.PI * 2;
        const sp = power * (0.35 + rnd() * 0.65);
        const px = x + Math.cos(an) * sp * k;
        const py = y + Math.sin(an) * sp * k + 120 * u * u;
        const w = 4 + rnd() * 4;
        const h = 2 + rnd() * 3;
        const rot = rnd() * 6 + u * (6 + rnd() * 10);
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const corner = (a: number, b: number): [number, number] => [px + c * a - s * b, py + s * a + c * b];
        p.poly([corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)], col(SCRAP[Math.floor(rnd() * SCRAP.length)], clamp01((life - u) / 0.4)));
    }
}

/** 升空拖尾＋綻放的煙火 */
function firework(p: Pen, t: number, t0: number, x: number, y: number, c: RGB, R: number, n: number, seed: number): void {
    const u = t - t0;
    if (u >= -0.22 && u < 0) {
        const k = (u + 0.22) / 0.22;
        const hy = y + 130 * (1 - k) ** 3;
        p.seg(x, hy + 34, x, hy, 3, col(c, 0.6));
        p.circle(x, hy, 3, col([255, 255, 230], 1));
    }
    if (u < 0 || u >= 0.85) return;
    const rnd = burstRandom(seed);
    const k = 1 - (1 - clamp01(u / 0.6)) ** 3;
    const fade = clamp01(1 - (u - 0.35) / 0.5);
    const tip: RGB = [Math.min(255, c[0] + 90), Math.min(255, c[1] + 90), Math.min(255, c[2] + 90)];
    for (let i = 0; i < n; i++) {
        const an = (Math.PI * 2 * i) / n + rnd() * 0.12;
        const sp = R * (i % 2 === 0 ? 1 : 0.66) * (0.9 + rnd() * 0.2);
        const px = x + Math.cos(an) * sp * k;
        const py = y + Math.sin(an) * sp * k + 34 * u * u;
        p.seg(x + Math.cos(an) * sp * k * 0.62, y + Math.sin(an) * sp * k * 0.62 + 24 * u * u, px, py, 2, col(c, 0.8 * fade));
        p.circle(px, py, 3.2 * fade + 0.6, col(tip, fade));
    }
    if (u < 0.12) p.circle(x, y, 20 * (1 - u / 0.12) + 6, col([255, 255, 235], 0.9));
}

/** 五角星（橫拿分鏡格 3 的飛行軌跡） */
function star(p: Pen, x: number, y: number, r: number, c: Color): void {
    p.poly(Array.from({ length: 10 }, (_, i): [number, number] => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const d = i % 2 === 0 ? r : r * 0.45;
        return [x + Math.cos(a) * d, y + Math.sin(a) * d];
    }), c);
}

/** 大頭兩側的爆竹串 */
function crackers(p: Pen, h: BurstHead, r: number, sway: number, height: number): void {
    for (const side of [-1, 1]) {
        const x = h.x + side * r * 0.93;
        const top = h.y + r * 0.35;
        const bend = (k: number): number => x + sway * side * k * 1.6;
        p.seg(x, top, bend(1), top + height * 0.9, 2, col([120, 70, 20], 1));
        for (let i = 0; i < 5; i++) {
            const k = (i + 0.6) / 5.4;
            for (const s of [-1, 1]) {
                const cx = bend(k) + s * height * 0.055;
                const cy = top + height * k + (s > 0 ? height * 0.05 : 0);
                const a = (s * 22 * Math.PI) / 180;
                const dx = Math.sin(a) * height * 0.08;
                const dy = Math.cos(a) * height * 0.08;
                p.seg(cx + dx, cy - dy, cx - dx, cy + dy, height * 0.075, col([222, 34, 28], 1));
                p.seg(cx + dx * 0.75, cy - dy * 0.75, cx + dx * 0.45, cy - dy * 0.45, height * 0.078, col([255, 205, 60], 1));
                p.seg(cx - dx * 0.45, cy + dy * 0.45, cx - dx * 0.75, cy + dy * 0.75, height * 0.078, col([255, 205, 60], 1));
            }
        }
    }
}

interface TextPair { root: Node; front: Label; back: Label; text: string }

/** 兩層字：深色外框在下、白邊亮色字在上 */
function textPair(parent: Node, name: string, size: number, fill: RGB, dark: RGB, inner: RGB = [255, 255, 255]): TextPair {
    const root = mk(parent, name);
    const make = (part: string, color: RGB, edge: RGB, width: number): Label => {
        const n = mk(root, part, size * 8, size * 1.4);
        const l = n.addComponent(Label);
        l.fontSize = size;
        l.lineHeight = size * 1.2;
        l.isBold = true;
        l.color = col(color, 1);
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        const o = n.addComponent(LabelOutline);
        o.color = col(edge, 1);
        o.width = Math.max(2, Math.round(width));
        return l;
    };
    const back = make('Back', dark, dark, size * 0.16);
    const front = make('Front', fill, inner, size * 0.07);
    root.active = false;
    return { root, front, back, text: '' };
}

function setText(t: TextPair, value: string): void {
    if (t.text === value) return;
    t.text = value;
    t.front.string = value;
    t.back.string = value;
}

const STAT_ZH: Record<string, string> = { str: '武力', int: '智力', lea: '統率', pol: '政治', cha: '魅力' };

export function openAcademyBurst(parent: Node, input: LessonSceneInput, plan: BurstPlan, ui: BurstUi, onEnd: (end: BurstEnd) => void, startSpeed: number = 1): LessonSceneHandle {
    const parentUi = parent.getComponent(UITransform);
    const W = parentUi && parentUi.width > 0 ? parentUi.width : 720;
    const H = parentUi && parentUi.height > 0 ? parentUi.height : 1280;
    const cfg = burstConfig(plan.mentors.length);
    const stage = burstStage(W, H, plan.mentors.length);
    const { s } = stage;
    const inset = computeSafeInsets({ width: W, height: H }, (sys.getSafeAreaRect?.() ?? null));
    const numbers = burstNumbers(cfg, stage, plan.gain);
    const impacts = burstImpacts(cfg);
    const reduce = loadReduceMotionPref();
    const tag = 'academy-burst';
    let alive = true;
    let ended = false;
    const clock = new LessonClock(() => { end(false); }, cfg.dur * 1000);
    // 快轉開關：開演時就是 2 倍速（演出中的加速鈕照舊可切換）
    clock.setSpeed(startSpeed);

    // 鏡頭＝整個頁面（蓋層是它的子節點，一起晃）；結束時復位
    const baseX = parent.position?.x ?? 0;
    const baseY = parent.position?.y ?? 0;
    const baseScaleX = parent.scale?.x ?? 1;
    const baseScaleY = parent.scale?.y ?? 1;
    let cameraMoved = false;
    const camera = (dx: number, dy: number, zoom: number): void => {
        const moving = zoom > 1.001 || dx !== 0 || dy !== 0;
        if (!parent.isValid || (!moving && !cameraMoved)) return;
        cameraMoved = moving;
        parent.setPosition(baseX + dx * s * baseScaleX, baseY - dy * s * baseScaleY, 0);
        parent.setScale(baseScaleX * zoom, baseScaleY * zoom, 1);
    };

    const root = ui.blockingRoot(parent, 'AcademyBurstScene', W, H);
    const loadFrame = (paths: readonly string[]): Promise<SpriteFrame | null> => loadFirstAvailableArtCandidate<SpriteFrame>(
        paths, (path) => services().resource.loadSpriteFrame(path, { tags: [tag] }).catch(() => null),
    ).then((f) => {
        if (alive) return f;
        try { services().resource.releaseByTag(tag); } catch { /* 服務已拆除 */ }
        return null;
    }).catch(() => null);

    // ── 橫拿：自帶場景與學生 Q 版（直拿用底下選課畫面的大立繪）──
    let student: Node | null = null;
    if (stage.wide) {
        const bg = mk(root, 'Bg', W, H);
        const bgG = bg.addComponent(Graphics);
        bgG.fillColor = hex(SKIN.slate);
        bgG.rect(-W / 2, -H / 2, W, H);
        bgG.fill();
        const bgArt = mk(root, 'BgArt', W, H);
        student = mk(root, 'Student', 190 * s, 210 * s);
        const studentNode = student;
        const put = (node: Node, f: SpriteFrame, w: number, h: number): void => {
            const sp = node.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = f;
            node.getComponent(UITransform)!.setContentSize(w, h);
        };
        void loadFrame(sceneOf(input.stat)).then((f) => {
            if (!f || !alive) return;
            const o = f.originalSize;
            const k = o && o.width > 0 && o.height > 0 ? Math.max(W / o.width, H / o.height) : 1;
            put(bgArt, f, o && o.width > 0 ? o.width * k : W, o && o.height > 0 ? o.height * k : H);
        });
        void loadFrame(studentChibiOf(input.studentArtId ?? input.studentId, { gender: input.studentGender, age: input.studentAge })).then((f) => {
            if (!f || !alive) return;
            const o = f.originalSize;
            const ratio = o && o.height > 0 ? o.width / o.height : 0.7;
            const h = 210 * s;
            put(studentNode, f, Math.min(h * ratio, h * 1.2), h);
        });
    }

    const layerPen = (name: string): Pen => new Pen(mk(root, name, W, H).addComponent(Graphics), s);
    const dimPen = layerPen('Dim');
    const backPen = layerPen('Back');
    const headLayer = mk(root, 'Heads', W, H);

    // ── 教官大頭：彩虹圈＋金邊只畫一次，之後只改位置、角度、縮放 ──
    const headBase = cfg.headR * 1.2;
    const heads = plan.mentors.map((m, i) => {
        const node = mk(headLayer, 'Head' + i, headBase * 2 * s, headBase * 2 * s);
        const g = new Pen(node.addComponent(Graphics), s);
        RAINBOW.forEach((c, k) => {
            const a0 = (k / 7) * Math.PI * 2;
            g.arc(0, 0, headBase * 0.96, a0, a0 + Math.PI * 2 / 7 + 0.05, headBase * 0.09, col(c, 1));
        });
        g.circle(0, 0, headBase * 0.91, col([255, 215, 90], 1));
        g.circle(0, 0, headBase * 0.855, col(RING[i % RING.length], 1));
        g.circle(0, 0, headBase * 0.62, col([255, 246, 214], 1));
        const inner = headBase * 1.66 * s;
        const clip = mk(node, 'Clip', inner, inner);
        clip.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        const art = mk(clip, 'Art', inner, inner).addComponent(GeneralArtView);
        void art.show(m.id, 'avatar').catch(() => undefined);
        return node;
    });

    const frontPen = layerPen('Front');
    const topPen = layerPen('Mood');

    const numberLayer = mk(root, 'Numbers', W, H);
    const numberViews = numbers.map((n, i) => {
        const [fill, dark] = NUM_COLORS[i % NUM_COLORS.length];
        const view = textPair(numberLayer, 'Num' + i, n.size * s, fill, dark);
        setText(view, '+' + n.value);
        return view;
    });

    // ── 大字總增益與「大爆發」橫幅 ──
    const totalPen = layerPen('TotalGlow');
    const totalSize = (cfg.tier === 1 ? 72 : cfg.tier === 2 ? 90 : 120) * (stage.wide ? 0.8 : 1);
    const totalText = textPair(root, 'Total', totalSize * s, [255, 190, 20], [95, 15, 45]);
    const captionSize = cfg.tier === 1 ? 20 : cfg.tier === 2 ? 23 : 27;
    const caption = textPair(root, 'TotalCaption', captionSize * s, [255, 235, 180], [150, 25, 40], [150, 25, 40]);
    const banner = mk(root, 'Banner');
    banner.active = false;
    const ribbon = new Pen(banner.addComponent(Graphics), s);
    ribbon.poly([[-152, -33], [152, -33], [130, 0], [152, 33], [-152, 33], [-130, 0]], col([255, 205, 50], 1));
    ribbon.poly([[-142, -27], [142, -27], [122, 0], [142, 27], [-142, 27], [-122, 0]], col([215, 25, 45], 1));
    const bannerText = textPair(banner, 'BannerText', 46 * s, [255, 240, 130], [70, 0, 20], [70, 0, 20]);
    bannerText.root.active = true;

    // ── 橫拿分鏡格 4：大字旁再標出加成名稱（數值一律取本次結算） ──
    const friendSum = lessonFriendBonus(input.failed, plan.gain, input.split.mentors.reduce((a, m) => a + m.amount, 0));
    const named: { view: TextPair; x: number; y: number; text: () => string }[] = [];
    if (stage.wide) {
        const spots: readonly (readonly [number, number])[] = [[175, 30], [175, -85], [60, -150], [-60, -150]];
        const lines: (() => string)[] = [];
        if (friendSum > 0) lines.push(() => input.tr('ui.academy.mobile.lesson.friendFloat', '+{0} 友情', friendSum));
        for (const g of input.extraGains) if (g.amount > 0) lines.push(() => `+${g.amount} ${input.tr('ui.stat.' + g.stat, STAT_ZH[g.stat] ?? g.stat)}`);
        lines.slice(0, spots.length).forEach((text, i) => {
            const [fill, dark] = NUM_COLORS[(i + 3) % NUM_COLORS.length];
            named.push({ view: textPair(root, 'Named' + i, 30 * s, fill, dark), x: spots[i][0], y: spots[i][1], text });
        });
    }

    // ── 按鈕：左下加速、右下跳過 ──
    const u = stage.wide ? Math.max(1, H / 375) : Math.max(1, Math.min(W / 390, H / 720));
    const makeBtn = (name: string, x: number, paint: typeof BUTTON.white, onTap: () => void): Label =>
        ui.pillButton(root, name, x, -H / 2 + inset.bottom + 40 * u, u, paint, () => { if (alive) onTap(); });
    const speedText = (): string => input.tr('ui.academy.mobile.lesson.speedNow', '{0} ×{1}', input.tr('ui.academy.mobile.speed', '加速'), clock.speed);
    const speedLabel = makeBtn('SpeedBtn', -W / 2 + inset.left + 72 * u, BUTTON.white, () => {
        clock.setSpeed(clock.speed === 1 ? 2 : 1);
        speedLabel.string = speedText();
    });
    const skipLabel = makeBtn('SkipBtn', W / 2 - inset.right - 72 * u, BUTTON.green, () => end(true));

    let offLocale: (() => void) | null = null;
    function relabel(): void {
        if (!alive) return;
        setText(caption, input.tr('ui.academy.mobile.burstTotal', '{0}總增益', input.tr('ui.stat.' + input.stat, STAT_ZH[input.stat] ?? '')));
        if (mentorText) setText(mentorText, input.tr('ui.academy.mobile.burstMentor', '教官 +{0}', mentorGain));
        setText(bannerText, input.tr('ui.academy.mobile.burstBanner', '大爆發'));
        for (const n of named) setText(n.view, n.text());
        speedLabel.string = speedText();
        skipLabel.string = input.tr('ui.academy.mobile.skip', '跳過');
    }
    relabel();
    try { offLocale = services().i18n.onLocaleChanged(() => relabel()); } catch { offLocale = null; }

    // ── 教官帶來幾點：有自己的底，蓋在所有東西上面，從教官飛向學生 ──
    const mentorGain = input.mentorGain ?? 0;
    let mentorTag: Node | null = null;
    let mentorText: TextPair | null = null;
    if (mentorGain > 0) {
        mentorTag = mk(root, 'MentorGain');
        const plate = new Pen(mentorTag.addComponent(Graphics), s);
        const half = (w: number, h: number): [number, number][] => [[-w + h, -h], [w - h, -h], [w, 0], [w - h, h], [-w + h, h], [-w, 0]];
        plate.poly(half(88, 25), col([255, 214, 60], 1));
        plate.poly(half(83, 21), col([28, 52, 112], 1));
        mentorText = textPair(mentorTag, 'MentorGainText', 31 * s, [255, 255, 255], [10, 24, 70], [10, 24, 70]);
        mentorText.root.active = true;
        mentorTag.active = false;
    }

    // ── 一幀 ──
    /** 橫拿：大頭飛到之後，學生移到中間接數字 */
    const studentX = (t: number): number => stage.target.x * (1 - clamp01((t - impacts[impacts.length - 1]) / 0.25));
    function drawBackground(t: number): void {
        // 背景變暗：學生身上留亮（粗圓環，中間空著）
        dimPen.g.clear();
        // 直拿：底下選課介面（能力列以下）與頂排壓暗，演出的字才讀得清楚
        if (!stage.wide) {
            const k = clamp01(t / 0.25);
            const { hw, hh } = stage;
            const band = (y0: number, y1: number, a: number): void => dimPen.poly([[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]], col([12, 4, 34], a * k));
            band(hh * 0.2, hh, 0.93);
            band(-hh, -hh * 0.62, 0.4);
        }
        const dim = burstDimAlpha(cfg, t);
        const lit = stage.wide ? { x: studentX(t), y: stage.target.y } : { x: stage.face.x, y: stage.face.y + 60 };
        const far = stage.hw + stage.hh;
        for (const [hole, share] of [[70, 0.55], [125, 0.45]] as const) dimPen.ring(lit.x, lit.y, hole + far / 2, far, col([12, 4, 34], dim * share));

        const p = backPen;
        // 第三段：旋轉彩虹放射
        if (cfg.tier === 3) {
            const b = cfg.booms[0] + 0.06;
            const a = (t < b ? 0.25 * clamp01((t - 0.3) / 0.7) : 0.6) * clamp01((t - 0.3) / 0.3);
            const beams = t >= b ? 14 : 9;
            const R = stage.hw + stage.hh;
            for (let i = 0; i < beams && a > 0; i++) {
                const a0 = ((i - 0.25) / beams - t * 0.07) * Math.PI * 2;
                const a1 = a0 + (Math.PI * 2) / beams * 0.55;
                p.poly([[stage.ray.x, stage.ray.y], [stage.ray.x + Math.cos(a0) * R, stage.ray.y + Math.sin(a0) * R], [stage.ray.x + Math.cos(a1) * R, stage.ray.y + Math.sin(a1) * R]],
                    col(RAINBOW[i % RAINBOW.length], a));
            }
        }
        // 彩虹光暈：橫拿照分鏡格 4，三段都是套住整個學生的大彩虹圈
        if (stage.wide && t > impacts[0]) {
            const v = t - impacts[0];
            const grown = 1 - (1 - clamp01(v / 0.5)) ** 3;
            const x = studentX(t);
            halo(p, x, stage.target.y, 128 + 24 * grown + 2.5 * Math.sin(t * 7), 34 + 6 * (cfg.tier - 1), clamp01(v / 0.2), t * 0.35);
            if (cfg.tier === 3) halo(p, x, stage.target.y, ((v * 330) % 260) + 60, 12, 0.6, t * 0.5);
            return;
        }
        if (stage.wide) return;
        if (cfg.tier === 1 && t > impacts[0]) {
            const v = t - impacts[0];
            halo(p, stage.face.x, stage.face.y, 66 + 16 * (1 - (1 - clamp01(v / 0.5)) ** 3) + 2.5 * Math.sin(t * 7), 17, clamp01(v / 0.2), t * 0.35);
        }
        if (cfg.tier === 2 && t > impacts[0]) {
            const v = t - impacts[0];
            rainbowArc(p, stage.arc.x, stage.arc.y, 168, 62, 0.92 * clamp01(v / 0.2), v / 0.55);
        }
        if (cfg.tier === 3 && t > cfg.booms[0] + 0.1) {
            const v = t - cfg.booms[0] - 0.1;
            const a = clamp01(v / 0.15);
            rainbowArc(p, stage.arc.x, stage.arc.y, 182, 70, a, 1);
            halo(p, stage.arc.x, stage.arc.y - 10, ((v * 330) % 260) + 60, 12, 0.7 * a, t * 0.5);
            halo(p, stage.arc.x, stage.arc.y - 10, ((v * 330 + 130) % 260) + 60, 8, 0.6 * a, -t * 0.5);
        }
    }

    /** 第三段：藍光能量往學生身上集中 */
    function drawCharge(t: number, states: readonly BurstHead[]): void {
        const boomAt = cfg.booms[0];
        if (cfg.tier !== 3 || t <= 0.35 || t >= boomAt) return;
        const p = backPen;
        const k = clamp01((t - 0.35) / 1.2);
        const cx = stage.target.x;
        const cy = stage.target.y - 15;
        const rnd = burstRandom(Math.floor(t / 0.07) + 1);
        const blues: readonly RGB[] = [[70, 190, 255], [120, 235, 255], [90, 120, 255], [210, 120, 255]];
        for (let j = 0; j < Math.floor(30 + 50 * k); j++) {
            const an = rnd() * Math.PI * 2;
            const ph = (rnd() + t * 1.9) % 1;
            const r0 = 230 - 190 * ph;
            const r1 = r0 + 14 + 34 * k;
            p.seg(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0, cx + Math.cos(an) * r1, cy + Math.sin(an) * r1, j % 3 === 0 ? 3 : 2, col(blues[j % 4], 0.3 + 0.7 * ph));
        }
        for (const h of states) {
            const pts: BurstPoint[] = [{ x: h.x, y: h.y }];
            for (let j = 1; j < 7; j++) {
                const f = j / 7;
                pts.push({ x: h.x + (cx - h.x) * f + (rnd() * 26 - 13), y: h.y + (cy - h.y) * f + (rnd() * 26 - 13) });
            }
            pts.push({ x: cx, y: cy });
            if (rnd() < 0.35 + 0.6 * k) {
                p.line(pts, 3, col([130, 225, 255], 1));
                p.line(pts, 1, col([255, 255, 255], 1));
            }
        }
        for (let q = 0; q < 3; q++) p.ring(cx, cy, 210 - 180 * ((t * 1.6 + q / 3) % 1), 3, col([90, 200, 255], 0.75));
        for (let q = 4; q >= 1; q--) p.circle(cx, cy, ((30 + 75 * k) * q) / 4, col([170, 230, 255], 0.2 + 0.1 * k));
    }

    function drawEffects(t: number): void {
        const p = frontPen;
        const R = cfg.tier === 1 ? 72 : cfg.tier === 2 ? 80 : 92;
        for (let i = 0; i < cfg.count; i++) {
            const b = cfg.booms[i];
            const at = stage.homes[i];
            boom(p, t, b, at.x, at.y, R, i);
            if (cfg.tier === 1) for (let j = 0; j < 3; j++) boom(p, t, b - 0.2 + j * 0.07, at.x + (j % 2 === 0 ? -46 : 46), at.y + 85 - j * 25, 22, 50 + j);
            scraps(p, t, b, at.x, at.y, cfg.tier === 1 ? 30 : cfg.tier === 2 ? 40 : 46, 100 + i, cfg.tier === 1 ? 95 : cfg.tier === 2 ? 120 : 150);
        }
        impacts.forEach((at, i) => {
            boom(p, t, at, stage.target.x, stage.target.y, cfg.tier === 1 ? 70 : cfg.tier === 2 ? 62 + i * 14 : 165, 200 + i);
            scraps(p, t, at, stage.target.x, stage.target.y, cfg.tier === 1 ? 26 : cfg.tier === 2 ? 30 : 130, 300 + i, cfg.tier === 1 ? 120 : cfg.tier === 2 ? 150 : 240, 1.3);
        });
        /** 示範座標 → 本版面（橫拿把左右拉開、上下收進畫面） */
        const sky = (x: number, y: number): [number, number] => (stage.wide
            ? [(x - 165) * (stage.hw / 165), -stage.hh + y * 0.6]
            : [x - 165, y - 357]);
        if (cfg.tier === 2) {
            FIREWORKS_2.forEach(([at, x, y, r], j) => {
                const [px, py] = sky(x, y);
                firework(p, t, at, px, py, FIREWORK[j % 7], r * 1.18, 24, 400 + j);
            });
        }
        if (cfg.tier === 3) {
            const rnd = burstRandom(5);
            for (let j = 0; j < 26; j++) {
                const [x, y] = SKY_3[j % SKY_3.length];
                const [px, py] = sky(x + rnd() * 36 - 18, y + rnd() * 32 - 16);
                firework(p, t, 1.66 + j * 0.108, px, py, FIREWORK[j % 7], 52 + rnd() * 28, 28, 500 + j);
            }
            // 兩側噴泉
            const v = t - 1.9;
            if (v > 0) {
                for (const side of [1, -1]) {
                    const r = burstRandom(side + 3);
                    for (let j = 0; j < 46; j++) {
                        const ph = (r() + v * 1.35) % 1;
                        const vx = side * (20 + r() * 100);
                        const vy = 190 + r() * 250;
                        const px = -side * (stage.hw - 6) + vx * ph;
                        const py = Math.min(308, stage.hh - 20) - vy * ph * 1.6 + 250 * ph * ph;
                        p.seg(px - vx * 0.05, py + vy * 0.06, px, py, 3, col(FIREWORK[j % 7], 1 - ph * 0.6));
                    }
                }
            }
        }
    }

    /** 每一幀都有的四邊彩色氛圍；白閃疊在它上面 */
    function drawMood(t: number): void {
        const p = topPen;
        p.g.clear();
        const a = burstVignetteAlpha(cfg, t);
        const { hw, hh } = stage;
        const SEG = 12;
        const perimeter = [
            { from: [-hw, -hh], to: [hw, -hh], inX: 0, inY: 1, depth: 78 },
            { from: [hw, -hh], to: [hw, hh], inX: -1, inY: 0, depth: 62 },
            { from: [hw, hh], to: [-hw, hh], inX: 0, inY: -1, depth: 78 },
            { from: [-hw, hh], to: [-hw, -hh], inX: 1, inY: 0, depth: 62 },
        ];
        perimeter.forEach((e, side) => {
            for (let k = 0; k < SEG; k++) {
                const hue = Math.floor((((side * SEG + k) / (SEG * 4) + t * 0.22) % 1) * RAINBOW.length);
                const at = (f: number, d: number): [number, number] => [
                    e.from[0] + (e.to[0] - e.from[0]) * f + e.inX * d,
                    e.from[1] + (e.to[1] - e.from[1]) * f + e.inY * d,
                ];
                // 三層由外而內越來越淡
                for (const [reach, share] of [[1, 0.25], [0.6, 0.3], [0.3, 0.4]] as const) {
                    p.poly([at(k / SEG, 0), at((k + 1) / SEG, 0), at((k + 1) / SEG, e.depth * reach), at(k / SEG, e.depth * reach)], col(RAINBOW[hue % RAINBOW.length], a * share));
                }
            }
        });
        const flash = burstFlashAlpha(cfg, t) * (reduce ? 0.35 : 1);
        if (flash > 0) p.poly([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], col([255, 253, 245], flash));
    }

    function render(): void {
        const t = clock.sceneMs / 1000;
        const states = heads.map((_, i) => burstHeadAt(cfg, stage, i, t));
        backPen.g.clear();
        frontPen.g.clear();
        drawBackground(t);
        drawCharge(t, states);
        if (student) student.setPosition(studentX(t) * s, -stage.target.y * s, 0);
        states.forEach((h, i) => {
            const node = heads[i];
            node.active = h.visible;
            if (!h.visible) return;
            const k = h.r / headBase;
            node.setPosition(h.x * s, -h.y * s, 0);
            node.setScale(k * h.sx, k * h.sy, 1);
            node.setRotationFromEuler(0, 0, h.rot);
            // 頭後方的彩色光
            for (let q = 3; q >= 1; q--) backPen.circle(h.x, h.y, h.r * (1 + 0.25 * q), col(RING[i % RING.length], 0.22 * h.k));
            if (h.trail.length > 1) {
                const width = cfg.tier === 3 ? 5 : 4;
                RAINBOW.forEach((c, j) => {
                    const pts = h.trail.map((q, idx) => ({ x: q.x, y: q.y + (j - 3) * width * ((idx + 1) / h.trail.length) }));
                    backPen.line(pts, width, col(c, 0.9));
                });
            }
            // 橫拿：震動中的大頭外圈放射金線（分鏡格 3）
            if (stage.wide && h.shaking) {
                const turn = Math.floor(t / 0.07) % 2;
                for (let j = 0; j < 16; j++) {
                    const an = ((j + turn * 0.5) / 16) * Math.PI * 2;
                    const from = h.r + 22;
                    const to = from + h.r * (j % 2 === 0 ? 0.75 : 0.45);
                    backPen.seg(h.x + Math.cos(an) * from, h.y + Math.sin(an) * from, h.x + Math.cos(an) * to, h.y + Math.sin(an) * to, 4, col([255, 214, 60], 0.9));
                }
            }
            if (h.shaking) {
                const fi = Math.floor(t / 0.07);
                crackers(backPen, h, h.r, 7 * Math.sin(fi * 1.7 + i), h.r * (cfg.tier === 1 ? 2.3 : 1.95));
                const rnd = burstRandom(fi * 31 + i + 1);
                for (const side of [-1, 1]) {
                    const px = h.x + side * h.r * 0.93;
                    const py = h.y + h.r * 0.3;
                    for (let j = 0; j < 7; j++) {
                        const an = rnd() * Math.PI * 2;
                        const L = 4 + rnd() * 13;
                        frontPen.seg(px, py, px + Math.cos(an) * L, py + Math.sin(an) * L, 2, col([255, 225, 90], 1));
                    }
                    frontPen.circle(px, py, 3, col([255, 255, 240], 1));
                    // 震動線
                    for (let j = 0; j < 2; j++) {
                        const a0 = (((side < 0 ? 180 : 0) - 62 + (fi % 2) * 8) * Math.PI) / 180;
                        frontPen.arc(h.x, h.y, h.r + 7 + j * 7, a0, a0 + (40 * Math.PI) / 180, 4, col(RAINBOW[(i * 2 + j + (side > 0 ? 3 : 0)) % 7], 0.94));
                    }
                }
            }
        });
        heads.forEach((_, i) => {
            for (const q of burstStarTrail(cfg, stage, i, t)) {
                star(frontPen, q.x, q.y, q.r * 1.25, col([150, 90, 0], 0.7 * q.alpha));
                star(frontPen, q.x, q.y, q.r, col([255, 220, 70], q.alpha));
            }
        });
        drawEffects(t);
        drawMood(t);

        numbers.forEach((n, i) => {
            const st = burstNumberAt(n, stage, t);
            const view = numberViews[i];
            view.root.active = st.visible;
            if (!st.visible) return;
            view.root.setPosition(st.x * s, -st.y * s, 0);
            view.root.setScale(st.sx, st.sy, 1);
        });

        totalPen.g.clear();
        for (const n of named) {
            const v = t - cfg.show;
            n.view.root.active = v >= 0;
            if (v < 0) continue;
            const k = 1 + 0.5 * (1 - clamp01(v / 0.22));
            n.view.root.setPosition(n.x * s, -n.y * s, 0);
            n.view.root.setScale(k, k, 1);
        }
        const total = burstTotalAt(cfg, numbers, plan.gain, t);
        totalText.root.active = total.visible;
        caption.root.active = total.visible;
        banner.active = total.banner > 0;
        if (total.visible) {
            const { x, y } = stage.total;
            if (cfg.tier === 3) {
                for (let j = 0; j < 16; j++) {
                    const an = (j / 16) * Math.PI * 2 + t * 1.3;
                    totalPen.poly([[x, y], [x + Math.cos(an - 0.09) * 165, y + Math.sin(an - 0.09) * 105], [x + Math.cos(an + 0.09) * 165, y + Math.sin(an + 0.09) * 105]],
                        col(RAINBOW[j % 7], 0.82));
                }
            }
            for (let q = 3; q >= 1; q--) totalPen.circle(x, y, (totalSize * 1.35 * q) / 3, col(cfg.tier === 3 ? [120, 30, 120] : [255, 255, 225], 0.2));
            setText(totalText, stage.wide ? `+${total.value} ${input.tr('ui.stat.' + input.stat, STAT_ZH[input.stat] ?? '')}` : '+' + total.value);
            totalText.root.setPosition(x * s, -y * s, 0);
            totalText.root.setScale(total.scale, total.scale, 1);
            caption.root.setPosition(x * s, -(y + totalSize * 0.63) * s, 0);
            if (stage.wide) caption.root.active = false;
        }
        if (mentorTag) {
            const tag = burstMentorTagAt(cfg, stage, t);
            mentorTag.active = tag.visible && total.visible;
            mentorTag.setPosition(tag.x * s, -tag.y * s, 0);
            mentorTag.setScale(tag.scale, tag.scale, 1);
        }
        if (total.banner > 0) {
            banner.setPosition(0, -stage.bannerY * s, 0);
            banner.setScale(total.banner, total.banner, 1);
            banner.setRotationFromEuler(0, 0, 3);
        }

        if (!reduce) {
            const c = burstCameraAt(cfg, t);
            camera(c.dx, c.dy, c.zoom);
        }
    }

    const driver = { k: 0 };
    let lastAt = Date.now();
    render();
    tween(driver)
        .to(60, { k: 1 }, {
            onUpdate: () => {
                if (!alive || ended) return;
                const now = Date.now();
                const dt = now - lastAt;
                lastAt = now;
                clock.advance(dt);
                if (alive && !ended) render();
            },
        })
        .start();

    function cleanup(): void {
        if (!alive) return;
        alive = false;
        clock.dispose();
        Tween.stopAllByTarget(driver);
        const op = root.isValid ? root.getComponent(UIOpacity) : null;
        if (op) Tween.stopAllByTarget(op);
        camera(0, 0, 1);
        if (offLocale) { try { offLocale(); } catch { /* 服務已拆除 */ } offLocale = null; }
        if (root.isValid) root.destroy();
        try { services().resource.releaseByTag(tag); } catch { /* 服務已拆除 */ }
    }

    /** 播完或跳過：停止推進、鏡頭復位、淡出後銷毀，再通知；只會一次 */
    function end(skipped: boolean): void {
        if (!alive || ended) return;
        ended = true;
        const speed = clock.speed;
        clock.dispose();
        Tween.stopAllByTarget(driver);
        camera(0, 0, 1);
        const done = (): void => { cleanup(); onEnd({ skipped, speed }); };
        if (skipped || !root.isValid) { done(); return; }
        const op = root.addComponent(UIOpacity);
        tween(op).to(0.2, { opacity: 0 }).call(done).start();
    }

    return {
        skip(): void { end(true); },
        dispose(): void { cleanup(); },
    };
}
