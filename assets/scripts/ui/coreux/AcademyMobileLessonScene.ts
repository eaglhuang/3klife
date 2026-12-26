// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileLessonScene — 學府手機版「上課演出」（全螢幕蓋層，引擎結算後才建立，不影響結果）。
 * 時間軸與分配在 AcademyLessonTimeline／AcademyLessonSplit（純函式）；這裡只負責畫面。
 * 外觀「生活模擬風」（使用者定案 2026-12-24，色票／圓角在 AcademyMobileSkin，與選課頁一致）：
 * 上方白色課名卡、學員頭上心情泡泡與想的課、下方人物狀態卡（結算成果）、左下加速右下跳過的亮面膠囊鈕。
 * 單一 tween 推進時間，每幀只改節點的位置／縮放／角度／透明度，不重建節點、不換圖。
 * 各課動作、道具剪影、大成功與失手反應在 AcademyLessonActs（資料）與 LessonActRig（節點）。
 *
 * 生命週期：演完停在結算條 LESSON_HOLD_MS 毫秒（或玩家點一下／按跳過）後淡出 0.2 秒，本場景「自己銷毀」再呼叫 onDone；
 * 所以 onDone 被呼叫時全螢幕擋點擊的節點已經不在。呼叫端之後再呼叫 handle.dispose() 無作用，也安全。
 * 圖以專屬標籤向 ResourceManager 借用，離開時只還自己借的（不動別人共用的頭像）。
 */
import {
    BlockInputEvents, Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, sys,
    LabelOutline, tween, Tween, UIOpacity, UITransform,
} from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadFirstAvailableArtCandidate } from '../../core/systems/GeneralArtPaths';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import type { AcademyStatKey, LessonSceneInput, LessonSceneHandle } from './AcademyMobileTypes';
import {
    STUDENT_RIM_OFFSETS, STUDENT_RIM_RGB, STUDENT_SHADOW_RGB,
    chibiOf, headOf, sceneOf, studentChibiOf, studentHeadOf, studentHeroOf, studentShadowOf,
} from './AcademyMobileArt';
import { statIconPath } from './AcademyMobileLayout';
import { LESSON_BASE_SOURCE, fitChunksToGain, mergeMomentChunks, planNumberChunks } from './AcademyLessonSplit';
import { LessonActRig } from './AcademyMobileFx';
import { LESSON_BOTCH_MS } from './AcademyLessonActs';
import {
    LESSON_CHUNK_LIFE_MS, LESSON_CHUNK_RISE_MS, LESSON_ENTER_END_MS, LESSON_FLOAT_PEAK, LessonClock, clampFloatX, lessonArrivedSum, lessonChunkAt, lessonChunkStartMs,
    lessonFloatHalfWidth, lessonParticlesAt, lessonPhaseAt, lessonRainbowAlpha, placeLessonFloats,
} from './AcademyLessonTimeline';
import type { LessonFloatBox, LessonParticle, LessonPoint } from './AcademyLessonTimeline';
import { BUTTON, CARD, CHIP, SKIN, PILL, flat, glyph, moodFace } from './AcademyMobileSkin';
import type { GlyphName } from './AcademyMobileSkin';
import { uxTextWidth } from './UxDraw';
import type { UxPaintSpec } from './UxDraw';

/** 候選載圖等多久（毫秒）還沒好就先用替代畫面開演 */
const LOAD_WAIT_MS = 1500;
/** 演完停在結算條多久（毫秒，真實時間） */
export const LESSON_HOLD_MS = 600;
const DEFAULT_W = 720;
const DEFAULT_H = 1280;
/** 文字列與按鈕用的手機邏輯寬高：蓋層的設計寬可能是一千多，不放大的話字只剩三分之一大 */
const HUD_W = 390;
const HUD_H = 720;
/** 左下加速、右下跳過（手機邏輯尺寸，高至少 60） */
const BTN_W = 150;
const BTN_H = 68;
/** 數字滾動時數值放大的持續時間（毫秒） */
const ROLL_POP_MS = 260;
/** 小字下限（手機邏輯尺寸）：360x640 換算約 14 螢幕像素 */
const FONT = 16;
/** 上方課名卡高 */
const TITLE_H = 72;
/** 成果狀態卡高：有附加增量多一列 */
const CARD_H = 144;
const CARD_H_EXTRA = 176;

interface Actor {
    root: Node;
    id: string;
    burst: boolean;
    homeX: number;
    homeY: number;
    h: number;
    aura: Node | null;
    auraOp: UIOpacity | null;
    op: UIOpacity;
    star: Node;
    starOp: UIOpacity;
}

interface ChunkView { node: Node; op: UIOpacity; halo: Node; haloOp: UIOpacity; label: Label; source: string; value: number; fromX: number; fromY: number; text: string; size: number }
/** 飄字描邊寬（設計單位；字寬估算時左右各留一次） */
const FLOAT_OUTLINE = 12;

let sceneSeq = 0;

function mk(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    if (w > 0 || h > 0) n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    return n;
}

/** 色票字串（#rrggbb 或 #rrggbbaa）→ Color */
function hex(value: string): Color {
    const at = (i: number): number => (value.length > i ? parseInt(value.slice(i, i + 2), 16) : 255);
    return new Color(at(1), at(3), at(5), at(7));
}
const rgbOf = (value: string): number[] => { const c = hex(value); return [c.r, c.g, c.b]; };

/** 在既有 Graphics 上畫一塊圓角（中心座標）；paint 的圓角與框線是 UxStyle 單位，這裡除以 2 */
function paintRound(g: Graphics, x: number, y: number, w: number, h: number, paint: UxPaintSpec): void {
    const r = Math.min(paint.radius / 2, w / 2, h / 2);
    g.fillColor = hex(paint.fill);
    g.roundRect(x - w / 2, y - h / 2, w, h, r);
    g.fill();
    if (paint.edge && paint.line > 0) {
        g.strokeColor = hex(paint.edge);
        g.lineWidth = paint.line / 2;
        g.roundRect(x - w / 2, y - h / 2, w, h, r);
        g.stroke();
    }
}

function fillRect(parent: Node, name: string, w: number, h: number, x: number, y: number, color: Color, anchorLeft = false, radius = 0): Node {
    const n = mk(parent, name, w, h, x, y);
    const ui = n.getComponent(UITransform);
    if (ui && anchorLeft) ui.setAnchorPoint(0, 0.5);
    const g = n.addComponent(Graphics);
    g.fillColor = color;
    if (radius > 0) g.roundRect(anchorLeft ? 0 : -w / 2, -h / 2, w, h, Math.min(radius, h / 2));
    else g.rect(anchorLeft ? 0 : -w / 2, -h / 2, w, h);
    g.fill();
    return n;
}

/** 浮起來的白色面板：柔陰影＋圓角白底；wood＝上緣一條木色細邊 */
function panel(parent: Node, name: string, w: number, h: number, paint: UxPaintSpec = CARD, wood = false, x = 0, y = 0): Node {
    const n = mk(parent, name, w, h, x, y);
    const g = n.addComponent(Graphics);
    paintRound(g, 0, -4, w - 2, h, flat(SKIN.shadow, paint.radius));
    paintRound(g, 0, 0, w, h, paint);
    if (wood) paintRound(g, 0, h / 2 - 5, w - 44, 4, flat(SKIN.wood));
    return n;
}

function disc(parent: Node, name: string, r: number, x: number, y: number, color: string): Node {
    const n = mk(parent, name, r * 2, r * 2, x, y);
    const g = n.addComponent(Graphics);
    g.fillColor = hex(color);
    g.circle(0, 0, r);
    g.fill();
    return n;
}

/** 色票向量小圖示（與選課頁同一份路徑）；中心座標、邊長 size */
function icon(parent: Node, name: GlyphName, size: number, x: number, y: number, color: string, weight = 0.11): Node {
    const n = mk(parent, 'Glyph_' + name, size, size, x, y);
    const g = n.addComponent(Graphics);
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineJoin = Graphics.LineJoin.ROUND;
    for (const s of glyph(name, { x: 0, y: 0, w: size, h: size }, color, weight)) {
        for (const p of s.paths) {
            for (let i = 0; i + 1 < p.length; i += 2) {
                const px = p[i] * size - size / 2;
                const py = size / 2 - p[i + 1] * size;
                if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            if (s.stroke) { g.strokeColor = hex(color); g.lineWidth = s.stroke; g.stroke(); }
            else { g.close(); g.fillColor = hex(color); g.fill(); }
        }
    }
    return n;
}

/** 太長就縮字塞進寬度 */
function shrink(l: Label, w: number): void {
    l.node.getComponent(UITransform)!.setContentSize(w, l.lineHeight + 8);
    l.overflow = Label.Overflow.SHRINK;
}

function mkLabel(parent: Node, name: string, text: string, size: number, color: Color, x = 0, y = 0, w = 0, left = false): Label {
    const n = mk(parent, name, w || size * 8, size + 12, x, y);
    if (left) n.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 4;
    l.color = color;
    l.isBold = true;
    l.horizontalAlign = left ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    return l;
}

const SPARK_COLORS = [rgbOf(SKIN.gold), rgbOf(SKIN.mood.LOW)];
const PAPER_COLORS = [rgbOf(SKIN.coral), rgbOf(SKIN.pink), rgbOf(SKIN.sky), rgbOf(SKIN.gold)];
const FIREWORK_COLORS = [rgbOf(SKIN.gold), rgbOf(SKIN.pink)];
/** 彩虹弧：五維色（由外而內） */
const RAINBOW_COLORS = [SKIN.stat.str, SKIN.stat.cha, SKIN.gold, SKIN.stat.pol, SKIN.stat.lea, SKIN.stat.int].map(rgbOf);

interface RainbowArc { x: number; y: number; r: number; alpha: number }

/** 爆竹／煙火／彩虹光弧的畫法全集中在這裡（暫用 Graphics，換正式貼圖時只改這個函式） */
function drawLessonParticles(g: Graphics, list: readonly LessonParticle[], arc: RainbowArc): void {
    g.clear();
    const paint = (c: number[], alpha: number): Color => new Color(c[0], c[1], c[2], Math.max(0, Math.min(255, Math.round(alpha * 255))));
    if (arc.alpha > 0) {
        // 開放弧線（25°～155°），掛在天上，不圍住任何頭像
        g.lineWidth = 12;
        RAINBOW_COLORS.forEach((c, i) => {
            g.strokeColor = paint(c, arc.alpha * 0.6);
            const r = arc.r - i * 11;
            for (let k = 0; k <= 24; k++) {
                const a = ((25 + (130 * k) / 24) * Math.PI) / 180;
                const x = arc.x + Math.cos(a) * r;
                const y = arc.y + Math.sin(a) * r;
                if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
            }
            g.stroke();
        });
    }
    for (const p of list) {
        const table = p.kind === 'paper' ? PAPER_COLORS : p.kind === 'spark' ? SPARK_COLORS : FIREWORK_COLORS;
        g.fillColor = paint(table[p.color % table.length], p.alpha);
        if (p.kind === 'paper') {
            const cx = Math.cos(p.angle) * p.size;
            const cy = Math.sin(p.angle) * p.size;
            g.moveTo(p.x + cx, p.y + cy);
            g.lineTo(p.x - cy * 0.5, p.y + cx * 0.5);
            g.lineTo(p.x - cx, p.y - cy);
            g.lineTo(p.x + cy * 0.5, p.y - cx * 0.5);
            g.close();
        } else {
            g.circle(p.x, p.y, p.size);
        }
        g.fill();
    }
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function openAcademyLessonScene(parent: Node, input: LessonSceneInput, onDone: () => void): LessonSceneHandle {
    const parentUi = parent.getComponent(UITransform);
    const W = parentUi && parentUi.width > 0 ? parentUi.width : DEFAULT_W;
    const H = parentUi && parentUi.height > 0 ? parentUi.height : DEFAULT_H;
    const inset = computeSafeInsets({ width: W, height: H }, (sys.getSafeAreaRect?.() ?? null));
    /** 文字列與按鈕的放大倍率（手機邏輯尺寸 → 蓋層設計尺寸） */
    const u = Math.max(1, Math.min(W / HUD_W, H / HUD_H));

    const tag = 'academy-lesson-' + (++sceneSeq);
    let alive = true;
    let finished = false;
    let reached = false;
    let holdMs = 0;
    const clock = new LessonClock(() => { reached = true; });
    const hasBurst = !input.failed && input.split.mentors.some((m) => m.burst && m.amount > 0);

    const loadFrame = (paths: readonly string[]): Promise<SpriteFrame | null> => {
        if (paths.length === 0) return Promise.resolve(null);
        return loadFirstAvailableArtCandidate<SpriteFrame>(
            paths,
            (path) => services().resource.loadSpriteFrame(path, { tags: [tag] }).catch(() => null),
        ).then((f) => {
            if (!alive) {
                // 載圖回來時已離開：把這個標籤借的再還一次，不建節點
                try { services().resource.releaseByTag(tag); } catch { /* 服務已拆除 */ }
                return null;
            }
            return f;
        }).catch(() => null);
    };
    const ratioOf = (f: SpriteFrame, fallback: number): number => {
        const o = f.originalSize;
        return o && o.height > 0 ? o.width / o.height : fallback;
    };

    // ── 根節點：全螢幕擋住底下點擊；開演時淡入（圖載好才開演，不先露出色塊） ──
    const root = mk(parent, 'AcademyLessonScene', W, H, 0, 0);
    root.addComponent(BlockInputEvents);
    const rootOp = root.addComponent(UIOpacity);
    rootOp.opacity = 0;
    const bg = mk(root, 'Bg', W, H);
    fillRect(bg, 'BgColor', W, H, 0, 0, hex(SKIN.slate));
    const bgSprite = mk(bg, 'BgSprite', W, H);
    bgSprite.active = false;
    fillRect(bg, 'Mist', W, H, 0, 0, hex(SKIN.mist));

    // ── 角色（腳底錨點，同一地面線；學員在左稍後、陪練在右前）──
    const stage = mk(root, 'Stage', W, H);
    const actors: Actor[] = [];
    let studentNode: Node | null = null;
    let studentReady: Promise<unknown> = Promise.resolve();
    const mentors = input.split.mentors.filter((m) => m.amount > 0 || m.burst).slice(0, 3);
    // 成果卡貼在按鈕列上方；腳底線放在成果卡上緣之上，避免卡蓋住人物腳
    const hasExtra = input.split.mentors.some((m) => m.amount > 0) || input.extraGains.some((e) => e.amount > 0);
    const btnY = -H / 2 + inset.bottom + (12 + BTN_H / 2) * u;
    const barH = hasExtra ? CARD_H_EXTRA : CARD_H;
    const barY = btnY + (BTN_H / 2 + 12 + barH / 2) * u;
    const groundY = Math.max(-H * 0.12, barY + (barH / 2 + 12) * u);

    const makeActor = (id: string, name: string, burst: boolean, x: number, h: number, student?: { gender?: string | null; age?: number | null }): Actor => {
        const node = mk(stage, 'Actor_' + id, h * 0.7, h, x, groundY);
        node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
        const op = node.addComponent(UIOpacity);
        op.opacity = 255;
        // 陪練沒有替代畫面：圖都載不到就整個不畫（節點先停用，載到圖才啟用），不畫問號或色塊
        if (!student) node.active = false;
        else studentNode = node;
        let aura: Node | null = null;
        let auraOp: UIOpacity | null = null;
        if (burst) {
            aura = mk(node, 'Aura', h, h, 0, h * 0.5);
            const ag = aura.addComponent(Graphics);
            const cols = [SKIN.stat.cha, SKIN.gold, SKIN.stat.pol, SKIN.stat.lea, SKIN.stat.int].map((c) => hex(c + '40'));
            cols.forEach((c, i) => { ag.fillColor = c; ag.circle(0, 0, h * (0.52 - i * 0.05)); ag.fill(); });
            auraOp = aura.addComponent(UIOpacity);
            auraOp.opacity = 0;
            aura.setSiblingIndex(0);
        }
        // 成果時的星光（畫一次，之後只改透明度與縮放）
        const star = mk(node, 'Star', h * 0.2, h * 0.2, 0, h * 0.95);
        const starOp = star.addComponent(UIOpacity);
        starOp.opacity = 0;
        const sg = star.addComponent(Graphics);
        sg.fillColor = hex(SKIN.gold);
        for (let k = 0; k < 10; k++) {
            const r = k % 2 === 0 ? h * 0.1 : h * 0.04;
            const a = Math.PI / 2 + (k * Math.PI) / 5;
            if (k === 0) sg.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sg.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        sg.close();
        sg.fill();
        const actor: Actor = { root: node, id, burst, homeX: x, homeY: groundY, h, aura, auraOp, op, star, starOp };
        const addSprite = (frame: SpriteFrame, w: number, ht: number, y: number, dx = 0, color?: Color): void => {
            const sp = mk(node, 'Art', w, ht, dx, y);
            sp.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
            const s = sp.addComponent(Sprite);
            s.sizeMode = Sprite.SizeMode.CUSTOM;
            s.spriteFrame = frame;
            if (color) s.color = color;
            node.active = true;
            // 星光與蓄勢光環之後、依加入順序疊（剪影的金邊先加、在本體底下）
            sp.setSiblingIndex(node.children.length - 1);
        };
        if (student) {
            // 學員載圖順序：學員／本人 Q 版 → 本人立繪 → 壓暗的剪影底圖；一定是真人形
            const artId = input.studentArtId ?? id;
            const shadow = studentShadowOf(student);
            const place = (f: SpriteFrame, dark: boolean): void => {
                const ratio = ratioOf(f, 0.6);
                const wd = Math.min(h * ratio, h * 1.2);
                const ht = wd / ratio;
                if (dark) {
                    const px = Math.max(3, h * 0.006);
                    for (const [dx, dy] of STUDENT_RIM_OFFSETS) addSprite(f, wd, ht, dy * px, dx * px, new Color(...STUDENT_RIM_RGB, 255));
                }
                addSprite(f, wd, ht, 0, 0, dark ? new Color(...STUDENT_SHADOW_RGB, 255) : undefined);
            };
            studentReady = loadFrame(studentChibiOf(artId, student)).then((f) => {
                if (f) { place(f, false); return undefined; }
                return loadFrame(studentHeroOf(artId, student).filter((p) => p !== shadow)).then((hf) => {
                    if (hf) { place(hf, false); return undefined; }
                    return loadFrame([shadow]).then((sf) => { if (sf) place(sf, true); });
                });
            });
        } else {
            // 陪練載圖順序：Q 版全身 → Q 頭加身體底座；都沒有就不畫（不用「未知頭像」問號圖）
            void loadFrame(chibiOf(id)).then((f) => {
                if (f) { addSprite(f, h * Math.min(1.2, ratioOf(f, 0.8)), h, 0); return null; }
                return loadFrame(headOf(id).filter((p) => p.indexOf('unknown_avatar') < 0)).then((hf) => {
                    if (!hf) return null;
                    // 只有頭像：不畫色塊身體，免得看起來像藍色方塊
                    addSprite(hf, h * 0.55, h * 0.55, h * 0.4);
                    return null;
                });
            });
        }
        actors.push(actor);
        return actor;
    };

    // 人物高約畫面 45%；多個陪練時略小並允許重疊，但 x 夾在畫面內不出界
    const studentH = H * 0.42;
    const mentorH = H * (mentors.length <= 1 ? 0.37 : 0.32);
    const clampX = (x: number, h: number): number => Math.max(-W / 2 + h * 0.35, Math.min(W / 2 - h * 0.35, x));
    const student = makeActor(input.studentId, input.studentName, false, clampX((mentors.length > 0 ? 0.36 : 0.5) * W - W / 2, studentH), studentH, { gender: input.studentGender, age: input.studentAge });
    // 陪練站在學員右側旁邊（緊鄰，多人時依序往右疊）
    const fracs = mentors.length === 1 ? [0.6] : mentors.length === 2 ? [0.6, 0.74] : [0.6, 0.72, 0.84];
    mentors.forEach((m, i) => { makeActor(m.id, m.name, m.burst, clampX(fracs[i] * W - W / 2, mentorH), mentorH); });
    // 學員站最前面（陪練在旁邊、稍後面）
    if (studentNode) (studentNode as Node).setSiblingIndex(stage.children.length - 1);

    // 道具與反應：疊在自己的角色正上方（後面的角色道具不蓋到前面的人）
    const rigs: LessonActRig[] = actors.map((a, idx) => {
        const great = hasBurst && (a === student || a.burst);
        const rig = new LessonActRig(stage, input.stat, input.failed ? 'fail' : great ? 'great' : 'good', idx, a.h, a.homeX, a.homeY, a.homeX < 0 ? 1 : -1);
        rig.root.setSiblingIndex(a.root.getSiblingIndex() + 1);
        rig.root.active = a.root.active;
        return rig;
    });

    // 背景圖：橫圖置中裁切滿版；載到才換上，等太久先開演
    const sceneReady = loadFrame(sceneOf(input.stat)).then((f) => {
        if (f) {
            const s = bgSprite.addComponent(Sprite);
            s.sizeMode = Sprite.SizeMode.CUSTOM;
            s.spriteFrame = f;
            const o = f.originalSize;
            const tw = o && o.width > 0 ? o.width : W;
            const th = o && o.height > 0 ? o.height : H;
            const k = Math.max(W / tw, H / th);
            bgSprite.getComponent(UITransform)!.setContentSize(tw * k, th * k);
            bgSprite.active = true;
        }
    });
    // 背景和學員都好了才開演（太久由 lateStart 先開）
    void Promise.all([sceneReady, studentReady]).catch(() => undefined).then(() => startShow());

    // ── 閃光（蓄勢爆發：暖金色、低透明度，不做白閃）──
    // 閃光：UIOpacity 套在 Graphics 上實測無效（整片不透明），所以把透明度直接寫進 fillColor 的 alpha 重畫
    const flash = mk(root, 'Flash', W, H, 0, 0);
    const flashG = flash.addComponent(Graphics);
    const flashRgb = hex(SKIN.goldPale);
    let flashAlpha = 0;
    const paintFlash = (alpha: number): void => {
        flashG.clear();
        if (alpha > 0) {
            flashG.fillColor = new Color(flashRgb.r, flashRgb.g, flashRgb.b, alpha);
            flashG.rect(-W / 2, -H / 2, W, H);
            flashG.fill();
        }
        flashAlpha = alpha;
    };
    flash.active = false;

    // ── 爆竹／煙火粒子層（單一 Graphics 節點）──
    const fx = mk(root, 'Particles', W, H).addComponent(Graphics);
    let fxDirty = false;
    const burstActors = actors.filter((a) => a !== student && a.burst && hasBurst);
    const heads: LessonPoint[] = burstActors.map((a) => ({ x: a.homeX + a.h * 0.2, y: a.homeY + a.h * 0.88 }));
    const sky: LessonPoint[] = [{ x: -W * 0.24, y: H * 0.2 }, { x: W * 0.22, y: H * 0.26 }];
    const arcR = W * 0.46;
    // 弧的兩端落在最高的頭上方
    const arcY = groundY + studentH + 50 - arcR * Math.sin((25 * Math.PI) / 180);

    // ── 上方課名卡（白底圓角：課色圓章＋課名）──
    const statKey: AcademyStatKey = input.stat in SKIN.stat ? input.stat : 'str';
    const statHex = SKIN.stat[statKey];
    const viewW = (W - inset.left - inset.right) / u;
    const centerX = (inset.left - inset.right) / 2;
    const titleW = Math.min(viewW - 16, Math.max(200, Math.ceil(uxTextWidth(input.title, 26)) + 112));
    const titleNode = panel(root, 'Title', titleW, TITLE_H, CARD, true, centerX, H / 2 - inset.top - (8 + TITLE_H / 2) * u);
    titleNode.setScale(u, u, 1);
    disc(titleNode, 'IconRing', 28, -titleW / 2 + 40, -2, SKIN.white);
    disc(titleNode, 'IconDisc', 25, -titleW / 2 + 40, -2, statHex);
    icon(titleNode, statKey, 30, -titleW / 2 + 40, -2, SKIN.white);
    /** 共用扁平屬性圖示疊在向量圖示上；載不到就維持原畫法 */
    const flatIcon = (host: Node, size: number, x: number, y: number): void => {
        void loadFrame([statIconPath(statKey)]).then((f) => {
            if (!f || !alive) return;
            const s = mk(host, 'StatFlat', size, size, x, y).addComponent(Sprite);
            s.sizeMode = Sprite.SizeMode.CUSTOM;
            s.spriteFrame = f;
        });
    };
    flatIcon(titleNode, 52, -titleW / 2 + 40, -2);
    shrink(mkLabel(titleNode, 'Text', input.title, 26, hex(SKIN.ink), -titleW / 2 + 80, -2, titleW - 94, true), titleW - 94);

    // ── 頭上的心情泡泡與想的課（心情沒資料就不畫心情；失敗不畫想課泡泡）──
    // 文字一律由 input.tr 取（鍵＋zh 預設值）；字串在 relabel() 統一設定，語系切換時重套
    const headTop = groundY + studentH;
    const moodTextOf = (): string => {
        const m = input.mood;
        if (!m) return '';
        return m.before.id === m.after.id ? m.after.label : input.tr('ui.academy.mobile.lesson.moodChange', '{0} → {1}', m.before.label, m.after.label);
    };
    const bubbles = mk(root, 'Bubbles', W, H);
    const bubblesOp = bubbles.addComponent(UIOpacity);
    bubblesOp.opacity = 0;
    const edgeL = -W / 2 + inset.left + 8 * u;
    const edgeR = W / 2 - inset.right - 8 * u;
    let moodOp: UIOpacity | null = null;
    let moodLabel: Label | null = null;
    let faceBeforeOp: UIOpacity | null = null;
    let faceAfterOp: UIOpacity | null = null;
    /** 泡泡群依文字寬重排：心情字牌在表情左側，整組夾在畫面內 */
    let layoutBubbles: () => void = () => {};
    const think = input.failed ? null : panel(bubbles, 'ThinkBubble', 62, 42, CHIP);
    if (think) {
        think.setScale(u, u, 1);
        icon(think, statKey, 28, 0, 0, statHex);
        disc(think, 'Dot1', 7, -20, -24, SKIN.white);
        disc(think, 'Dot2', 4, -27, -36, SKIN.white);
    }
    let pin: Node | null = null;
    let chip: Graphics | null = null;
    const mood = input.mood;
    if (mood) {
        pin = mk(bubbles, 'MoodBubble', 50, 56);
        pin.setScale(u, u, 1);
        disc(pin, 'Shadow', 24, 0, -3, SKIN.shadow);
        icon(pin, 'tail', 16, 0, -24, SKIN.white);
        disc(pin, 'Ring', 23, 0, 0, SKIN.white);
        const face = (name: string, id: string): UIOpacity => {
            const f = disc(pin!, name, 19, 0, 0, SKIN.mood[id] ?? SKIN.teal);
            icon(f, moodFace(id), 30, 0, 0, SKIN.white, 0.09);
            return f.addComponent(UIOpacity);
        };
        faceBeforeOp = face('FaceBefore', mood.before.id);
        faceAfterOp = face('FaceAfter', mood.after.id);
        faceAfterOp.opacity = 0;
        const note = mk(pin, 'MoodNote', 10, 10);
        moodOp = note.addComponent(UIOpacity);
        moodOp.opacity = 0;
        chip = mk(note, 'MoodChip', 10, 30).addComponent(Graphics);
        moodLabel = mkLabel(note, 'MoodText', '', FONT, hex(SKIN.ink));
    }
    layoutBubbles = (): void => {
        const half = 23 * u;
        const chipW = moodLabel ? Math.min(viewW - 140, Math.ceil(uxTextWidth(moodTextOf(), FONT)) + 24) : 0;
        const chipSpan = chipW > 0 ? (chipW + 4) * u : 0;
        // 表情在學員頭頂中偏左，想的課在右上
        // 失手時頭頂有烏雲：心情泡泡挪到左上，不被蓋住
        const wantX = input.failed ? edgeL + chipSpan + half : student.homeX - 14 * u;
        const x = Math.min(edgeR - half - (think ? 66 * u : 0), Math.max(edgeL + chipSpan + half, wantX));
        const ceiling = H / 2 - inset.top - (8 + TITLE_H + 30) * u;
        const y = input.failed ? Math.max(headTop + 28 * u, Math.min(ceiling, headTop + 80 * u)) : headTop + 28 * u;
        if (pin) pin.setPosition(x, y, 0);
        if (think) think.setPosition(x + 62 * u, y - 4 * u, 0);
        if (chip && moodLabel) {
            const cx = -(23 + 4 + chipW / 2);
            chip.clear();
            paintRound(chip, cx, 0, chipW, 30, CHIP);
            moodLabel.node.setPosition(cx, 0, 0);
            shrink(moodLabel, chipW - 12);
        }
    };

    // ── 失敗與蓄勢字樣（膠囊字牌）──
    const failedTextOf = (): string => input.tr('ui.academy.mobile.missed', '這次沒練成');
    const badgeW = Math.min(viewW - 40, 260);
    const badge = (name: string, fill: string, y: number): { op: UIOpacity; label: Label; node: Node } => {
        const n = panel(root, name + 'Badge', badgeW, 44, { ...CHIP, fill }, false, centerX, y);
        n.setScale(u, u, 1);
        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        const label = mkLabel(n, name, '', 22, hex(SKIN.ink), 0, 0, badgeW - 24);
        shrink(label, badgeW - 24);
        return { op, label, node: n };
    };
    const failed = badge('Failed', SKIN.white, groundY + 32 * u);
    const failLabel = failed.label;
    const failOp = failed.op;
    failed.node.active = input.failed;
    const burst = badge('BurstText', SKIN.goldPale, H / 2 - inset.top - (8 + TITLE_H + 30) * u);
    const burstLabel = burst.label;
    const burstOp = burst.op;
    burst.node.active = hasBurst;

    // ── 人物狀態卡（成果）──
    // 實際增量 = 訓練後 − 訓練前（上限截掉時會小於引擎 total）；數字加總一定等於它
    const gain = input.failed ? 0 : Math.max(0, input.after - input.before);
    const barW = Math.min(viewW - 20, 370);
    // 由上而下：頭像名字／課與增量／能力條／數值／附加增量
    const barTop = barH / 2;
    const barRowNameY = barTop - 24;
    const barRowStatY = barTop - 62;
    const barRowTrackY = barTop - 93;
    const barRowFootY = barTop - 119;
    const bar = panel(root, 'Settle', barW, barH, CARD, true, centerX, barY);
    bar.setScale(u, u, 1);
    const barOp = bar.addComponent(UIOpacity);
    barOp.opacity = 0;
    const avX = -barW / 2 + 40;
    const avY = barTop - 14;
    disc(bar, 'AvatarRing', 32, avX, avY, SKIN.teal);
    disc(bar, 'AvatarBg', 29, avX, avY, SKIN.mint);
    const initial = mkLabel(bar, 'Initial', Array.from(input.studentName)[0] ?? '', 26, hex(SKIN.tealDeep), avX, avY, 56);
    void loadFrame(studentHeadOf(input.studentArtId ?? input.studentId)).then((f) => {
        if (!f || !alive) return;
        initial.node.active = false;
        const hd = mk(bar, 'Avatar', 42, 42, avX, avY);
        const s = hd.addComponent(Sprite);
        s.sizeMode = Sprite.SizeMode.CUSTOM;
        s.spriteFrame = f;
    });
    shrink(mkLabel(bar, 'Name', input.studentName, 20, hex(SKIN.ink), avX + 42, barRowNameY, barW - 100, true), barW - 100);
    const mentorSum = input.split.mentors.reduce((a, m) => a + m.amount, 0);
    // 沒有增量就不寫「+0」：失敗寫沒練成，已達上限只寫能力名（整句用帶參數的鍵，不做字串相加）
    const headTextOf = (): string => gain > 0
        ? (mentorSum > 0
            ? input.tr('ui.academy.mobile.lesson.gainMentor', '{0} +{1}  (+{2})', input.title, gain, mentorSum)
            : input.tr('ui.academy.mobile.lesson.gain', '{0} +{1}', input.title, gain))
        : input.failed ? input.tr('ui.academy.mobile.lesson.statFailed', '{0}  {1}', input.title, failedTextOf()) : input.title;
    disc(bar, 'StatDisc', 16, -barW / 2 + 32, barRowStatY, statHex);
    icon(bar, statKey, 20, -barW / 2 + 32, barRowStatY, SKIN.white, 0.13);
    flatIcon(bar, 34, -barW / 2 + 32, barRowStatY);
    const statLabel = mkLabel(bar, 'Stat', '', 24, hex(SKIN.ink), -barW / 2 + 56, barRowStatY, barW - 72, true);
    shrink(statLabel, barW - 72);
    const trackW = barW - 32;
    fillRect(bar, 'Track', trackW, 16, 0, barRowTrackY, hex(SKIN.track), false, 8);
    const fill = fillRect(bar, 'Fill', trackW, 16, -trackW / 2, barRowTrackY, hex(statHex), true, 8);
    const capOf = Math.max(1, input.cap, input.after, input.before);
    const valueLabel = mkLabel(bar, 'Value', String(input.before), 22, hex(statHex), -barW / 2 + 16, barRowFootY, 200, true);
    let shownValue = NaN;
    const fillTo = (v: number): void => {
        fill.setScale(Math.max(0.001, Math.min(1, v / capOf)), 1, 1);
        const r = Math.round(v);
        if (r !== shownValue) {
            shownValue = r;
            valueLabel.string = r + ' / ' + capOf;
        }
    };
    fillTo(input.before);
    const extraTextOf = (): string => input.split.mentors.filter((m) => m.amount > 0)
        .map((m) => input.tr('ui.academy.mobile.lesson.extraGain', '{0} +{1}', m.name, m.amount))
        .concat(input.extraGains.filter((e) => e.amount > 0)
            .map((e) => input.tr('ui.academy.mobile.lesson.extraGain', '{0} +{1}', e.stat.toUpperCase(), e.amount)))
        .join('   ');
    let extraLabel: Label | null = null;
    if (hasExtra) {
        // 附加增量自成一列，最多兩行；再長才縮字
        extraLabel = mkLabel(bar, 'Extra', '', FONT, hex(SKIN.dim), -barW / 2 + 16, barRowFootY - 33, barW - 32, true);
        extraLabel.enableWrapText = true;
        extraLabel.lineHeight = FONT + 4;
        extraLabel.node.getComponent(UITransform)!.setContentSize(barW - 32, (FONT + 4) * 2 + 4);
        extraLabel.overflow = Label.Overflow.SHRINK;
    }
    const barTargetX = centerX;
    // 數字飛進結算條時落在進度條上
    const barTargetY = barY + barRowTrackY * u;

    // 數字上升的天花板：課名卡下緣再往下 12 px（與課名卡同一座標系）
    const titleCeilingY = H / 2 - inset.top - (8 + TITLE_H) * u - 12 * u;
    // ── 噴出數字：「+N」在頭上冒出，再飛進結算條（加總恰等於實際增量）──
    const fitted = input.failed ? [] : fitChunksToGain(planNumberChunks(input.split), gain);
    // 同一時段、同一能力的併成一個數字（加總不變），避免多顆「+n」擠在同一處
    const chunks = mergeMomentChunks(fitted, (i) => Math.floor(lessonChunkStartMs(i, fitted.length) / LESSON_CHUNK_LIFE_MS), input.split.stat);
    const values = chunks.map((c) => c.value);
    // 飄字位置：起點在學員／陪練的頭側，先依字寬與同時段錯開排好（最大放大時也不出界、不重疊）
    const floatMargin = Math.max(inset.left, inset.right) + 12 * u;
    const floatHalfScreen = W / 2;
    const floatSize = (v: number): number => (v >= 10 ? 60 : 48);
    const floatBoxes: LessonFloatBox[] = chunks.map((c, i) => {
        const a = c.source === LESSON_BASE_SOURCE ? student : actors.find((x) => x.id === c.source) || student;
        const side = a.homeX < 0 ? 1 : -1;
        const size = floatSize(c.value);
        return {
            startMs: lessonChunkStartMs(i, chunks.length),
            x: a.homeX + side * a.h * 0.42,
            y: a.homeY + a.h * 0.7,
            halfW: lessonFloatHalfWidth(('+' + c.value).length, size, LESSON_FLOAT_PEAK * u, FLOAT_OUTLINE),
            halfH: size * 0.5 * LESSON_FLOAT_PEAK * u,
        };
    });
    const floatSpots = placeLessonFloats(floatBoxes, {
        halfScreen: floatHalfScreen, margin: floatMargin, stepX: 60 * u, stepY: 60 * LESSON_FLOAT_PEAK * u, overlapMs: LESSON_CHUNK_RISE_MS,
    });
    const chunkViews: ChunkView[] = chunks.map((c, i) => {
        // 飄字：能力色大字＋白描邊（底層第二圈再鋪一圈白邊）
        const size = floatSize(c.value);
        const text = '+' + c.value;
        const halo = mkLabel(root, 'NumHalo' + i, text, size, hex(SKIN.white), 0, 0, 240);
        const haloOut = halo.node.addComponent(LabelOutline);
        haloOut.color = hex(SKIN.white);
        haloOut.width = 8;
        const haloOp = halo.node.addComponent(UIOpacity);
        haloOp.opacity = 0;
        halo.node.active = false;
        const l = mkLabel(root, 'Num' + i, text, size, hex(statHex), 0, 0, 240);
        const lOut = l.node.addComponent(LabelOutline);
        lOut.color = hex(SKIN.white);
        lOut.width = 4;
        const op = l.node.addComponent(UIOpacity);
        op.opacity = 0;
        l.node.active = false;
        const spot = floatSpots[i];
        return { node: l.node, op, halo: halo.node, haloOp, label: l, source: c.source, value: c.value, fromX: spot.x, fromY: spot.y, text, size };
    });

    // ── 按鈕：左下加速、右下跳過（避開安全區）；亮面膠囊鈕 ──
    const makeBtn = (name: string, text: string, x: number, paint: typeof BUTTON.white, onTap: () => void): Label => {
        const n = panel(root, name, BTN_W, BTN_H, { ...paint, radius: PILL }, false, x, btnY);
        n.setScale(u, u, 1);
        paintRound(n.getComponent(Graphics)!, 0, BTN_H / 2 - 13, BTN_W - 44, 14, flat(SKIN.gloss));
        const l = mkLabel(n, 'Text', text, 24, hex(paint.text), 0, 0, BTN_W - 16);
        shrink(l, BTN_W - 16);
        n.on(Node.EventType.TOUCH_END, (e?: { propagationStopped?: boolean; stopPropagation?: () => void }) => { e?.stopPropagation?.(); if (alive) onTap(); });
        return l;
    };
    const speedText = (): string => input.tr('ui.academy.mobile.lesson.speedNow', '{0} ×{1}', input.tr('ui.academy.mobile.speed', '加速'), clock.speed);
    const speedLabel = makeBtn('SpeedBtn', '', -W / 2 + inset.left + (12 + BTN_W / 2) * u, BUTTON.white, () => {
        clock.setSpeed(clock.speed === 1 ? 2 : 1);
        speedLabel.string = speedText();
    });
    const skipLabel = makeBtn('SkipBtn', '', W / 2 - inset.right - (12 + BTN_W / 2) * u, BUTTON.green, () => { clock.skip(); finish(); });
    // 演完停在結算條時，點一下畫面就結束
    root.on(Node.EventType.TOUCH_END, () => { if (alive && reached) finish(); });

    // ── 文字重套：開場時套一次；之後語系切換（演出仍開著）就當場重套，只改字串、不重建節點 ──
    let offLocale: (() => void) | null = null;
    function relabel(): void {
        if (!alive) return;
        failLabel.string = failedTextOf();
        burstLabel.string = input.tr('ui.academy.mobile.burst', '蓄勢爆發');
        statLabel.string = headTextOf();
        if (extraLabel) extraLabel.string = extraTextOf();
        if (moodLabel) moodLabel.string = moodTextOf();
        layoutBubbles();
        speedLabel.string = speedText();
        skipLabel.string = input.tr('ui.academy.mobile.skip', '跳過');
    }
    relabel();
    try { offLocale = services().i18n.onLocaleChanged(() => relabel()); } catch { offLocale = null; }

    // ── 每幀更新：只改屬性（位置、縮放、角度、透明度），不建節點 ──
    const setOp = (o: UIOpacity | null, v: number): void => { if (o) o.opacity = Math.max(0, Math.min(255, Math.round(v))); };
    let lastArrived = 0;
    let rollAt = -1e9;
    function render(): void {
        const ms = clock.sceneMs;
        const ph = lessonPhaseAt(ms, hasBurst);
        if (ph.burstT >= 0) {
            flash.active = true;
            const a = Math.max(0, Math.min(255, Math.round(Math.sin(ph.burstT * Math.PI) * 45)));
            if (a !== flashAlpha) paintFlash(a);
            setOp(burstOp, Math.sin(ph.burstT * Math.PI) * 255);
        } else {
            flash.active = false;
            if (flashAlpha !== 0) paintFlash(0);
            setOp(burstOp, ph.phase === 'enter' ? (1 - ph.t) * 255 : 0);
        }
        for (let idx = 0; idx < actors.length; idx++) {
            const a = actors[idx];
            const rig = rigs[idx];
            // 陪練圖晚到才啟用：道具跟著出現
            rig.root.active = a.root.active;
            // 進場不淡入、不從場外滑入：第一格人物就在位置上（不會空場地）
            setOp(a.op, 255);
            const side = a.homeX < 0 ? 1 : -1;
            const pz = rig.pose(ms);
            const dx = side * pz.dx * a.h;
            const dy = pz.dy * a.h;
            let rot = -side * pz.lean;
            if (ph.phase === 'burst' && a.burst && hasBurst) {
                setOp(a.op, 255 * (0.3 + 0.7 * ph.t));
                rot = Math.sin(ph.t * 40) * 6;
            }
            a.root.setPosition(a.homeX + dx, a.homeY + dy, 0);
            a.root.setRotationFromEuler(0, 0, rot);
            let sc = 1;
            if (ph.phase === 'burst' && a.burst && hasBurst) sc = 1 + 0.12 * Math.abs(Math.sin(ph.t * 20));
            else if (a.burst && hasBurst && ph.phase === 'enter') sc = lerp(1.12, 1, ph.t);
            a.root.setScale(sc * pz.sx, sc * pz.sy, 1);
            if (a.auraOp) {
                const on = hasBurst && (ph.phase === 'burst' || (ph.phase === 'enter' && ph.t < 0.6));
                setOp(a.auraOp, on ? (ph.phase === 'burst' ? ph.t : 1 - ph.t / 0.6) * 255 : 0);
                if (a.aura) a.aura.setRotationFromEuler(0, 0, ms * 0.12);
            }
            setOp(a.starOp, pz.star * 255);
            const ss = 0.6 + 0.6 * pz.star;
            a.star.setScale(ss, ss, 1);
        }
        const parts = lessonParticlesAt(ms, heads, sky);
        const arcA = lessonRainbowAlpha(ms, burstActors.length);
        if (parts.length > 0 || arcA > 0 || fxDirty) {
            // 完全沒有粒子時只清一次，之後不再重畫
            fxDirty = parts.length > 0 || arcA > 0;
            drawLessonParticles(fx, parts, { x: 0, y: arcY, r: arcR, alpha: arcA });
        }
        for (let i = 0; i < chunkViews.length; i++) {
            const c = chunkViews[i];
            const st = lessonChunkAt(ms, i, chunkViews.length);
            if (st.phase === 'wait' || st.phase === 'gone') { c.node.active = false; c.halo.active = false; continue; }
            c.node.active = true;
            c.halo.active = true;
            if (st.phase === 'rise') {
                const e = easeOut(st.t);
                // 上升不得碰到標題條：到標題下緣前淡出消失
                const rawY = c.fromY + 70 * e;
                // 出現時彈一下（前 25%）
                const pop = st.t < 0.25 ? Math.sin((st.t / 0.25) * Math.PI) * 0.25 : 0;
                const s = 0.6 + 0.5 * e + pop;
                const alpha = 255 * Math.max(0, Math.min(1, (titleCeilingY - rawY) / (40 * u)));
                // 依此刻的字寬夾進畫面（含彈跳放大）
                const cx = clampFloatX(c.fromX, lessonFloatHalfWidth(c.text.length, c.size, s * u, FLOAT_OUTLINE), floatHalfScreen, floatMargin);
                for (const n of [c.halo, c.node]) { n.setPosition(cx, Math.min(rawY, titleCeilingY), 0); n.setScale(s * u, s * u, 1); }
                setOp(c.op, alpha);
                setOp(c.haloOp, alpha);
            } else {
                const e = st.t * st.t;
                const s = lerp(1.1, 0.5, e);
                const px = clampFloatX(lerp(c.fromX, barTargetX, e), lessonFloatHalfWidth(c.text.length, c.size, s * u, FLOAT_OUTLINE), floatHalfScreen, floatMargin);
                const py = lerp(Math.min(c.fromY + 70, titleCeilingY), barTargetY, e);
                for (const n of [c.halo, c.node]) { n.setPosition(px, py, 0); n.setScale(s * u, s * u, 1); }
                setOp(c.op, 255 * (1 - e * 0.6));
                setOp(c.haloOp, 255 * (1 - e * 0.6));
            }
        }
        // 失手字樣跟著失手瞬間出現
        if (input.failed) setOp(failOp, (ms - LESSON_BOTCH_MS) * 1.2);
        const showBar = ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done';
        setOp(barOp, showBar ? (ph.phase === 'act' ? 255 * Math.min(1, ph.t * 8) : 255) : 0);
        setOp(moodOp, showBar && ph.phase !== 'act' ? 255 : 0);
        // 心情表情在結算時換成訓練後的；蓄勢爆發字牌退場前泡泡先不出現
        setOp(bubblesOp, ms >= (hasBurst ? LESSON_ENTER_END_MS : 0) ? 255 : 0);
        const after = ph.phase === 'settle' || ph.phase === 'done';
        setOp(faceBeforeOp, after ? 0 : 255);
        setOp(faceAfterOp, after ? 255 : 0);
        const arrived = input.failed ? 0 : lessonArrivedSum(ms, values);
        let v: number;
        if (input.failed) v = input.after;
        else if (ph.phase === 'settle' || ph.phase === 'done') v = lerp(input.before + arrived, input.after, ph.phase === 'done' ? 1 : easeOut(ph.t));
        else v = input.before + arrived;
        fillTo(Math.min(v, Math.max(input.after, input.before)));
        // 數字滾動時數值放大一下，滾完回原大小
        if (arrived !== lastArrived) { lastArrived = arrived; rollAt = ms; }
        const pop = ms - rollAt < ROLL_POP_MS ? 1 - (ms - rollAt) / ROLL_POP_MS : 0;
        valueLabel.node.setScale(1 + 0.25 * pop, 1 + 0.25 * pop, 1);
    }

    // ── 單一 tween 推進（牆鐘 dt；倍速由時鐘處理；演完後以真實時間計停留）──
    const driver = { k: 0 };
    let lastAt = 0;
    let started = false;
    function startShow(): void {
        if (started || !alive) return;
        started = true;
        lastAt = Date.now();
        tween(rootOp).to(0.25, { opacity: 255 }).start();
        tween(driver)
            .to(60, { k: 1 }, {
                onUpdate: () => {
                    if (!alive) return;
                    const now = Date.now();
                    const dt = now - lastAt;
                    lastAt = now;
                    if (!reached) {
                        clock.advance(dt);
                        render();
                    } else {
                        holdMs += dt;
                        if (holdMs >= LESSON_HOLD_MS) finish();
                    }
                },
            })
            .start();
    }
    const lateStart = setTimeout(startShow, LOAD_WAIT_MS);

    function cleanup(): void {
        if (!alive) return;
        alive = false;
        clock.dispose();
        clearTimeout(lateStart);
        Tween.stopAllByTarget(driver);
        Tween.stopAllByTarget(rootOp);
        if (offLocale) { try { offLocale(); } catch { /* 服務已拆除 */ } offLocale = null; }
        if (fx.isValid) fx.clear();
        if (root.isValid) root.destroy();
        try { services().resource.releaseByTag(tag); } catch { /* 服務已拆除 */ }
    }
    /** 結束：停止推進，淡出 0.2 秒後自己銷毀（不再擋點擊），再呼叫 onDone；只會發生一次 */
    function finish(): void {
        if (!alive || finished) return;
        finished = true;
        clock.dispose();
        clearTimeout(lateStart);
        Tween.stopAllByTarget(driver);
        if (!root.isValid) { cleanup(); onDone(); return; }
        tween(rootOp).to(0.2, { opacity: 0 }).call(() => { cleanup(); onDone(); }).start();
    }
    render();

    return {
        skip(): void {
            if (!alive) return;
            clock.skip();
            finish();
        },
        dispose(): void {
            cleanup();
        },
    };
}
