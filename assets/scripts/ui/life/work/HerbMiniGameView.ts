/**
 * HerbMiniGameView — 採藥打工小遊戲的畫面（mkt_pharmacy，4×3 格）。
 *
 * 入口：openHerbMiniGame(host, { shopId, generalId }, onDone)（由 WorkMiniGame.ts 的 openWorkMiniGame 分流呼叫）。
 *   onDone({ grade })：打完（或 30 秒到）；grade 0＝搞砸、1＝普通、2＝很好。
 *   onDone(null)：中途離開，不扣次數。
 * 規則在 core/life/work/HerbMiniGameRules.ts；手感在 WorkMiniGameFeel.ts；版面在 WorkMiniGameLayout.ts（與鐵匠、釣魚共用）。
 * 藥草與毒草用 Graphics 畫：藥草是三片奶白葉子，毒草是紅色圓球加黑點，外形與顏色都分得開。
 * 顏色一律取 ui/coreux/UxStyle.ts 的共用色票，不用橘色；文字與浮字用黑色描邊。
 */
import {
    BlockInputEvents, Canvas, Color, Component, Graphics, Label, LabelOutline, Node, Tween, tween, UITransform,
    v3, Vec3, view, Widget, _decorator,
} from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import {
    WORK_MINI_LABEL_PAD, workMiniFontSizes, workMiniLayout, type WorkMiniLayout, type WorkMiniRect,
} from '../../../core/life/work/WorkMiniGameLayout';
import { workMiniZhTw } from '../../../core/life/work/WorkMiniGameText';
import {
    createWorkFeelState, stepWorkFeel, WORK_FEEL_COMBO_KEY, type WorkFeelCue, type WorkFeelState,
} from '../../../core/life/work/WorkMiniGameFeel';
import {
    HERB_CELL_COUNT, HERB_RULES, createHerbRun, herbGrade, herbSchedule, tapHerb, tickHerb, type HerbRun,
} from '../../../core/life/work/HerbMiniGameRules';
import type { WorkMiniGrade } from '../../../core/life/work/WorkMiniGameRules';
import { UX_BOX, UX_BUTTON, UX_TEXT } from '../../coreux/UxStyle';
import { startWorkMiniDemo, type WorkMiniDemoHandle } from './WorkMiniGameDemo';
import { playWorkFxForCue } from './WorkMiniGameFx';
import { isWorkTutorialSeen, markWorkTutorialSeen } from '../../../core/life/work/WorkMiniGameTutorial';
import { workTutorialRead, workTutorialWrite } from '../../../core/api/clientstorage/WorkTutorialStorage';

const { ccclass } = _decorator;

export interface HerbMiniGameOpts { readonly shopId: string; readonly generalId: string }
export type HerbMiniGameDone = (result: { grade: WorkMiniGrade } | null) => void;

const FALLBACK_W = 720;
const FALLBACK_H = 1280;
const RESULT_HOLD_SEC = 1.6;
const GRADE_GOLD_KEY = ['flop', 'ok', 'great'] as const;
const CELL_GAP = 10;

function hexColor(hex: string, alpha = 255): Color {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

const C_BG = hexColor(UX_BOX.cover.fill, 230);
const C_TILE = hexColor(UX_BOX.row.fill);
const C_TILE_EDGE = hexColor(UX_BOX.row.edge!);
const C_TILE_ON = hexColor(UX_BOX.rowOn.edge!);
const C_INK = hexColor(UX_TEXT.ink);
const C_TEXT = hexColor(UX_TEXT.cream);
const C_HERB = hexColor(UX_TEXT.cream);
const C_POISON = hexColor(UX_TEXT.red);
const C_HI = hexColor(UX_TEXT.hi);
const C_DIM = hexColor(UX_TEXT.dim);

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

@ccclass('HerbMiniGameView')
export class HerbMiniGameView extends Component {
    run!: HerbRun;
    feel: WorkFeelState = createWorkFeelState();
    elapsedMs = 0;
    phase: 'play' | 'result' | 'closed' = 'play';
    onDone: HerbMiniGameDone = () => {};
    private root!: Node;
    private lay!: WorkMiniLayout;
    private vw = FALLBACK_W;
    private vh = FALLBACK_H;
    private basePos: Vec3 = new Vec3();
    private wallMs = 0;
    private shakeAmp = 0;
    private shakeLeftMs = 0;
    private shakeTotalMs = 1;
    private flashMs = 0;
    private particles: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; color: Color }> = [];
    private cells: Node[] = [];
    private cellG: Graphics[] = [];
    private fxG!: Graphics;
    private lblTop!: Label;
    private lblInfo!: Label;
    private lblResult!: Label;
    private cellCenters: Vec3[] = [];
    /** 第一次玩示範（有才非 null）；示範期間不計時、不計分 */
    private demo: WorkMiniDemoHandle | null = null;
    private langOff: (() => void) | null = null;

    setup(root: Node, opts: HerbMiniGameOpts, onDone: HerbMiniGameDone): void {
        this.root = root;
        this.onDone = onDone;
        const seed = `${opts.generalId}|${opts.shopId}|${Date.now()}`;
        this.run = createHerbRun(herbSchedule(seed));
        this.fitRoot();
        this.buildLayout();
        view.on('canvas-resize', this.onCanvasResize, this);
        this.listenLocale();
        if (!isWorkTutorialSeen(workTutorialRead, 'herb')) this.showDemo(0);
    }

    /** 切語言當場重畫（relayout 會沿用示範進度）；關閉時 detach 移除 */
    private listenLocale(): void {
        try {
            this.langOff = services().i18n.onLocaleChanged(() => this.relayout());
        } catch {
            this.langOff = null;
        }
    }

    /** 開示範（第一次玩自動開，或按「?」重看） */
    private showDemo(startMs: number): void {
        if (this.phase !== 'play') return;
        this.demo?.destroy();
        this.demo = startWorkMiniDemo(this.root, 'herb', this.vw, this.vh, () => {
            this.demo = null;
            markWorkTutorialSeen(workTutorialWrite, 'herb');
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
        this.cells = [];
        this.cellG = [];
        this.cellCenters = [];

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
        this.lblTop.string = txt('work.mini.herb.title');
        this.lblInfo = this.makeLabel(root, 'Info', this.lay.info, fs.info);
        this.lblInfo.string = [
            txt('work.mini.herb.howto_short'),
            txt('work.mini.herb.pay', LIFE_WORK.gold.flop, LIFE_WORK.gold.ok, LIFE_WORK.gold.great),
        ].join('\n');
        this.lblResult = this.makeLabel(root, 'Result', this.lay.result, fs.result);

        // 4×3 格：放在玩法區內，依區域大小決定格子邊長
        const v = this.lay.visual;
        const cols = HERB_RULES.cols;
        const rows = HERB_RULES.rows;
        const cell = Math.max(40, Math.min((v.w - CELL_GAP * (cols - 1)) / cols, (v.h - CELL_GAP * (rows - 1)) / rows));
        for (let i = 0; i < HERB_CELL_COUNT; i++) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const x = v.x + (col - (cols - 1) / 2) * (cell + CELL_GAP);
            const y = v.y + ((rows - 1) / 2 - row) * (cell + CELL_GAP);
            const n = new Node(`Cell${i}`);
            n.layer = root.layer;
            n.addComponent(UITransform).setContentSize(cell, cell);
            const g = n.addComponent(Graphics);
            n.setPosition(x, y, 0);
            root.addChild(n);
            n.on(Node.EventType.TOUCH_START, () => this.onTap(i), this);
            this.cells.push(n);
            this.cellG.push(g);
            this.cellCenters.push(new Vec3(x, y, 0));
        }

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

    /** 目前在格 cell 上可採的冒出物索引（沒有回傳 -1） */
    private activeIndex(cell: number): number {
        for (let i = 0; i < this.run.spawns.length; i++) {
            const s = this.run.spawns[i];
            if (this.run.taken[i] || s.cell !== cell) continue;
            if (this.elapsedMs >= s.atMs && this.elapsedMs < s.atMs + HERB_RULES.lifeMs) return i;
        }
        return -1;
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
        tickHerb(this.run, this.elapsedMs);
        this.draw();
        this.checkEnd();
    }

    private onTap(cell: number): void {
        if (this.phase !== 'play' || this.demo) return;
        const j = this.activeIndex(cell);
        const ok = tapHerb(this.run, this.elapsedMs, cell);
        if (!ok) return;
        let kind: 'herb' | 'poison' | 'empty' = 'empty';
        if (j >= 0 && this.run.taken[j]) kind = this.run.spawns[j].kind;
        const judge = kind === 'herb' ? 'perfect' : 'miss';
        const r = stepWorkFeel(this.feel, judge);
        this.feel = r.state;
        this.applyCue(r.cue, cell, kind);
        this.draw();
        this.checkEnd();
    }

    private applyCue(cue: WorkFeelCue, cell: number, kind: 'herb' | 'poison' | 'empty'): void {
        playWorkFxForCue(cue);
        this.shakeAmp = cue.shakePx;
        this.shakeTotalMs = Math.max(1, cue.shakeMs);
        this.shakeLeftMs = cue.shakeMs;
        const node = this.cells[cell];
        const c = this.cellCenters[cell];
        if (node) {
            Tween.stopAllByTarget(node);
            node.setScale(1, 1, 1);
            tween(node).to(0.05, { scale: v3(cue.scale, cue.scale, 1) }).to(0.12, { scale: v3(1, 1, 1) }).start();
        }
        const color = kind === 'herb' ? C_HI : kind === 'poison' ? C_POISON : C_DIM;
        const n = cue.particles;
        for (let i = 0; i < n; i++) {
            const ang = (i / Math.max(1, n)) * Math.PI * 2;
            const sp = 120 + 60 * (i % 3);
            this.particles.push({ x: c.x, y: c.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 80, age: 0, life: 0.55, color });
        }
        if (cue.bigSuccess) this.flashMs = 220;
        const key = kind === 'herb' ? 'work.mini.herb.pick' : kind === 'poison' ? 'work.mini.herb.poison' : 'work.mini.herb.empty';
        this.spawnFloat(txt(key), cue.bigSuccess ? 52 : 32, kind === 'poison' ? C_POISON : color, c.x, c.y + 20);
        if (cue.comboText) this.spawnFloat(txt(WORK_FEEL_COMBO_KEY, cue.comboText.arg), 28, C_HI, 0, this.lay.visual.y + this.lay.visual.h / 2 + 10);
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
        const leftSec = Math.max(0, Math.ceil((HERB_RULES.timeLimitMs - this.elapsedMs) / 1000));
        const taken = this.run.taken.filter((t) => t).length;
        this.lblTop.string = txt('work.mini.herb.title') + '\n' + txt('work.mini.herb.progress', taken, this.run.spawns.length, leftSec);
        if (this.phase === 'play') this.lblResult.string = '';

        for (let i = 0; i < HERB_CELL_COUNT; i++) {
            const g = this.cellG[i];
            const node = this.cells[i];
            if (!g || !node) continue;
            const size = node.getComponent(UITransform)!.width;
            const h = size / 2;
            g.clear();
            const j = this.activeIndex(i);
            g.fillColor = C_TILE;
            g.strokeColor = j >= 0 ? C_TILE_ON : C_TILE_EDGE;
            g.lineWidth = 4;
            g.roundRect(-h, -h, size, size, 14);
            g.fill();
            g.stroke();
            if (j < 0) continue;
            const kind = this.run.spawns[j].kind;
            if (kind === 'herb') this.drawHerb(g, size);
            else this.drawPoison(g, size);
        }

        const g = this.fxG;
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

    /** 藥草：三片奶白葉子、一根莖（畫在格子中心） */
    private drawHerb(g: Graphics, size: number): void {
        const s = size * 0.3;
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        g.fillColor = C_HERB;
        // GraphicsComponent 沒有 save／translate／rotate／restore，改用手算旋轉後的橢圓頂點
        const SEG = 24;
        for (const [dx, dy, rot] of [[-s * 0.55, s * 0.25, -0.6], [s * 0.55, s * 0.25, 0.6], [0, s * 0.45, 0]] as Array<[number, number, number]>) {
            const c = Math.cos(rot);
            const sn = Math.sin(rot);
            const rx = s * 0.42;
            const ry = s * 0.62;
            for (let i = 0; i <= SEG; i++) {
                const t = (i / SEG) * Math.PI * 2;
                const x = rx * Math.cos(t);
                const y = ry * Math.sin(t);
                const px = dx + x * c - y * sn;
                const py = dy + x * sn + y * c;
                if (i === 0) g.moveTo(px, py);
                else g.lineTo(px, py);
            }
            g.close();
            g.fill();
            g.stroke();
        }
        g.moveTo(0, -s * 0.9);
        g.lineTo(0, s * 0.1);
        g.stroke();
    }

    /** 毒草：紅色圓球、黑點（外形是圓球，和藥草的葉片分得開） */
    private drawPoison(g: Graphics, size: number): void {
        const r = size * 0.3;
        g.fillColor = C_POISON;
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        g.circle(0, 0, r);
        g.fill();
        g.stroke();
        g.fillColor = C_INK;
        for (const [dx, dy] of [[-r * 0.4, r * 0.3], [r * 0.35, r * 0.2], [0, -r * 0.4]] as Array<[number, number]>) {
            g.circle(dx, dy, r * 0.14);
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
        if (this.run.endMs !== null) this.finish(herbGrade(this.run.score));
    }

    private finish(grade: WorkMiniGrade): void {
        if (this.phase !== 'play') return;
        this.phase = 'result';
        const gold = LIFE_WORK.gold[GRADE_GOLD_KEY[grade]];
        this.lblResult.string = `${txt(`work.mini.herb.result.${grade}`)}\n${txt('work.mini.herb.reward', gold)}`;
        this.scheduleOnce(() => {
            if (this.phase !== 'result') return;
            this.phase = 'closed';
            this.detach();
            this.onDone({ grade });
            this.root.destroy();
        }, RESULT_HOLD_SEC);
    }
}
