// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileLessonScene — 學府手機版「上課演出」（全螢幕蓋層，引擎結算後才建立，不影響結果）。
 * 時間軸與分配在 AcademyLessonTimeline／AcademyLessonSplit（純函式）；這裡只負責畫面。
 * 單一 tween 推進時間，每幀只改節點的位置／縮放／角度／透明度，不重建節點、不換圖。
 *
 * 生命週期：演完停在結算條 LESSON_HOLD_MS 毫秒（或玩家點一下／按跳過）後淡出 0.2 秒，本場景「自己銷毀」再呼叫 onDone；
 * 所以 onDone 被呼叫時全螢幕擋點擊的節點已經不在。呼叫端之後再呼叫 handle.dispose() 無作用，也安全。
 * 圖以專屬標籤向 ResourceManager 借用，離開時只還自己借的（不動別人共用的頭像）。
 */
import {
    BlockInputEvents, Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, sys,
    tween, Tween, UIOpacity, UITransform,
} from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadFirstAvailableArtCandidate } from '../../core/systems/GeneralArtPaths';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import type { AcademyStatKey, LessonSceneInput, LessonSceneHandle } from './AcademyMobileTypes';
import { chibiOf, courseIconOf, headOf, sceneOf, studentChibiOf, studentGenderOf, studentStageOf } from './AcademyMobileArt';
import { LESSON_BASE_SOURCE, fitChunksToGain, planNumberChunks } from './AcademyLessonSplit';
import { LessonClock, lessonArrivedSum, lessonChunkAt, lessonParticlesAt, lessonPhaseAt, lessonRainbowAlpha } from './AcademyLessonTimeline';
import type { LessonParticle, LessonPoint } from './AcademyLessonTimeline';

/** 候選載圖等多久（毫秒）還沒好就先用替代畫面開演 */
const LOAD_WAIT_MS = 600;
/** 演完停在結算條多久（毫秒，真實時間） */
export const LESSON_HOLD_MS = 600;
const DEFAULT_W = 720;
const DEFAULT_H = 1280;
/** 左下加速、右下跳過的高度（至少 60） */
const BTN_H = 64;
/** 數字滾動時數值放大的持續時間（毫秒） */
const ROLL_POP_MS = 260;

type ActStyle = 'jump' | 'thrust' | 'sway';
const ACT_STYLE: Record<AcademyStatKey, ActStyle> = { str: 'thrust', int: 'sway', lea: 'sway', pol: 'sway', cha: 'jump' };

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

interface ChunkView { node: Node; op: UIOpacity; label: Label; source: string; value: number; fromX: number; fromY: number }

let sceneSeq = 0;

function mk(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    if (w > 0 || h > 0) n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    return n;
}

function fillRect(parent: Node, name: string, w: number, h: number, x: number, y: number, color: Color, anchorLeft = false): Node {
    const n = mk(parent, name, w, h, x, y);
    const ui = n.getComponent(UITransform);
    if (ui && anchorLeft) ui.setAnchorPoint(0, 0.5);
    const g = n.addComponent(Graphics);
    g.fillColor = color;
    g.rect(anchorLeft ? 0 : -w / 2, -h / 2, w, h);
    g.fill();
    return n;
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

/** 學員剪影：柔和漸層（疊多層半透明）、髮型依性別區分、淡金邊；不是純黑色塊。 */
function drawStudentSilhouette(parent: Node, gender: 'f' | 'm', stage: 'child' | 'teen', h: number): void {
    const n = new Node('StudentSilhouette');
    n.setParent(parent);
    n.addComponent(UITransform).setContentSize(h * 0.7, h);
    n.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
    const g = n.addComponent(Graphics);
    const headR = h * (stage === 'child' ? 0.13 : 0.12);
    const headY = h * (stage === 'child' ? 0.78 : 0.82);
    const bodyW = h * (stage === 'child' ? 0.34 : 0.4);
    const bodyH = h * 0.5;
    // 身體：由深到淺疊三層，做出柔和漸層
    const bodyCols = [new Color(74, 70, 96, 255), new Color(96, 92, 120, 255), new Color(124, 118, 146, 255)];
    bodyCols.forEach((c, i) => {
        const k = 1 - i * 0.14;
        g.fillColor = c;
        g.roundRect(-bodyW * k / 2, 0, bodyW * k, bodyH * (1 - i * 0.1), bodyW * 0.3);
        g.fill();
    });
    // 頭：膚色漸層兩層
    g.fillColor = new Color(214, 186, 160, 255);
    g.circle(0, headY, headR);
    g.fill();
    g.fillColor = new Color(236, 212, 188, 255);
    g.circle(-headR * 0.15, headY + headR * 0.15, headR * 0.7);
    g.fill();
    // 髮型：女生長髮（頭後大片），男生短髮（頭頂一片）
    g.fillColor = new Color(60, 46, 58, 255);
    if (gender === 'f') {
        g.circle(0, headY + headR * 0.1, headR * 1.12);
        g.fill();
        g.roundRect(-headR * 1.1, headY - headR * 1.4, headR * 2.2, headR * 1.6, headR * 0.6);
        g.fill();
    } else {
        g.circle(0, headY + headR * 0.45, headR * 0.98);
        g.fill();
    }
    // 淡金邊
    g.strokeColor = new Color(230, 200, 120, 200);
    g.lineWidth = Math.max(1, h * 0.012);
    g.roundRect(-bodyW / 2, 0, bodyW, bodyH, bodyW * 0.3);
    g.stroke();
    g.circle(0, headY, headR);
    g.stroke();
}

function colorOfId(id: string): Color {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    const hue = h % 360;
    const c = ((hue / 60) % 6);
    const x = 1 - Math.abs((c % 2) - 1);
    const [r, g, b] = c < 1 ? [1, x, 0] : c < 2 ? [x, 1, 0] : c < 3 ? [0, 1, x] : c < 4 ? [0, x, 1] : c < 5 ? [x, 0, 1] : [1, 0, x];
    return new Color(Math.round(90 + r * 110), Math.round(90 + g * 110), Math.round(90 + b * 110), 255);
}

const SPARK_COLORS = [[255, 220, 90], [255, 150, 50]];
const PAPER_COLORS = [[215, 40, 35], [235, 70, 50], [180, 25, 30], [240, 190, 70]];
const FIREWORK_COLORS = [[255, 205, 90], [255, 110, 120]];
const RAINBOW_COLORS = [[240, 90, 90], [245, 165, 70], [245, 220, 90], [110, 205, 130], [100, 165, 240], [165, 125, 230]];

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

interface ActPose { dx: number; dy: number; sx: number; sy: number; rot: number; star: number }

/**
 * 單次動作的姿態（t 為該次內、已扣掉錯開延遲的進度 0～1）：
 * 0～0.3 準備（下蹲蓄力）→ 0.3～0.7 動作（跳，或揮、前後移動）→ 0.7～1 成果（彈起＋星光）。
 * side：學員在左為 1、陪練在右為 -1（前進方向朝中間）。
 */
function actPose(style: ActStyle, t: number, side: number): ActPose {
    if (t < 0.3) {
        const k = t / 0.3;
        return { dx: 0, dy: 0, sx: lerp(1, 1.08, k), sy: lerp(1, 0.84, k), rot: 0, star: 0 };
    }
    if (t < 0.7) {
        const s = Math.sin(((t - 0.3) / 0.4) * Math.PI);
        if (style === 'jump') return { dx: 0, dy: 80 * s, sx: 1 - 0.04 * s, sy: 1 + 0.06 * s, rot: 0, star: 0 };
        if (style === 'thrust') return { dx: side * 64 * s, dy: 0, sx: 1, sy: 1, rot: -side * 6 * s, star: 0 };
        return { dx: side * 18 * s, dy: -6 * s, sx: 1, sy: 1, rot: -side * 12 * s, star: 0 };
    }
    const b = Math.sin(((t - 0.7) / 0.3) * Math.PI);
    return { dx: 0, dy: 24 * b, sx: 1 + 0.06 * b, sy: 1 - 0.04 * b, rot: 0, star: b };
}

export function openAcademyLessonScene(parent: Node, input: LessonSceneInput, onDone: () => void): LessonSceneHandle {
    const parentUi = parent.getComponent(UITransform);
    const W = parentUi && parentUi.width > 0 ? parentUi.width : DEFAULT_W;
    const H = parentUi && parentUi.height > 0 ? parentUi.height : DEFAULT_H;
    const inset = computeSafeInsets({ width: W, height: H }, (sys.getSafeAreaRect?.() ?? null));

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
    fillRect(bg, 'BgColor', W, H, 0, 0, new Color(60, 48, 40, 255));
    const bgSprite = mk(bg, 'BgSprite', W, H);
    bgSprite.active = false;

    // ── 角色（腳底錨點，同一地面線；學員在左稍後、陪練在右前）──
    const stage = mk(root, 'Stage', W, H);
    const actors: Actor[] = [];
    const groundY = -H * 0.25;
    const mentors = input.split.mentors.filter((m) => m.amount > 0 || m.burst).slice(0, 3);

    const makeActor = (id: string, name: string, burst: boolean, x: number, h: number, student?: { gender?: string | null; age?: number | null }): Actor => {
        const node = mk(stage, 'Actor_' + id, h * 0.7, h, x, groundY);
        node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
        const op = node.addComponent(UIOpacity);
        op.opacity = 0;
        // 替代畫面：色塊加名字首字；只有圖都載不到才顯示（先不畫，免得先出色塊再換圖）
        const fb = mk(node, 'Fallback', h * 0.5, h * 0.8, 0, 0);
        fb.active = false;
        fb.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
        const g = fb.addComponent(Graphics);
        g.fillColor = colorOfId(id);
        g.roundRect(-h * 0.25, 0, h * 0.5, h * 0.8, h * 0.1);
        g.fill();
        mkLabel(fb, 'Initial', (name || id).charAt(0), Math.round(h * 0.28), new Color(255, 255, 255, 255), 0, h * 0.4, h);
        let aura: Node | null = null;
        let auraOp: UIOpacity | null = null;
        if (burst) {
            aura = mk(node, 'Aura', h, h, 0, h * 0.5);
            const ag = aura.addComponent(Graphics);
            const cols = [new Color(255, 120, 150, 70), new Color(255, 220, 90, 60), new Color(110, 230, 150, 60), new Color(110, 180, 255, 60), new Color(190, 130, 255, 60)];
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
        sg.fillColor = new Color(255, 225, 110, 255);
        for (let k = 0; k < 10; k++) {
            const r = k % 2 === 0 ? h * 0.1 : h * 0.04;
            const a = Math.PI / 2 + (k * Math.PI) / 5;
            if (k === 0) sg.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sg.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        sg.close();
        sg.fill();
        const actor: Actor = { root: node, id, burst, homeX: x, homeY: groundY, h, aura, auraOp, op, star, starOp };
        const addSprite = (frame: SpriteFrame, w: number, ht: number, y: number): void => {
            const sp = mk(node, 'Art', w, ht, 0, y);
            sp.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
            const s = sp.addComponent(Sprite);
            s.sizeMode = Sprite.SizeMode.CUSTOM;
            s.spriteFrame = frame;
            fb.active = false;
            sp.setSiblingIndex(1);
        };
        // 載圖順序：Q 版全身 → Q 頭加身體底座 → 大立繪縮小（最後備援）→ 色塊
        if (student) {
            // 學員：只用學員自己的 Q 版圖；沒有就畫剪影（依性別、年紀段），絕不落到武將圖
            void loadFrame(studentChibiOf(id, student)).then((f) => {
                if (f) { addSprite(f, h * Math.min(1.2, ratioOf(f, 0.8)), h, 0); return null; }
                if (alive && fb.isValid) fb.active = false;
                drawStudentSilhouette(node, studentGenderOf(student.gender), studentStageOf(student.age), h);
                return null;
            });
        } else {
        // 載圖順序：Q 版全身 → Q 頭加身體底座 → 大立繪縮小（最後備援）→ 色塊
        void loadFrame(chibiOf(id)).then((f) => {
            if (f) { addSprite(f, h * Math.min(1.2, ratioOf(f, 0.8)), h, 0); return null; }
            return loadFrame(headOf(id)).then((hf) => {
                if (hf) {
                    const body = mk(node, 'Body', h * 0.4, h * 0.5, 0, 0);
                    const bgph = body.addComponent(Graphics);
                    bgph.fillColor = colorOfId(id);
                    bgph.roundRect(-h * 0.2, 0, h * 0.4, h * 0.5, h * 0.08);
                    bgph.fill();
                    addSprite(hf, h * 0.55, h * 0.55, h * 0.4);
                    return null;
                }
                if (alive && fb.isValid) fb.active = true;
                return null;
            });
        });
        }
        actors.push(actor);
        return actor;
    };

    const studentH = H * 0.31;
    const mentorH = H * 0.27;
    const student = makeActor(input.studentId, input.studentName, false, (mentors.length > 0 ? 0.36 : 0.5) * W - W / 2, studentH, { gender: input.studentGender, age: input.studentAge });
    const fracs = mentors.length === 1 ? [0.64] : mentors.length === 2 ? [0.58, 0.76] : [0.54, 0.68, 0.82];
    mentors.forEach((m, i) => { makeActor(m.id, m.name, m.burst, fracs[i] * W - W / 2, mentorH); });

    // 背景圖：橫圖置中裁切滿版；載到才換上，等太久先開演
    void loadFrame(sceneOf(input.stat)).then((f) => {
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
        startShow();
    });

    // ── 閃光（蓄勢爆發：暖金色、低透明度，不做白閃）──
    const flash = fillRect(root, 'Flash', W, H, 0, 0, new Color(255, 200, 120, 255));
    const flashOp = flash.addComponent(UIOpacity);
    flashOp.opacity = 0;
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

    // ── 左上課程標題條（紅底斜角、含課程圖示）──
    const titleW = Math.min(W * 0.62, 460);
    const titleH = 64;
    const titleNode = mk(root, 'Title', titleW, titleH, -W / 2 + inset.left + 12, H / 2 - inset.top - 16 - titleH / 2);
    titleNode.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    const tg = titleNode.addComponent(Graphics);
    tg.fillColor = new Color(190, 55, 40, 245);
    tg.strokeColor = new Color(255, 245, 225, 255);
    tg.lineWidth = 3;
    tg.moveTo(0, -titleH / 2);
    tg.lineTo(0, titleH / 2);
    tg.lineTo(titleW, titleH / 2);
    tg.lineTo(titleW - 24, -titleH / 2);
    tg.close();
    tg.fill();
    tg.stroke();
    mkLabel(titleNode, 'Text', input.title, 28, new Color(255, 245, 225, 255), 62, 0, titleW - 90, true);
    void loadFrame(courseIconOf(input.stat)).then((f) => {
        if (!f || !alive) return;
        const ic = mk(titleNode, 'Icon', 44, 44, 34, 0);
        const s = ic.addComponent(Sprite);
        s.sizeMode = Sprite.SizeMode.CUSTOM;
        s.spriteFrame = f;
    });

    // ── 失敗與蓄勢字樣 ──
    const failLabel = mkLabel(root, 'Failed', input.texts.failed, 64, new Color(120, 150, 230, 255), 0, groundY + studentH + 60, W);
    const failOp = failLabel.node.addComponent(UIOpacity);
    failOp.opacity = 0;
    failLabel.node.active = input.failed;
    const burstLabel = mkLabel(root, 'BurstText', input.texts.burst, 44, new Color(255, 230, 120, 255), 0, H * 0.3, W);
    const burstOp = burstLabel.node.addComponent(UIOpacity);
    burstOp.opacity = 0;
    burstLabel.node.active = hasBurst;

    // ── 結算條（約 80% 高處）──
    // 實際增量 = 訓練後 − 訓練前（上限截掉時會小於引擎 total）；數字加總一定等於它
    const gain = input.failed ? 0 : Math.max(0, input.after - input.before);
    const barW = Math.min(W * 0.9, 620);
    const barY = H / 2 - H * 0.8;
    const bar = mk(root, 'Settle', barW, 130, 0, barY);
    const barOp = bar.addComponent(UIOpacity);
    barOp.opacity = 0;
    // 心情變化（選填）：結算條下方一行，與結算條同時淡入；沒有心情資料就不畫
    let moodOp: UIOpacity | null = null;
    if (input.mood) {
        const m = input.mood;
        const moodText = m.before.id === m.after.id ? m.after.label : `${m.before.label} → ${m.after.label}`;
        const moodLabel = mkLabel(root, 'MoodText', moodText, 36, new Color(255, 245, 220, 255), 0, barY - 96, barW);
        moodOp = moodLabel.node.addComponent(UIOpacity);
        moodOp.opacity = 0;
    }
    fillRect(bar, 'Plate', barW, 124, 0, 0, new Color(250, 240, 215, 240));
    const mentorSum = input.split.mentors.reduce((a, m) => a + m.amount, 0);
    const headText = input.texts.statName + ' +' + gain + (mentorSum > 0 ? '  (+' + mentorSum + ')' : '');
    mkLabel(bar, 'Stat', headText, 30, new Color(90, 50, 30, 255), -barW / 2 + 22, 36, barW - 44, true);
    const trackW = barW - 44;
    fillRect(bar, 'Track', trackW, 22, 0, 2, new Color(80, 62, 48, 255));
    const fill = fillRect(bar, 'Fill', trackW, 22, -trackW / 2, 2, new Color(240, 150, 60, 255), true);
    const valueLabel = mkLabel(bar, 'Value', String(input.before), 20, new Color(90, 50, 30, 255), 0, -26, barW);
    const capOf = Math.max(1, input.cap, input.after, input.before);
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
    const extraParts = input.split.mentors.filter((m) => m.amount > 0).map((m) => m.name + ' +' + m.amount)
        .concat(input.extraGains.filter((e) => e.amount > 0).map((e) => e.stat.toUpperCase() + ' +' + e.amount));
    if (extraParts.length > 0) mkLabel(bar, 'Extra', extraParts.join('   '), 20, new Color(120, 80, 50, 255), 0, -50, barW - 30);
    const barTargetX = 0;
    const barTargetY = barY + 30;

    // ── 噴出數字：「+N」在頭上冒出，再飛進結算條（加總恰等於實際增量）──
    const chunks = input.failed ? [] : fitChunksToGain(planNumberChunks(input.split), gain);
    const values = chunks.map((c) => c.value);
    const chunkViews: ChunkView[] = chunks.map((c, i) => {
        const a = c.source === LESSON_BASE_SOURCE ? student : actors.find((x) => x.id === c.source) || student;
        const big = c.value >= 10;
        const l = mkLabel(root, 'Num' + i, '+' + c.value, big ? 66 : 48, new Color(255, 150, 30, 255), 0, 0, 220);
        const op = l.node.addComponent(UIOpacity);
        op.opacity = 0;
        l.node.active = false;
        const jx = ((i * 37) % 7 - 3) * 14;
        return { node: l.node, op, label: l, source: c.source, value: c.value, fromX: a.homeX + jx, fromY: a.homeY + a.h + 30 };
    });

    // ── 按鈕：左下加速、右下跳過（避開安全區）──
    const btnW = Math.max(150, Math.min(220, W * 0.22));
    const btnY = -H / 2 + inset.bottom + 20 + BTN_H / 2;
    const makeBtn = (name: string, text: string, x: number, onTap: () => void): Label => {
        const n = mk(root, name, btnW, BTN_H, x, btnY);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color(250, 240, 215, 255);
        g.strokeColor = new Color(80, 55, 35, 255);
        g.lineWidth = 4;
        g.roundRect(-btnW / 2, -BTN_H / 2, btnW, BTN_H, 14);
        g.fill();
        g.stroke();
        const l = mkLabel(n, 'Text', text, 26, new Color(70, 45, 25, 255), 0, 0, btnW);
        n.on(Node.EventType.TOUCH_END, (e?: { propagationStopped?: boolean; stopPropagation?: () => void }) => { e?.stopPropagation?.(); if (alive) onTap(); });
        return l;
    };
    const speedText = (): string => input.texts.speed.replace(/\s*[×x]\s*\d+\s*$/, '').trim() + ' ×' + clock.speed;
    const speedLabel = makeBtn('SpeedBtn', speedText(), -W / 2 + inset.left + 16 + btnW / 2, () => {
        clock.setSpeed(clock.speed === 1 ? 2 : 1);
        speedLabel.string = speedText();
    });
    makeBtn('SkipBtn', input.texts.skip, W / 2 - inset.right - 16 - btnW / 2, () => { clock.skip(); finish(); });
    // 演完停在結算條時，點一下畫面就結束
    root.on(Node.EventType.TOUCH_END, () => { if (alive && reached) finish(); });

    // ── 每幀更新：只改屬性（位置、縮放、角度、透明度），不建節點 ──
    const setOp = (o: UIOpacity | null, v: number): void => { if (o) o.opacity = Math.max(0, Math.min(255, Math.round(v))); };
    let lastArrived = 0;
    let rollAt = -1e9;
    function render(): void {
        const ms = clock.sceneMs;
        const ph = lessonPhaseAt(ms, hasBurst);
        if (ph.burstT >= 0) {
            flash.active = true;
            setOp(flashOp, Math.sin(ph.burstT * Math.PI) * 45);
            setOp(burstOp, Math.sin(ph.burstT * Math.PI) * 255);
        } else {
            flash.active = false;
            setOp(burstOp, ph.phase === 'enter' ? (1 - ph.t) * 255 : 0);
        }
        const style = ACT_STYLE[input.stat] || 'sway';
        actors.forEach((a, idx) => {
            const enterT = ph.phase === 'burst' ? 0 : ph.phase === 'enter' ? easeOut(ph.t) : 1;
            setOp(a.op, enterT * 255);
            // 蓄勢爆發的陪練原地點引信，不再從場外滑入
            const inPlace = a !== student && a.burst && hasBurst;
            if (inPlace && ph.phase !== 'burst') setOp(a.op, 255);
            let dx = inPlace ? 0 : (1 - enterT) * (a.homeX < 0 ? -W * 0.3 : W * 0.3);
            let dy = 0;
            let rot = 0;
            let sx = 1;
            let sy = 1;
            let starA = 0;
            if (ph.phase === 'burst' && a.burst && hasBurst) {
                setOp(a.op, 255 * (0.3 + 0.7 * ph.t));
                dx = 0;
                rot = Math.sin(ph.t * 40) * 6;
            }
            if (ph.phase === 'act' && !input.failed) {
                // 三段一次：準備（下蹲）→ 動作（跳／揮）→ 成果（彈起＋星光）；學員與陪練依序錯開
                const delay = 0.12 * idx;
                const lt = Math.max(0, Math.min(1, (ph.actT - delay) / (1 - delay)));
                const pz = actPose(style, lt, a.homeX < 0 ? 1 : -1);
                dx += pz.dx;
                dy += pz.dy;
                rot += pz.rot;
                sx = pz.sx;
                sy = pz.sy;
                starA = pz.star;
            }
            if (input.failed && (ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done')) {
                dy = -6;
                rot = idx === 0 ? -8 : -4;
                dx = idx === 0 ? Math.sin(ms / 60) * 3 : 0;
            }
            a.root.setPosition(a.homeX + dx, a.homeY + dy, 0);
            a.root.setRotationFromEuler(0, 0, rot);
            let sc = 1;
            if (ph.phase === 'burst' && a.burst && hasBurst) sc = 1 + 0.12 * Math.abs(Math.sin(ph.t * 20));
            else if (a.burst && hasBurst && ph.phase === 'enter') sc = lerp(1.12, 1, ph.t);
            a.root.setScale(sc * sx, sc * sy, 1);
            if (a.auraOp) {
                const on = hasBurst && (ph.phase === 'burst' || (ph.phase === 'enter' && ph.t < 0.6));
                setOp(a.auraOp, on ? (ph.phase === 'burst' ? ph.t : 1 - ph.t / 0.6) * 255 : 0);
                if (a.aura) a.aura.setRotationFromEuler(0, 0, ms * 0.12);
            }
            setOp(a.starOp, starA * 255);
            const ss = 0.6 + 0.6 * starA;
            a.star.setScale(ss, ss, 1);
        });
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
            if (st.phase === 'wait' || st.phase === 'gone') { c.node.active = false; continue; }
            c.node.active = true;
            if (st.phase === 'rise') {
                const e = easeOut(st.t);
                c.node.setPosition(c.fromX, c.fromY + 70 * e, 0);
                const s = 0.6 + 0.5 * e;
                c.node.setScale(s, s, 1);
                setOp(c.op, 255);
            } else {
                const e = st.t * st.t;
                c.node.setPosition(lerp(c.fromX, barTargetX, e), lerp(c.fromY + 70, barTargetY, e), 0);
                const s = lerp(1.1, 0.5, e);
                c.node.setScale(s, s, 1);
                setOp(c.op, 255 * (1 - e * 0.6));
            }
        }
        if (input.failed) setOp(failOp, ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done' ? 255 * (ph.phase === 'act' ? ph.t : 1) : 0);
        const showBar = ph.phase === 'act' || ph.phase === 'settle' || ph.phase === 'done';
        setOp(barOp, showBar ? (ph.phase === 'act' ? 255 * Math.min(1, ph.t * 3) : 255) : 0);
        setOp(moodOp, showBar && ph.phase !== 'act' ? 255 : 0);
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
