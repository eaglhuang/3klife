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
 */
import { _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, UITransform, view } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import {
    SMITHY_RULES, createSmithyRun, markerAt, smithyGrade, swingSmithy, tickSmithy,
    type SmithyRun, type WorkMiniGrade,
} from '../../../core/life/work/WorkMiniGameRules';
import {
    WORK_MINI_LABEL_PAD, workMiniLayout, type WorkMiniLayout, type WorkMiniRect,
} from '../../../core/life/work/WorkMiniGameLayout';
import { workMiniZhTw } from '../../../core/life/work/WorkMiniGameText';
import {
    FISHING_RULES, createFishingRun, fishingGrade, swingFishing, tickFishing,
    type FishingRun,
} from '../../../core/life/work/FishingMiniGameRules';

const { ccclass } = _decorator;

export interface WorkMiniGameOpts { readonly shopId: string; readonly generalId: string }
export type WorkMiniGameDone = (result: { grade: WorkMiniGrade } | null) => void;

type Kind = 'smithy' | 'fishing';

const SMITHY_SHOP = 'mkt_smithy';
/** 釣魚打工掛的地點 id：沿用 v13 既有的渡口碼頭 out_ferry（life.scene.out_ferry 四語已有）。 */
const FISHING_SHOP: string | null = 'out_ferry';
const FALLBACK_W = 720;
const FALLBACK_H = 1280;
const BAR_H = 56;
const RESULT_HOLD_SEC = 1.6;
/** 結算後顯示用的工錢鍵順序：grade 0/1/2 對應 flop/ok/great */
const GRADE_GOLD_KEY = ['flop', 'ok', 'great'] as const;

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

    setup(root: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone, kind: Kind): void {
        this.root = root;
        this.onDone = onDone;
        this.generalId = opts.generalId;
        this.kind = kind;
        const seed = `${opts.generalId}|${opts.shopId}|${Date.now()}`;
        if (kind === 'smithy') this.smithy = createSmithyRun(seed);
        else this.fishing = createFishingRun(seed);
        this.buildLayout();
    }

    /** 本小遊戲的 i18n 鍵：work.mini.<kind>.<name> */
    private k(name: string): string {
        return `work.mini.${this.kind}.${name}`;
    }

    private buildLayout(): void {
        const root = this.root;
        try {
            const sz = view.getVisibleSize();
            if (sz.width > 0 && sz.height > 0) { this.vw = sz.width; this.vh = sz.height; }
        } catch {
            /* 取不到視窗尺寸：沿用預設直式 */
        }
        this.lay = workMiniLayout(this.vw, this.vh);
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setContentSize(this.vw, this.vh);
        // 原點固定在畫面中心：版面算法都以中心為 0,0（不依賴 host 的錨點）
        ui.setAnchorPoint(0.5, 0.5);
        root.setPosition(0, 0, 0);
        root.addComponent(BlockInputEvents); // 蓋住時點不到底下的場景

        const bg = new Node('Bg');
        bg.layer = root.layer;
        bg.addComponent(UITransform).setContentSize(this.vw, this.vh);
        bg.addComponent(Graphics);
        root.addChild(bg);
        const bgG = bg.getComponent(Graphics)!;
        bgG.fillColor = new Color(30, 24, 20, 230);
        bgG.rect(-this.vw / 2, -this.vh / 2, this.vw, this.vh);
        bgG.fill();

        const land = this.lay.orientation === 'landscape';
        this.lblTop = this.makeLabel(root, 'Top', this.lay.top, land ? 30 : 34);
        this.lblInfo = this.makeLabel(root, 'Info', this.lay.info, 26);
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

        this.lblResult = this.makeLabel(root, 'Result', this.lay.result, land ? 30 : 34);
        const hitKey = this.kind === 'smithy' ? 'work.mini.smithy.hit' : 'work.mini.fishing.hit';
        this.makeButton(root, txt(hitKey), this.lay.hit, 40, () => this.onHit());
        // 返回鍵在右上
        this.makeButton(root, txt('life.shop_game.leave'), this.lay.leave, 30, () => this.onLeave());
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
        lbl.overflow = Label.Overflow.RESIZE_HEIGHT;
        n.setPosition(r.x, r.y, 0);
        parent.addChild(n);
        return lbl;
    }

    private makeButton(parent: Node, label: string, r: WorkMiniRect, fontSize: number, onClick: () => void): void {
        const n = new Node('Btn');
        n.layer = parent.layer;
        n.addComponent(UITransform).setContentSize(r.w, r.h);
        const bg = n.addComponent(Graphics);
        bg.fillColor = new Color(160, 80, 40, 255);
        bg.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, 16);
        bg.fill();
        const tl = new Node('Text');
        tl.layer = parent.layer;
        tl.addComponent(UITransform).setContentSize(r.w - 2 * WORK_MINI_LABEL_PAD, r.h - 2 * WORK_MINI_LABEL_PAD);
        const lbl = tl.addComponent(Label);
        lbl.string = label;
        lbl.fontSize = fontSize;
        lbl.lineHeight = Math.round(fontSize * 1.2);
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        // 文字比按鈕寬就縮小字級，不溢出按鈕與畫面
        lbl.overflow = Label.Overflow.SHRINK;
        n.addChild(tl);
        n.setPosition(r.x, r.y, 0);
        n.on(Node.EventType.TOUCH_START, onClick, this);
        parent.addChild(n);
    }

    update(dt: number): void {
        if (this.phase !== 'play') return;
        this.elapsedMs += dt * 1000;
        if (this.smithy) tickSmithy(this.smithy, this.elapsedMs);
        else if (this.fishing) tickFishing(this.fishing, this.elapsedMs);
        this.draw();
        // 結果欄：開場先空白，遊戲進行中才寫「等魚／咬鉤」提示
        if (this.phase === 'play' && this.fishing) {
            this.lblResult.string = txt(this.k(this.fishingLit() ? 'bite' : 'wait'));
        }
        this.checkEnd();
    }

    private onHit(): void {
        if (this.phase !== 'play') return;
        if (this.smithy) swingSmithy(this.smithy, this.elapsedMs);
        else if (this.fishing) swingFishing(this.fishing, this.elapsedMs);
        this.draw();
        this.checkEnd();
    }

    private onLeave(): void {
        if (this.phase !== 'play') return;
        this.phase = 'closed';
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
    }

    private drawSmithy(): void {
        const run = this.smithy!;
        const g = this.g;
        g.clear();
        const v = this.lay.visual;
        const barW = Math.min(v.w * 0.9, 560);
        const barY = v.y;
        const left = v.x - barW / 2;
        // 底條
        g.fillColor = new Color(70, 60, 50, 255);
        g.rect(left, barY - BAR_H / 2, barW, BAR_H);
        g.fill();
        if (run.endMs === null && run.struck < SMITHY_RULES.strikes) {
            const c = run.centers[run.struck];
            const x = v.x + (c - 0.5) * barW;
            const good = SMITHY_RULES.goodHalf * barW;
            const perfect = SMITHY_RULES.perfectHalf * barW;
            g.fillColor = new Color(200, 170, 80, 255);
            g.rect(x - good, barY - BAR_H / 2, good * 2, BAR_H);
            g.fill();
            g.fillColor = new Color(80, 200, 110, 255);
            g.rect(x - perfect, barY - BAR_H / 2, perfect * 2, BAR_H);
            g.fill();
        }
        // 火星標記
        const mx = v.x + (markerAt(this.elapsedMs) - 0.5) * barW;
        g.fillColor = new Color(255, 120, 40, 255);
        g.rect(mx - 4, barY - BAR_H / 2 - 12, 8, BAR_H + 24);
        g.fill();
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
        g.fillColor = new Color(40, 80, 110, 255);
        g.rect(v.x - v.w / 2, bottom, v.w, v.h);
        g.fill();
        // 浮標：咬鉤時上下跳、變橘
        const bob = lit ? Math.sin(this.elapsedMs / 90) * 14 : 0;
        const fy = v.y + v.h * 0.1 + bob;
        g.strokeColor = new Color(230, 230, 230, 255);
        g.lineWidth = 4;
        g.moveTo(v.x, top);
        g.lineTo(v.x, fy + 18);
        g.stroke();
        g.fillColor = lit ? new Color(255, 120, 40, 255) : new Color(220, 220, 220, 255);
        g.circle(v.x, fy, 18);
        g.fill();
        // 咬鉤視窗剩餘時間條（水面底部）
        if (lit) {
            const b = run.bites[run.k];
            const remain = Math.max(0, 1 - (this.elapsedMs - b) / FISHING_RULES.windowMs);
            g.fillColor = new Color(80, 200, 110, 255);
            g.rect(v.x - v.w * 0.45, bottom + 8, v.w * 0.9 * remain, 18);
            g.fill();
        }
    }
}

/**
 * 打開打工小遊戲。鐵匠（mkt_smithy）與釣魚（FISHING_SHOP）有畫面；其他店直接 onDone(null)。
 * host 是要掛畫面的節點；畫面會加在 host 底下，結束或離開後自行銷毀。
 */
export function openWorkMiniGame(host: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone): void {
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
