/**
 * WorkMiniGame — 打工小遊戲的畫面（目前只有鐵匠 mkt_smithy）。
 *
 * 入口：openWorkMiniGame(host, { shopId, generalId }, onDone)
 *   onDone({ grade: 0|1|2 })：打完（或 30 秒到）；grade 0＝搞砸、1＝普通、2＝很好。
 *   onDone(null)：中途離開，不扣次數。
 * 工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算錢、不寫存檔。
 * 規則在 core/life/work/WorkMiniGameRules.ts；文字走 i18n key（申請見 i18n-requests/work-mini-smithy-1223b.json）。
 */
import { _decorator, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import {
    SMITHY_RULES, createSmithyRun, markerAt, smithyGrade, swingSmithy, tickSmithy,
    type SmithyRun, type WorkMiniGrade,
} from '../../../core/life/work/WorkMiniGameRules';

const { ccclass } = _decorator;

export interface WorkMiniGameOpts { readonly shopId: string; readonly generalId: string }
export type WorkMiniGameDone = (result: { grade: WorkMiniGrade } | null) => void;

const SMITHY_SHOP = 'mkt_smithy';
const DESIGN_W = 720;
const DESIGN_H = 1280;
const BAR_W = 560;
const BAR_H = 56;
const RESULT_HOLD_SEC = 1.6;
/** 結算後顯示用的工錢鍵順序：grade 0/1/2 對應 flop/ok/great */
const GRADE_GOLD_KEY = ['flop', 'ok', 'great'] as const;

/** 取翻譯；多語系未載入或缺鍵時回傳 key 本身。{0} {1} 之類由呼叫端代換。 */
function txt(key: string, ...args: Array<string | number>): string {
    let s = key;
    try {
        const t = services().i18n?.t(key);
        if (t && t !== key) s = t;
    } catch {
        /* 服務未就緒：沿用 key */
    }
    args.forEach((a, i) => { s = s.split(`{${i}}`).join(String(a)); });
    return s;
}

@ccclass('WorkMiniGameView')
class WorkMiniGameView extends Component {
    run!: SmithyRun;
    elapsedMs = 0;
    phase: 'play' | 'result' | 'closed' = 'play';
    onDone: WorkMiniGameDone = () => {};
    generalId = '';
    private g!: Graphics;
    private lblTop!: Label;
    private lblInfo!: Label;
    private lblResult!: Label;
    private root!: Node;

    setup(root: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone): void {
        this.root = root;
        this.onDone = onDone;
        this.generalId = opts.generalId;
        this.run = createSmithyRun(`${opts.generalId}|${opts.shopId}|${Date.now()}`);
        this.buildLayout();
    }

    private buildLayout(): void {
        const root = this.root;
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setContentSize(DESIGN_W, DESIGN_H);

        const bg = new Node('Bg');
        bg.layer = root.layer;
        bg.addComponent(UITransform).setContentSize(DESIGN_W, DESIGN_H);
        bg.addComponent(Graphics);
        root.addChild(bg);
        const bgG = bg.getComponent(Graphics)!;
        bgG.fillColor = new Color(30, 24, 20, 230);
        bgG.rect(-DESIGN_W / 2, -DESIGN_H / 2, DESIGN_W, DESIGN_H);
        bgG.fill();

        this.lblTop = this.makeLabel(root, 'Top', 0, 500, 34);
        this.lblInfo = this.makeLabel(root, 'Info', 0, 340, 26, 600);
        this.lblInfo.string = [
            txt('work.mini.smithy.howto'),
            txt('work.mini.smithy.pay', LIFE_WORK.gold.flop, LIFE_WORK.gold.ok, LIFE_WORK.gold.great),
        ].join('\n');

        const barNode = new Node('Bar');
        barNode.layer = root.layer;
        barNode.addComponent(UITransform).setContentSize(DESIGN_W, DESIGN_H);
        barNode.addComponent(Graphics);
        root.addChild(barNode);
        this.g = barNode.getComponent(Graphics)!;

        this.lblResult = this.makeLabel(root, 'Result', 0, -200, 34);
        this.makeButton(root, txt('work.mini.smithy.hit'), 0, -380, () => this.onHit());
        this.makeButton(root, txt('life.shop_game.leave'), 0, -540, () => this.onLeave());
        this.draw();
    }

    private makeLabel(parent: Node, name: string, x: number, y: number, size: number, width = 640): Label {
        const n = new Node(name);
        n.layer = parent.layer;
        n.addComponent(UITransform).setContentSize(width, size * 3);
        const lbl = n.addComponent(Label);
        lbl.fontSize = size;
        lbl.lineHeight = Math.round(size * 1.3);
        lbl.overflow = Label.Overflow.RESIZE_HEIGHT;
        n.setPosition(x, y, 0);
        parent.addChild(n);
        return lbl;
    }

    private makeButton(parent: Node, label: string, x: number, y: number, onClick: () => void): void {
        const n = new Node('Btn');
        n.layer = parent.layer;
        n.addComponent(UITransform).setContentSize(360, 110);
        const bg = n.addComponent(Graphics);
        bg.fillColor = new Color(160, 80, 40, 255);
        bg.roundRect(-180, -55, 360, 110, 16);
        bg.fill();
        const tl = new Node('Text');
        tl.layer = parent.layer;
        tl.addComponent(UITransform).setContentSize(340, 90);
        const lbl = tl.addComponent(Label);
        lbl.string = label;
        lbl.fontSize = 40;
        n.addChild(tl);
        n.setPosition(x, y, 0);
        n.on(Node.EventType.TOUCH_START, onClick, this);
        parent.addChild(n);
    }

    update(dt: number): void {
        if (this.phase !== 'play') return;
        this.elapsedMs += dt * 1000;
        tickSmithy(this.run, this.elapsedMs);
        this.draw();
        if (this.run.endMs !== null) this.finish(smithyGrade(this.run.score));
    }

    private onHit(): void {
        if (this.phase !== 'play') return;
        swingSmithy(this.run, this.elapsedMs);
        this.draw();
        if (this.run.endMs !== null) this.finish(smithyGrade(this.run.score));
    }

    private onLeave(): void {
        if (this.phase !== 'play') return;
        this.phase = 'closed';
        this.onDone(null);
        this.root.destroy();
    }

    private finish(grade: WorkMiniGrade): void {
        if (this.phase !== 'play') return;
        this.phase = 'result';
        const gold = LIFE_WORK.gold[GRADE_GOLD_KEY[grade]];
        this.lblResult.string = `${txt(`work.mini.smithy.result.${grade}`)}\n${txt('work.mini.smithy.reward', gold)}`;
        this.scheduleOnce(() => {
            if (this.phase !== 'result') return;
            this.phase = 'closed';
            this.onDone({ grade });
            this.root.destroy();
        }, RESULT_HOLD_SEC);
    }

    private draw(): void {
        const left = Math.max(0, Math.ceil((SMITHY_RULES.timeLimitMs - this.elapsedMs) / 1000));
        const shown = Math.min(this.run.struck + 1, SMITHY_RULES.strikes);
        this.lblTop.string = txt('work.mini.smithy.title') + '\n' +
            txt('work.mini.smithy.progress', shown, SMITHY_RULES.strikes, left);

        const g = this.g;
        g.clear();
        const barY = -120;
        // 底條
        g.fillColor = new Color(70, 60, 50, 255);
        g.rect(-BAR_W / 2, barY - BAR_H / 2, BAR_W, BAR_H);
        g.fill();
        if (this.run.endMs === null && this.run.struck < SMITHY_RULES.strikes) {
            const c = this.run.centers[this.run.struck];
            const x = (c - 0.5) * BAR_W;
            const good = SMITHY_RULES.goodHalf * BAR_W;
            const perfect = SMITHY_RULES.perfectHalf * BAR_W;
            g.fillColor = new Color(200, 170, 80, 255);
            g.rect(x - good, barY - BAR_H / 2, good * 2, BAR_H);
            g.fill();
            g.fillColor = new Color(80, 200, 110, 255);
            g.rect(x - perfect, barY - BAR_H / 2, perfect * 2, BAR_H);
            g.fill();
        }
        // 火星標記
        const mx = (markerAt(this.elapsedMs) - 0.5) * BAR_W;
        g.fillColor = new Color(255, 120, 40, 255);
        g.rect(mx - 4, barY - BAR_H / 2 - 12, 8, BAR_H + 24);
        g.fill();
    }
}

/**
 * 打開打工小遊戲。目前只支援鐵匠（shopId = mkt_smithy），其他店直接 onDone(null)。
 * host 是要掛畫面的節點；畫面會加在 host 底下，結束或離開後自行銷毀。
 */
export function openWorkMiniGame(host: Node, opts: WorkMiniGameOpts, onDone: WorkMiniGameDone): void {
    if (opts.shopId !== SMITHY_SHOP) {
        onDone(null);
        return;
    }
    const root = new Node('WorkMiniGame');
    root.layer = host.layer;
    host.addChild(root);
    const view = root.addComponent(WorkMiniGameView);
    view.setup(root, opts, onDone);
}
