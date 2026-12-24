/**
 * TeaMiniGameView — 茶藝打工小遊戲的畫面（mkt_teahouse 清風茶館，點茶擊拂）。
 *
 * 入口：openTeaMiniGame(host, { shopId, generalId }, onDone)（由 WorkMiniGame.ts 的 openWorkMiniGame 分流呼叫）。
 *   onDone({ grade })：畫完 3 圈（或 20 秒到）；grade 0＝搞砸、1＝普通、2＝很好。
 *   onDone(null)：中途離開，不扣次數。
 * 規則在 core/life/work/TeaMiniGameRules.ts；手感在 WorkMiniGameFeel.ts；版面在 WorkMiniGameLayout.ts；
 * 音效震動走 WorkMiniGameFx.ts 的 playWorkFxForCue（單一介面）。
 * 玩法：碗中央一圈軌道，手指沿軌道拖（觸控事件掛在軌道節點上）；離開軌道帶或放開＝暫停，不扣分。
 * 畫面全部用 Graphics 手算（沒有 save／translate／rotate／restore）；顏色取 UxStyle 色票，灰色沫用集中常數；
 * 不用橘色做進度與跳字；文字與浮字加黑色描邊。
 */
import {
    BlockInputEvents, Canvas, Color, Component, EventTouch, Graphics, Label, LabelOutline, Node, tween, UITransform,
    v3, Vec3, view, Widget, _decorator,
} from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import {
    WORK_MINI_LABEL_PAD, workMiniFontSizes, workMiniLayout, type WorkMiniLayout, type WorkMiniRect,
} from '../../../core/life/work/WorkMiniGameLayout';
import { workMiniZhTw } from '../../../core/life/work/WorkMiniGameText';
import {
    createWorkFeelState, stepWorkFeel, WORK_FEEL_COMBO_KEY, type WorkFeelCue, type WorkFeelJudge, type WorkFeelState,
} from '../../../core/life/work/WorkMiniGameFeel';
import {
    TEA_RULES, createTeaRun, releaseTea, stepTea, teaGrade, teaNear, tickTea, type TeaEvent, type TeaRun,
} from '../../../core/life/work/TeaMiniGameRules';
import type { WorkMiniGrade } from '../../../core/life/work/WorkMiniGameRules';
import { UX_BOX, UX_BUTTON, UX_TEXT } from '../../coreux/UxStyle';
import { startWorkMiniDemo, type WorkMiniDemoHandle } from './WorkMiniGameDemo';
import { playWorkFxForCue } from './WorkMiniGameFx';
import { isWorkTutorialSeen, markWorkTutorialSeen } from '../../../core/life/work/WorkMiniGameTutorial';
import { workTutorialRead, workTutorialWrite } from '../../../core/api/clientstorage/WorkTutorialStorage';

const { ccclass } = _decorator;

export interface TeaMiniGameOpts { readonly shopId: string; readonly generalId: string }
export type TeaMiniGameDone = (result: { grade: WorkMiniGrade } | null) => void;

const FALLBACK_W = 720;
const FALLBACK_H = 1280;
const RESULT_HOLD_SEC = 1.6;
const GRADE_GOLD_KEY = ['flop', 'ok', 'great'] as const;
/** 軌道半徑占玩法區短邊的比例 */
const RING_RATIO = 0.34;
/** 畫軌道的折線段數 */
const ARC_SEG = 64;

function hexColor(hex: string, alpha = 255): Color {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

const C_BG = hexColor(UX_BOX.cover.fill, 230);
const C_BOWL = hexColor(UX_BOX.bar.fill);
const C_BOWL_EDGE = hexColor(UX_BOX.bar.edge!);
const C_BAND = hexColor(UX_BOX.rowR.edge!, 110);
const C_INK = hexColor(UX_TEXT.ink);
const C_TEXT = hexColor(UX_TEXT.cream);
const C_CREAM = hexColor(UX_TEXT.cream);
const C_HI = hexColor(UX_TEXT.hi);
const C_DIM = hexColor(UX_TEXT.dim);
/** 沫散後的灰色（集中常數，不屬於色票） */
const C_FOAM_GREY = new Color(138, 138, 138, 255);
const C_POINTER_OFF = new Color(230, 230, 230, 120);

function fillArgs(s: string, args: ReadonlyArray<string>): string {
    let out = s;
    args.forEach((a, i) => { out = out.split(`{${i}}`).join(a); });
    return out;
}

/** 取文字：有譯文用譯文，沒有就用繁中保底（不露出 key） */
function txt(key: string, ...args: Array<string | number>): string {
    const zh = workMiniZhTw(key);
    const a = args.map(String);
    try {
        const i18n = services().i18n;
        return i18n ? i18n.tr(key, zh, ...a) : fillArgs(zh, a);
    } catch {
        return fillArgs(zh, a);
    }
}

@ccclass('TeaMiniGameView')
export class TeaMiniGameView extends Component {
    run: TeaRun = createTeaRun();
    feel: WorkFeelState = createWorkFeelState();
    elapsedMs = 0;
    phase: 'play' | 'result' | 'closed' = 'play';
    onDone: TeaMiniGameDone = () => {};
    private root!: Node;
    private lay!: WorkMiniLayout;
    private vw = FALLBACK_W;
    private vh = FALLBACK_H;
    private radius = 100;
    private basePos: Vec3 = new Vec3();
    private wallMs = 0;
    private shakeAmp = 0;
    private shakeLeftMs = 0;
    private shakeTotalMs = 1;
    private flashMs = 0;
    private particles: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; color: Color }> = [];
    private track: Node | null = null;
    private trackUi: UITransform | null = null;
    private sceneG: Graphics | null = null;
    private fxG: Graphics | null = null;
    private lblTop!: Label;
    private lblInfo!: Label;
    private lblResult!: Label;
    /** 指尖最後位置（弧度與是否在軌道帶內）；還沒碰過為 null */
    private pointer: { angle: number; near: boolean } | null = null;
    private resultGrade: WorkMiniGrade | null = null;
    /** 第一次玩示範（有才非 null）；示範期間不計時、不計分 */
    private demo: WorkMiniDemoHandle | null = null;
    private langOff: (() => void) | null = null;

    setup(root: Node, opts: TeaMiniGameOpts, onDone: TeaMiniGameDone): void {
        this.root = root;
        this.onDone = onDone;
        this.run = createTeaRun();
        this.fitRoot();
        this.buildLayout();
        view.on('canvas-resize', this.onCanvasResize, this);
        this.listenLocale();
        if (!isWorkTutorialSeen(workTutorialRead, 'tea')) this.showDemo(0);
    }

    /** 切語言當場重畫（relayout 會沿用示範進度）；關閉時 detach 移除 */
    private listenLocale(): void {
        try {
            this.langOff = services().i18n.onLocaleChanged(() => this.relayout());
        } catch {
            this.langOff = null;
        }
    }

    /** 開示範（第一次玩自動開，或按「?」重看）；示範期間遊戲時間不前進 */
    private showDemo(startMs: number): void {
        if (this.phase !== 'play') return;
        this.demo?.destroy();
        this.demo = startWorkMiniDemo(this.root, 'tea', this.vw, this.vh, () => {
            this.demo = null;
            markWorkTutorialSeen(workTutorialWrite, 'tea');
        }, startMs);
    }

    private onCanvasResize = (): void => {
        if (this.phase === 'closed') return;
        this.fitRoot();
        this.relayout();
    };

    private detach(): void {
        view.off('canvas-resize', this.onCanvasResize, this);
        this.langOff?.();
        this.langOff = null;
    }

    override onDestroy(): void {
        this.detach();
    }

    /** root 撐滿 Canvas（Widget 四邊 0），再以 Canvas 尺寸與中心校正；與 WorkMiniGame.fitRoot 相同做法 */
    private fitRoot(): void {
        const root = this.root;
        const w = root.getComponent(Widget) ?? root.addComponent(Widget);
        w.isAlignLeft = w.isAlignRight = w.isAlignTop = w.isAlignBottom = true;
        w.left = w.right = w.top = w.bottom = 0;
        w.updateAlignment();
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setAnchorPoint(0.5, 0.5);
        let vw = 0;
        let vh = 0;
        const canvas = root.scene?.getComponentInChildren(Canvas)?.node ?? null;
        const pUi = root.parent?.getComponent(UITransform) ?? null;
        const cUi = canvas?.getComponent(UITransform) ?? null;
        if (cUi && pUi) {
            vw = cUi.width;
            vh = cUi.height;
            const local = pUi.convertToNodeSpaceAR(cUi.convertToWorldSpaceAR(Vec3.ZERO));
            root.setPosition(local.x, local.y, 0);
        } else {
            try {
                const sz = view.getVisibleSize();
                if (sz.width > 0 && sz.height > 0) { vw = sz.width; vh = sz.height; }
            } catch {
                /* 取不到視窗尺寸：沿用預設 */
            }
            root.setPosition(0, 0, 0);
        }
        if (vw <= 0 || vh <= 0) { vw = FALLBACK_W; vh = FALLBACK_H; }
        this.vw = vw;
        this.vh = vh;
        ui.setContentSize(vw, vh);
        if (!root.getComponent(BlockInputEvents)) root.addComponent(BlockInputEvents);
        this.basePos = root.position.clone();
    }

    private relayout(): void {
        const at = this.demo ? this.demo.elapsedMs() : null;
        this.demo?.destroy();
        this.demo = null;
        this.root.removeAllChildren();
        this.buildLayout();
        this.draw();
        if (at !== null) this.showDemo(at);
    }

    private buildLayout(): void {
        const root = this.root;
        this.lay = workMiniLayout(this.vw, this.vh);
        this.track = null;
        this.trackUi = null;
        this.sceneG = null;
        this.fxG = null;

        const bg = new Node('Bg');
        bg.layer = root.layer;
        bg.addComponent(UITransform).setContentSize(this.vw, this.vh);
        bg.addComponent(Graphics);
        root.addChild(bg);
        const bgG = bg.getComponent(Graphics)!;
        bgG.fillColor = C_BG;
        bgG.rect(-this.vw / 2, -this.vh / 2, this.vw, this.vh);
        bgG.fill();

        const fs = workMiniFontSizes(this.lay.orientation);
        this.lblTop = this.makeLabel(root, 'Top', this.lay.top, fs.top);
        this.lblTop.string = txt('work.mini.tea.title');
        this.lblInfo = this.makeLabel(root, 'Info', this.lay.info, fs.info);
        this.lblInfo.string = [
            txt('work.mini.tea.howto_short'),
            txt('work.mini.tea.pay', LIFE_WORK.gold.flop, LIFE_WORK.gold.ok, LIFE_WORK.gold.great),
        ].join('\n');
        this.lblResult = this.makeLabel(root, 'Result', this.lay.result, fs.result);
        // 大按鈕位置改放「放開＝暫停」提示（茶藝沒有按鈕）
        const hint = this.makeLabel(root, 'Hint', this.lay.hit, fs.result);
        hint.string = txt('work.mini.tea.hint');

        // 玩法區：中心在 visual 中心；軌道半徑依短邊決定
        const v = this.lay.visual;
        this.radius = Math.max(60, Math.min(v.w, v.h) * RING_RATIO);

        const scene = new Node('Scene');
        scene.layer = root.layer;
        scene.addComponent(UITransform).setContentSize(v.w, v.h);
        this.sceneG = scene.addComponent(Graphics);
        scene.setPosition(v.x, v.y, 0);
        root.addChild(scene);

        // 觸控節點：蓋住玩法區，中心即原點（與 scene 同一座標）
        const track = new Node('Track');
        track.layer = root.layer;
        this.trackUi = track.addComponent(UITransform);
        this.trackUi.setContentSize(v.w, v.h);
        track.setPosition(v.x, v.y, 0);
        root.addChild(track);
        track.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.onTouch(e, 'move'), this);
        track.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.onTouch(e, 'move'), this);
        track.on(Node.EventType.TOUCH_END, () => this.onTouch(null, 'release'), this);
        track.on(Node.EventType.TOUCH_CANCEL, () => this.onTouch(null, 'release'), this);
        this.track = track;

        this.makeButton(root, txt('life.shop_game.leave'), this.lay.leave, 30, () => this.onLeave());
        // 「?」重看示範（返回鍵左邊）
        this.makeButton(root, '?', { x: this.lay.leave.x - 118, y: this.lay.leave.y, w: 56, h: 56 }, 36, () => this.showDemo(0));

        // 特效層放最上面：粒子與大成功閃光
        const fx = new Node('Fx');
        fx.layer = root.layer;
        fx.addComponent(UITransform).setContentSize(this.vw, this.vh);
        this.fxG = fx.addComponent(Graphics);
        root.addChild(fx);
        this.draw();
    }

    private makeLabel(parent: Node, name: string, r: WorkMiniRect, size: number): Label {
        const n = new Node(name);
        n.layer = parent.layer;
        n.addComponent(UITransform).setContentSize(r.w, r.h);
        const lbl = n.addComponent(Label);
        lbl.string = '';
        lbl.fontSize = size;
        lbl.lineHeight = Math.round(size * 1.3);
        lbl.color = C_TEXT;
        lbl.overflow = Label.Overflow.SHRINK;
        const outline = n.addComponent(LabelOutline);
        outline.color = C_INK;
        outline.width = 2;
        n.setPosition(r.x, r.y, 0);
        parent.addChild(n);
        return lbl;
    }

    private makeButton(parent: Node, label: string, r: WorkMiniRect, fontSize: number, onClick: () => void): void {
        const n = new Node('Btn');
        n.layer = parent.layer;
        n.addComponent(UITransform).setContentSize(r.w, r.h);
        const bg = n.addComponent(Graphics);
        bg.fillColor = hexColor(UX_BUTTON.dark.fill);
        bg.strokeColor = hexColor(UX_BUTTON.dark.edge!);
        bg.lineWidth = UX_BUTTON.dark.line;
        bg.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, UX_BUTTON.dark.radius);
        bg.fill();
        bg.stroke();
        const tl = new Node('Text');
        tl.layer = parent.layer;
        tl.addComponent(UITransform).setContentSize(r.w - 2 * WORK_MINI_LABEL_PAD, r.h - 2 * WORK_MINI_LABEL_PAD);
        const lbl = tl.addComponent(Label);
        lbl.string = label;
        lbl.fontSize = fontSize;
        lbl.lineHeight = Math.round(fontSize * 1.2);
        lbl.color = hexColor(UX_BUTTON.dark.text);
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.overflow = Label.Overflow.SHRINK;
        n.addChild(tl);
        n.setPosition(r.x, r.y, 0);
        n.on(Node.EventType.TOUCH_START, onClick, this);
        parent.addChild(n);
    }

    update(dt: number): void {
        if (this.phase !== 'play') return;
        this.wallMs += dt * 1000;
        this.stepFx(dt);
        if (this.demo) {
            this.demo.update(dt);
            this.draw();
            return;
        }
        this.elapsedMs += dt * 1000;
        tickTea(this.run, this.elapsedMs);
        this.draw();
        this.checkEnd();
    }

    /** 手指事件：move 取樣（start 與 move 同一處理）；release 放開暫停 */
    private onTouch(e: EventTouch | null, kind: 'move' | 'release'): void {
        if (this.phase !== 'play' || this.demo) return;
        if (kind === 'release' || !e || !this.trackUi) {
            releaseTea(this.run);
            this.pointer = this.pointer ? { angle: this.pointer.angle, near: false } : null;
            this.draw();
            return;
        }
        const loc = e.getUILocation();
        const p = this.trackUi.convertToNodeSpaceAR(v3(loc.x, loc.y, 0));
        const dist = Math.hypot(p.x, p.y);
        const angle = Math.atan2(p.y, p.x);
        const near = teaNear(dist, this.radius);
        this.pointer = { angle, near };
        const ev = stepTea(this.run, this.elapsedMs, angle, near);
        if (ev !== 'none') this.onLapEvent(ev, angle);
        this.draw();
        this.checkEnd();
    }

    /** 一圈完成、沫散或超時：依判定走手感 cue（音效震動、浮字、連擊） */
    private onLapEvent(ev: TeaEvent, angle: number): void {
        let judge: WorkFeelJudge = 'miss';
        if (ev === 'lap') {
            const last = this.run.lapMs[this.run.lapMs.length - 1] ?? 0;
            const sweet = last >= TEA_RULES.sweetMinMs && last <= TEA_RULES.sweetMaxMs;
            judge = sweet ? 'perfect' : 'good';
        }
        const r = stepWorkFeel(this.feel, judge);
        this.feel = r.state;
        const cx = this.lay.visual.x + Math.cos(angle) * this.radius;
        const cy = this.lay.visual.y + Math.sin(angle) * this.radius;
        this.applyCue(r.cue, cx, cy, ev === 'lap' ? null : txt(ev === 'scatter' ? 'work.mini.tea.scatter' : 'work.mini.tea.timeout'));
    }

    private applyCue(cue: WorkFeelCue, x: number, y: number, floatOverride: string | null): void {
        playWorkFxForCue(cue);
        this.shakeAmp = cue.shakePx;
        this.shakeTotalMs = Math.max(1, cue.shakeMs);
        this.shakeLeftMs = cue.shakeMs;
        const color = cue.judge === 'perfect' ? C_HI : cue.judge === 'good' ? C_CREAM : C_DIM;
        const n = cue.particles;
        for (let i = 0; i < n; i++) {
            const ang = (i / Math.max(1, n)) * Math.PI * 2;
            const sp = 120 + 60 * (i % 3);
            this.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 80, age: 0, life: 0.55, color });
        }
        if (cue.bigSuccess) this.flashMs = 220;
        const text = floatOverride ?? txt(cue.floatTextKey);
        const cx = this.lay.visual.x;
        const cy = this.lay.visual.y;
        this.spawnFloat(text, cue.bigSuccess ? 52 : 32, cue.judge === 'miss' ? C_DIM : color, cx, cy + 20);
        if (cue.comboText) this.spawnFloat(txt(WORK_FEEL_COMBO_KEY, cue.comboText.arg), 28, C_HI, cx, cy - 70);
    }

    private spawnFloat(text: string, size: number, color: Color, x: number, y: number): void {
        const n = new Node('Float');
        n.layer = this.root.layer;
        n.addComponent(UITransform).setContentSize(this.vw * 0.7, size * 2);
        const lbl = n.addComponent(Label);
        lbl.string = text;
        lbl.fontSize = size;
        lbl.lineHeight = Math.round(size * 1.2);
        lbl.color = color;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.overflow = Label.Overflow.SHRINK;
        const outline = n.addComponent(LabelOutline);
        outline.color = C_INK;
        outline.width = 3;
        n.setPosition(x, y, 0);
        n.setScale(0.6, 0.6, 1);
        this.root.addChild(n);
        tween(n)
            .to(0.12, { scale: v3(1.15, 1.15, 1) })
            .to(0.1, { scale: v3(1, 1, 1) })
            .by(0.5, { position: v3(0, 80, 0) })
            .call(() => { if (n.isValid) n.destroy(); })
            .start();
    }

    private stepFx(dt: number): void {
        const ms = dt * 1000;
        if (this.shakeLeftMs > 0) {
            this.shakeLeftMs -= ms;
            const amp = this.shakeAmp * Math.max(0, this.shakeLeftMs) / this.shakeTotalMs;
            this.root.setPosition(
                this.basePos.x + Math.sin(this.wallMs / 14) * amp,
                this.basePos.y + Math.cos(this.wallMs / 19) * amp * 0.6,
                0,
            );
            if (this.shakeLeftMs <= 0) this.root.setPosition(this.basePos.x, this.basePos.y, 0);
        }
        this.flashMs = Math.max(0, this.flashMs - ms);
        for (const p of this.particles) {
            p.age += dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy -= 520 * dt;
        }
        this.particles = this.particles.filter((p) => p.age < p.life);
    }

    private draw(): void {
        const leftSec = Math.max(0, Math.ceil((TEA_RULES.timeLimitMs - this.elapsedMs) / 1000));
        const laps = Math.min(this.run.laps, TEA_RULES.laps);
        this.lblTop.string = txt('work.mini.tea.title') + '\n' + txt('work.mini.tea.progress', laps, TEA_RULES.laps, leftSec);
        if (this.phase === 'play') this.lblResult.string = '';
        this.drawScene();
        this.drawFx();
    }

    /** 碗、沫、軌道帶、進度弧、圈數點、指尖（座標原點在玩法區中心） */
    private drawScene(): void {
        const g = this.sceneG;
        if (!g) return;
        g.clear();
        const R = this.radius;
        const bowlR = R * 0.95;

        // 碗
        g.fillColor = C_BOWL;
        g.strokeColor = C_BOWL_EDGE;
        g.lineWidth = 4;
        g.circle(0, 0, bowlR);
        g.fill();
        g.stroke();

        // 軌道帶（半透明）與中線
        g.strokeColor = C_BAND;
        g.lineWidth = R * 2 * TEA_RULES.bandRatio;
        g.circle(0, 0, R);
        g.stroke();
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        g.circle(0, 0, R);
        g.stroke();

        // 沫：圈數越多越厚；沫散過變灰；結算時依結果變金或灰
        const frac = Math.min(1, this.run.accRad / (Math.PI * 2));
        const laps = Math.min(this.run.laps, TEA_RULES.laps);
        const thick = bowlR * (0.3 + 0.55 * (laps + frac) / TEA_RULES.laps);
        let foam = C_CREAM;
        if (this.resultGrade === 2) foam = C_HI;
        else if (this.resultGrade === 0 || this.run.scattered > 0) foam = C_FOAM_GREY;
        g.fillColor = foam;
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        g.circle(0, 0, thick);
        g.fill();
        g.stroke();

        // 本圈進度弧（從正上方順時針，手算折線）
        if (frac > 0) {
            g.strokeColor = C_HI;
            g.lineWidth = 10;
            const start = -Math.PI / 2;
            const sweep = Math.PI * 2 * frac;
            for (let i = 0; i <= ARC_SEG; i++) {
                const a = start + (sweep * i) / ARC_SEG;
                const x = Math.cos(a) * R;
                const y = Math.sin(a) * R;
                if (i === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.stroke();
        }

        // 圈數點：碗下方三顆，點亮的是奶白實心（不用橘色）
        const dotY = -bowlR - 34;
        for (let i = 0; i < TEA_RULES.laps; i++) {
            const dx = (i - (TEA_RULES.laps - 1) / 2) * 44;
            g.fillColor = i < this.run.laps ? C_HI : C_BOWL;
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.circle(dx, dotY, 13);
            g.fill();
            g.stroke();
        }

        // 指尖：在軌道上（帶內）為奶白，離開軌道帶為淡色
        if (this.pointer) {
            const px = Math.cos(this.pointer.angle) * R;
            const py = Math.sin(this.pointer.angle) * R;
            g.fillColor = this.pointer.near ? C_CREAM : C_POINTER_OFF;
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.circle(px, py, 20);
            g.fill();
            g.stroke();
        }
    }

    /** 粒子與大成功閃光（座標用根節點座標，fx 節點在根節點中心） */
    private drawFx(): void {
        const g = this.fxG;
        if (!g) return;
        g.clear();
        if (this.flashMs > 0) {
            g.fillColor = hexColor(UX_TEXT.hi, Math.round(90 * this.flashMs / 220));
            g.rect(-this.vw / 2, -this.vh / 2, this.vw, this.vh);
            g.fill();
        }
        for (const p of this.particles) {
            const a = Math.round(255 * (1 - p.age / p.life));
            g.fillColor = new Color(p.color.r, p.color.g, p.color.b, a);
            g.circle(p.x, p.y, 4);
            g.fill();
        }
    }

    private onLeave(): void {
        if (this.phase !== 'play') return;
        this.phase = 'closed';
        this.detach();
        this.onDone(null);
        this.root.destroy();
    }

    private checkEnd(): void {
        if (this.run.endMs !== null) this.finish(teaGrade(this.run));
    }

    private finish(grade: WorkMiniGrade): void {
        if (this.phase !== 'play') return;
        this.phase = 'result';
        this.resultGrade = grade;
        const gold = LIFE_WORK.gold[GRADE_GOLD_KEY[grade]];
        this.lblResult.string = `${txt(`work.mini.tea.result.${grade}`)}\n${txt('work.mini.tea.reward', gold)}`;
        this.scheduleOnce(() => {
            if (this.phase !== 'result') return;
            this.phase = 'closed';
            this.detach();
            this.onDone({ grade });
            this.root.destroy();
        }, RESULT_HOLD_SEC);
    }
}

/** 打開茶藝打工小遊戲（mkt_teahouse）；host 是要掛畫面的節點，結束或離開後自行銷毀。 */
export function openTeaMiniGame(host: Node, opts: TeaMiniGameOpts, onDone: TeaMiniGameDone): void {
    const teaRoot = new Node('TeaMiniGame');
    teaRoot.layer = host.layer;
    host.addChild(teaRoot);
    teaRoot.addComponent(TeaMiniGameView).setup(teaRoot, opts, onDone);
}
