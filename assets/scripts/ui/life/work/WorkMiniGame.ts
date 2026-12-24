/**
 * WorkMiniGame — 打工小遊戲的畫面（鐵匠 mkt_smithy；釣魚見 FISHING_SHOP）。
 *
 * 入口：openWorkMiniGame(host, { shopId, generalId }, onDone)
 *   onDone({ grade: 0|1|2 })：打完（或 30 秒到）；grade 0＝搞砸、1＝普通、2＝很好。
 *   onDone(null)：中途離開，不扣次數。
 * 工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算錢、不寫存檔。
 * 規則在 core/life/work/WorkMiniGameRules.ts（鐵匠）、FishingMiniGameRules.ts（釣魚）；
 * 文字走 i18n key（申請見 i18n-requests/work-mini-smithy-1223b.json、work-mini-fishing-1224.json）。
 * 畫面共用：開場一行玩法＋工錢、上方進度、大按鈕、右上返回、結束顯示結果與工錢。
 * 版面：root 撐滿 Canvas（Widget 四邊 0，比照 coreux/UxPage.ts），canvas-resize 時重排；關閉即移除監聽。
 * 顏色一律取 ui/coreux/UxStyle.ts 的共用色票，進度條與文字用高對比加描邊，不用橘色。
 */
import {
    _decorator, BlockInputEvents, Canvas, Color, Component, Graphics, Label, LabelOutline, Node, Tween, tween, UITransform,
    v3, Vec3, view, Widget,
} from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import {
    SMITHY_RULES, createSmithyRun, markerAt, smithyGrade, swingSmithy, tickSmithy,
    type SmithyRun, type WorkMiniGrade,
} from '../../../core/life/work/WorkMiniGameRules';
import {
    WORK_MINI_LABEL_PAD, workMiniFontSizes, workMiniLayout, type WorkMiniLayout, type WorkMiniRect,
} from '../../../core/life/work/WorkMiniGameLayout';
import { workMiniZhTw } from '../../../core/life/work/WorkMiniGameText';
import {
    FISHING_RULES, createFishingRun, fishingGrade, swingFishing, tickFishing,
    type FishingRun,
} from '../../../core/life/work/FishingMiniGameRules';
import { UX_BOX, UX_BUTTON, UX_TEXT } from '../../coreux/UxStyle';
import { HerbMiniGameView } from './HerbMiniGameView';
import { openTeaMiniGame } from './TeaMiniGameView';
import {
    createWorkFeelState, judgeFromPoints, stepWorkFeel, WORK_FEEL_COMBO_KEY, type WorkFeelCue, type WorkFeelState,
} from '../../../core/life/work/WorkMiniGameFeel';

import { startWorkMiniDemo, type WorkMiniDemoHandle } from './WorkMiniGameDemo';
import { playWorkFxForCue } from './WorkMiniGameFx';
import { isWorkTutorialSeen, markWorkTutorialSeen } from '../../../core/life/work/WorkMiniGameTutorial';
import { workTutorialRead, workTutorialWrite } from '../../../core/api/clientstorage/WorkTutorialStorage';

const { ccclass } = _decorator;

export interface WorkMiniGameOpts { readonly shopId: string; readonly generalId: string }
export type WorkMiniGameDone = (result: { grade: WorkMiniGrade } | null) => void;

type Kind = 'smithy' | 'fishing';

const SMITHY_SHOP = 'mkt_smithy';
/** 採藥打工（4×3 格）：畫面在 HerbMiniGameView.ts */
const PHARMACY_SHOP = 'mkt_pharmacy';
/** 茶藝打工（點茶擊拂，拖曳畫圈）：畫面在 TeaMiniGameView.ts */
const TEAHOUSE_SHOP = 'mkt_teahouse';
/** 釣魚打工掛的地點 id：沿用 v13 既有的渡口碼頭 out_ferry（life.scene.out_ferry 四語已有）。 */
const FISHING_SHOP: string | null = 'out_ferry';
const FALLBACK_W = 720;
const FALLBACK_H = 1280;
const BAR_H = 56;
const RESULT_HOLD_SEC = 1.6;
/** 結算後顯示用的工錢鍵順序：grade 0/1/2 對應 flop/ok/great */
const GRADE_GOLD_KEY = ['flop', 'ok', 'great'] as const;

/** 共用色票（UxStyle 是 #rrggbb 字串）轉 cc Color */
export function hexColor(hex: string, alpha = 255): Color {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

const C_BG = hexColor(UX_BOX.cover.fill, 230);
const C_TRACK = hexColor(UX_BOX.bar.fill);
const C_TRACK_EDGE = hexColor(UX_BOX.bar.edge!);
const C_GOOD = hexColor(UX_TEXT.hi, 220);
const C_PERFECT = hexColor(UX_BOX.rowSR.edge!, 255);
const C_MARK = hexColor(UX_TEXT.cream);
const C_INK = hexColor(UX_TEXT.ink);
const C_WATER = hexColor(UX_BOX.rowR.edge!, 150);
const C_BOB = hexColor(UX_TEXT.cream);
const C_BOB_LIT = hexColor(UX_TEXT.red);
const C_WINDOW = hexColor(UX_BOX.rowOn.edge!);
const C_TEXT = hexColor(UX_TEXT.cream);

/** 代換 {0} {1} ... */
function fillArgs(s: string, args: ReadonlyArray<string>): string {
    let out = s;
    args.forEach((a, i) => { out = out.split(`{${i}}`).join(a); });
    return out;
}

/**
 * 取文字：有譯文用譯文；沒有就用 WORK_MINI_ZH_TW 的繁中原文（i18n.tr 保底，不露出 key）。
 * {0} {1} 之類由這裡代換。
 */
function txt(key: string, ...args: Array<string | number>): string {
    const zh = workMiniZhTw(key);
    const a = args.map(String);
    try {
        const i18n = services().i18n;
        return i18n ? i18n.tr(key, zh, ...a) : fillArgs(zh, a);
    } catch {
        /* 服務未就緒：用繁中原文 */
        return fillArgs(zh, a);
    }
}

function kindOf(shopId: string): Kind | null {
    if (shopId === SMITHY_SHOP) return 'smithy';
    if (FISHING_SHOP !== null && shopId === FISHING_SHOP) return 'fishing';
    return null;
}

@ccclass('WorkMiniGameView')
class WorkMiniGameView extends Component {
    kind: Kind = 'smithy';
    smithy: SmithyRun | null = null;
    fishing: FishingRun | null = null;
    elapsedMs = 0;
    phase: 'play' | 'result' | 'closed' = 'play';
    onDone: WorkMiniGameDone = () => {};
    generalId = '';
    private g!: Graphics;
    private lblTop!: Label;
    private lblInfo!: Label;
    private lblResult!: Label;
    private root!: Node;
    lay!: WorkMiniLayout;
    private vw = FALLBACK_W;
    private vh = FALLBACK_H;
    /** 手感狀態（連擊）；只由 stepWorkFeel 推進 */
    feel: WorkFeelState = createWorkFeelState();
    private hitBtn: Node | null = null;
    private basePos: Vec3 = new Vec3();
    /** 停格剩餘毫秒：停格期間不推進遊戲時間 */
    private stopMs = 0;
    private wallMs = 0;
    private shakeAmp = 0;
    private shakeLeftMs = 0;
    private shakeTotalMs = 1;
    private flashMs = 0;
    private particles: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; color: Color }> = [];
    /** 第一次玩示範（有才非 null）；示範期間不計時、不計分 */
    private demo: WorkMiniDemoHandle | null = null;
    private langOff: (() => void) | null = null;

    setup(root: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone, kind: Kind): void {
        this.root = root;
        this.onDone = onDone;
        this.generalId = opts.generalId;
        this.kind = kind;
        const seed = `${opts.generalId}|${opts.shopId}|${Date.now()}`;
        if (kind === 'smithy') this.smithy = createSmithyRun(seed);
        else this.fishing = createFishingRun(seed);
        this.fitRoot();
        this.buildLayout();
        view.on('canvas-resize', this.onCanvasResize, this);
        this.listenLocale();
        if (!isWorkTutorialSeen(workTutorialRead, kind)) this.showDemo(0);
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
        this.demo = startWorkMiniDemo(this.root, this.kind, this.vw, this.vh, () => {
            this.demo = null;
            markWorkTutorialSeen(workTutorialWrite, this.kind);
        }, startMs);
    }

    /** 本小遊戲的 i18n 鍵：work.mini.<kind>.<name> */
    private k(name: string): string {
        return `work.mini.${this.kind}.${name}`;
    }

    private onCanvasResize = (): void => {
        if (this.phase === 'closed') return;
        this.fitRoot();
        this.relayout();
    };

    /** 移除 canvas-resize 監聽（關閉或銷毀都會呼叫，可重複呼叫） */
    private detach(): void {
        view.off('canvas-resize', this.onCanvasResize, this);
        this.langOff?.();
        this.langOff = null;
    }

    override onDestroy(): void {
        this.detach();
    }

    /**
     * 讓 root 撐滿 Canvas：先掛 Widget（四邊 0，比照 coreux/UxPage.ts），再以 Canvas 的實際尺寸與中心校正，
     * 所以 host 不在畫面中心時版面仍對齊 Canvas。版面尺寸即 root 的 UITransform。
     */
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
                /* 取不到視窗尺寸：沿用預設直式 */
            }
            root.setPosition(0, 0, 0);
        }
        if (vw <= 0 || vh <= 0) { vw = FALLBACK_W; vh = FALLBACK_H; }
        this.vw = vw;
        this.vh = vh;
        ui.setContentSize(vw, vh);
        if (!root.getComponent(BlockInputEvents)) root.addComponent(BlockInputEvents); // 蓋住時點不到底下的場景
        this.basePos = root.position.clone();
    }

    /** 清掉舊的子節點後依目前尺寸重排（canvas-resize 時用） */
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
        this.lblInfo = this.makeLabel(root, 'Info', this.lay.info, fs.info);
        this.lblInfo.string = [
            txt(this.k('howto_short')),
            txt(this.k('pay'), LIFE_WORK.gold.flop, LIFE_WORK.gold.ok, LIFE_WORK.gold.great),
        ].join('\n');

        const barNode = new Node('Bar');
        barNode.layer = root.layer;
        barNode.addComponent(UITransform).setContentSize(this.vw, this.vh);
        barNode.addComponent(Graphics);
        root.addChild(barNode);
        this.g = barNode.getComponent(Graphics)!;

        this.lblResult = this.makeLabel(root, 'Result', this.lay.result, fs.result);
        const hitKey = this.kind === 'smithy' ? 'work.mini.smithy.hit' : 'work.mini.fishing.hit';
        this.hitBtn = this.makeButton(root, txt(hitKey), this.lay.hit, 40, () => this.onHit());
        // 返回鍵在右上
        this.makeButton(root, txt('life.shop_game.leave'), this.lay.leave, 30, () => this.onLeave());
        // 「?」重看示範（返回鍵左邊）
        this.makeButton(root, '?', { x: this.lay.leave.x - 118, y: this.lay.leave.y, w: 56, h: 56 }, 36, () => this.showDemo(0));
        this.draw();
    }

    /** 文字框固定大小、超出就縮字級（SHRINK），不溢出框、不與鄰近元件重疊；字加黑色描邊保持對比。 */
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

    private makeButton(parent: Node, label: string, r: WorkMiniRect, fontSize: number, onClick: () => void): Node {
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
        // 文字比按鈕寬就縮小字級，不溢出按鈕與畫面
        lbl.overflow = Label.Overflow.SHRINK;
        n.addChild(tl);
        n.setPosition(r.x, r.y, 0);
        n.on(Node.EventType.TOUCH_START, onClick, this);
        parent.addChild(n);
        return n;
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
        if (this.stopMs > 0) {
            this.stopMs -= dt * 1000; // 停格：遊戲時間不前進
        } else {
            this.elapsedMs += dt * 1000;
            if (this.smithy) tickSmithy(this.smithy, this.elapsedMs);
            else if (this.fishing) tickFishing(this.fishing, this.elapsedMs);
        }
        this.draw();
        // 結果欄：開場先空白，遊戲進行中才寫「等魚／咬鉤」提示
        if (this.phase === 'play' && this.fishing) {
            this.lblResult.string = txt(this.k(this.fishingLit() ? 'bite' : 'wait'));
        }
        this.checkEnd();
    }

    private scoreNow(): number {
        return this.smithy ? this.smithy.score : this.fishing ? this.fishing.score : 0;
    }

    private onHit(): void {
        if (this.phase !== 'play' || this.demo) return;
        const before = this.scoreNow();
        if (this.smithy) swingSmithy(this.smithy, this.elapsedMs);
        else if (this.fishing) swingFishing(this.fishing, this.elapsedMs);
        const judge = judgeFromPoints(this.scoreNow() - before);
        const r = stepWorkFeel(this.feel, judge);
        this.feel = r.state;
        this.applyCue(r.cue);
        this.draw();
        this.checkEnd();
    }

    /** 把手感 cue 變成演出：震動、停格、縮放彈跳、粒子、浮字、連擊、大成功閃光 */
    private applyCue(cue: WorkFeelCue): void {
        playWorkFxForCue(cue);
        this.shakeAmp = cue.shakePx;
        this.shakeTotalMs = Math.max(1, cue.shakeMs);
        this.shakeLeftMs = cue.shakeMs;
        this.stopMs = Math.max(this.stopMs, cue.hitStopMs);
        if (this.hitBtn) {
            Tween.stopAllByTarget(this.hitBtn);
            this.hitBtn.setScale(1, 1, 1);
            tween(this.hitBtn)
                .to(0.05, { scale: v3(cue.scale, cue.scale, 1) })
                .to(0.12, { scale: v3(1, 1, 1) })
                .start();
        }
        const v = this.lay.visual;
        const cx = v.x;
        const cy = v.y;
        const color = cue.judge === 'perfect' ? hexColor(UX_TEXT.hi) : cue.judge === 'good' ? hexColor(UX_TEXT.cream) : hexColor(UX_TEXT.dim);
        const n = cue.particles;
        for (let i = 0; i < n; i++) {
            const ang = (i / Math.max(1, n)) * Math.PI * 2;
            const sp = 120 + 60 * (i % 3);
            this.particles.push({ x: cx, y: cy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 80, age: 0, life: 0.55, color });
        }
        if (cue.bigSuccess) this.flashMs = 220;
        this.spawnFloat(txt(cue.floatTextKey), cue.bigSuccess ? 56 : 34, color, cx, cy + 10);
        if (cue.comboText) {
            this.spawnFloat(txt(WORK_FEEL_COMBO_KEY, cue.comboText.arg), 30, hexColor(UX_TEXT.hi), cx, cy - 70);
        }
    }

    /** 浮字：向上飄、放大後移除（Label＋黑描邊，高對比） */
    private spawnFloat(text: string, size: number, color: Color, x: number, y: number): void {
        const n = new Node('Float');
        n.layer = this.root.layer;
        n.addComponent(UITransform).setContentSize(this.vw * 0.8, size * 2);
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

    /** 每幀推進震動、粒子、閃光（停格時震動與粒子照常） */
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

    /** 粒子與大成功閃光（畫在 Bar 圖層，浮字與按鈕在其上） */
    private drawFx(g: Graphics): void {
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
        if (this.smithy && this.smithy.endMs !== null) this.finish(smithyGrade(this.smithy.score));
        else if (this.fishing && this.fishing.endMs !== null) this.finish(fishingGrade(this.fishing.score));
    }

    private finish(grade: WorkMiniGrade): void {
        if (this.phase !== 'play') return;
        this.phase = 'result';
        const gold = LIFE_WORK.gold[GRADE_GOLD_KEY[grade]];
        this.lblResult.string = `${txt(this.k(`result.${grade}`))}\n${txt(this.k('reward'), gold)}`;
        this.scheduleOnce(() => {
            if (this.phase !== 'result') return;
            this.phase = 'closed';
            this.detach();
            this.onDone({ grade });
            this.root.destroy();
        }, RESULT_HOLD_SEC);
    }

    private draw(): void {
        const limitMs = this.kind === 'smithy' ? SMITHY_RULES.timeLimitMs : FISHING_RULES.timeLimitMs;
        const left = Math.max(0, Math.ceil((limitMs - this.elapsedMs) / 1000));
        let shown: number;
        let total: number;
        if (this.smithy) {
            shown = Math.min(this.smithy.struck + 1, SMITHY_RULES.strikes);
            total = SMITHY_RULES.strikes;
        } else {
            const run = this.fishing!;
            total = run.bites.length;
            shown = Math.min(run.k + 1, total);
        }
        this.lblTop.string = txt(this.k('title')) + '\n' + txt(this.k('progress'), shown, total, left);

        if (this.smithy) this.drawSmithy();
        else this.drawFishing();
        this.drawFx(this.g);
    }

    private drawSmithy(): void {
        const run = this.smithy!;
        const g = this.g;
        g.clear();
        const v = this.lay.visual;
        const barW = Math.min(v.w * 0.9, 560);
        const barY = v.y;
        const left = v.x - barW / 2;
        // 底條（深色底＋金色框線）
        g.fillColor = C_TRACK;
        g.strokeColor = C_TRACK_EDGE;
        g.lineWidth = 3;
        g.rect(left, barY - BAR_H / 2, barW, BAR_H);
        g.fill();
        g.stroke();
        if (run.endMs === null && run.struck < SMITHY_RULES.strikes) {
            const c = run.centers[run.struck];
            const x = v.x + (c - 0.5) * barW;
            const good = SMITHY_RULES.goodHalf * barW;
            const perfect = SMITHY_RULES.perfectHalf * barW;
            g.fillColor = C_GOOD;
            g.rect(x - good, barY - BAR_H / 2, good * 2, BAR_H);
            g.fill();
            g.fillColor = C_PERFECT;
            g.rect(x - perfect, barY - BAR_H / 2, perfect * 2, BAR_H);
            g.fill();
        }
        // 標記：奶白色、深色描邊（高對比）
        const mx = v.x + (markerAt(this.elapsedMs) - 0.5) * barW;
        g.fillColor = C_MARK;
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        g.rect(mx - 5, barY - BAR_H / 2 - 12, 10, BAR_H + 24);
        g.fill();
        g.stroke();
    }

    /** 目前是否有魚咬鉤（咬鉤時刻起、視窗內） */
    private fishingLit(): boolean {
        const run = this.fishing!;
        if (run.endMs !== null || run.k >= run.bites.length) return false;
        const b = run.bites[run.k];
        return this.elapsedMs >= b && this.elapsedMs <= b + FISHING_RULES.windowMs;
    }

    private drawFishing(): void {
        const run = this.fishing!;
        const lit = this.fishingLit();
        const g = this.g;
        g.clear();
        const v = this.lay.visual;
        const top = v.y + v.h / 2;
        const bottom = v.y - v.h / 2;
        // 水面
        g.fillColor = C_WATER;
        g.rect(v.x - v.w / 2, bottom, v.w, v.h);
        g.fill();
        // 浮標：咬鉤時上下跳、變紅
        const bob = lit ? Math.sin(this.elapsedMs / 90) * 14 : 0;
        const fy = v.y + v.h * 0.1 + bob;
        g.strokeColor = C_INK;
        g.lineWidth = 5;
        g.moveTo(v.x, top);
        g.lineTo(v.x, fy + 18);
        g.stroke();
        g.fillColor = lit ? C_BOB_LIT : C_BOB;
        g.circle(v.x, fy, 18);
        g.fill();
        g.stroke();
        // 咬鉤視窗剩餘時間條（水面底部）：深色底＋金色條、描邊
        if (lit) {
            const b = run.bites[run.k];
            const remain = Math.max(0, 1 - (this.elapsedMs - b) / FISHING_RULES.windowMs);
            g.fillColor = C_TRACK;
            g.strokeColor = C_TRACK_EDGE;
            g.lineWidth = 3;
            g.rect(v.x - v.w * 0.45, bottom + 8, v.w * 0.9, 18);
            g.fill();
            g.stroke();
            g.fillColor = C_WINDOW;
            g.rect(v.x - v.w * 0.45, bottom + 8, v.w * 0.9 * remain, 18);
            g.fill();
        }
    }
}

/**
 * 打開打工小遊戲。鐵匠（mkt_smithy）、釣魚（FISHING_SHOP）、採藥（mkt_pharmacy）、茶藝（mkt_teahouse）有畫面；其他店直接 onDone(null)。
 * host 是要掛畫面的節點；畫面會加在 host 底下，結束或離開後自行銷毀。
 */
export function openWorkMiniGame(host: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone): void {
    if (opts.shopId === PHARMACY_SHOP) {
        const herbRoot = new Node('HerbMiniGame');
        herbRoot.layer = host.layer;
        host.addChild(herbRoot);
        herbRoot.addComponent(HerbMiniGameView).setup(herbRoot, opts, onDone);
        return;
    }
    if (opts.shopId === TEAHOUSE_SHOP) {
        openTeaMiniGame(host, opts, onDone);
        return;
    }
    const kind = kindOf(opts.shopId);
    if (kind === null) {
        onDone(null);
        return;
    }
    const root = new Node('WorkMiniGame');
    root.layer = host.layer;
    host.addChild(root);
    const view = root.addComponent(WorkMiniGameView);
    view.setup(root, opts, onDone, kind);
}
