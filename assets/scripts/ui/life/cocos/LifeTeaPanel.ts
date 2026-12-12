// @spec-source → 新手開場規格書 §19（泡茶）；PROG-2-11908
/**
 * LifeTeaPanel — 茶館「泡茶」小玩法面板（Cocos 畫面端）
 *
 * 步驟狀態與判定在 ui/life/LifeTeaPanelModel.ts 與 core/systems/life/TeaBrewing.ts（純邏輯）；
 * 這裡只畫：三顆茶葉鈕 → 水溫跳動「停」鈕 → 浸泡秒數「出茶」鈕 → 結果。
 * 版面以父節點寬高比例定位；文字全走 i18n（TEABREW.* 與 life.tea.*）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import teaJson from '../../../../resources/data/life/tea-brewing.json';
import type { TeaBrewConfig } from '../../../core/systems/life/TeaBrewing';
import { currentWaterTemp, pickTeaLeaf, serveTea, startTea, stopTeaWater } from '../LifeTeaPanelModel';
import type { TeaPanelState } from '../LifeTeaPanelModel';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const CFG = teaJson as unknown as TeaBrewConfig & { titleKey: string; stepKeys: Record<'leaf' | 'water' | 'steep', { titleKey: string; hintKey: string }> };
/** 本次執行已泡過茶（新手保底只在第一杯；正式存檔待泡茶技能 id 進目錄後走共通 API） */
let brewedThisRun = false;
const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const { ccclass } = _decorator;

@ccclass('LifeTeaPanel')
export class LifeTeaPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private state!: TeaPanelState;
    private readonly leafBtns: Node[] = [];
    private actBtn!: Node;
    private actLb!: Label;
    private titleLb!: Label;
    private wantLb!: Label;
    private hintLb!: Label;
    private liveLb!: Label;
    private resultLb!: Label;
    private nowMs = 0;

    public open(opts: { t: Translate; onClose: () => void }): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.build();
        this.restart();
    }

    private build(): void {
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 1280;
        const H = ui?.height ?? 720;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const cw = Math.min(W * 0.7, 640);
        const ch = Math.min(H * 0.8, 420);
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        const line = (name: string, size: number, color: Color, fy: number, fh: number): Label => {
            const lb = makeLabel(card, name, size, color, 'center');
            placeBox(lb.node, cw * 0.04, ch * fy, cw * 0.92, ch * fh);
            fitLabel(lb, cw * 0.92, ch * fh);
            return lb;
        };
        this.titleLb = line('Title', 26, C_TEXT, 0.88, 0.1);
        this.wantLb = line('Want', 20, C_GOLD, 0.78, 0.08);
        this.hintLb = line('Hint', 18, C_SUB, 0.68, 0.08);
        this.liveLb = line('Live', 30, C_TEXT, 0.5, 0.14);
        this.resultLb = line('Result', 22, C_GOLD, 0.5, 0.14);
        const bw = cw * 0.26;
        const bh = ch * 0.16;
        CFG.leaves.forEach((leaf, i) => {
            const b = makeBox(card, `Leaf_${leaf.id}`, C_BTN);
            placeBox(b, cw * 0.06 + i * (bw + cw * 0.04), ch * 0.34, bw, bh);
            const lb = makeLabel(b, 'Text', 20, C_TEXT);
            fitLabel(lb, bw, bh);
            lb.string = this.t(leaf.nameKey);
            b.on(Node.EventType.TOUCH_END, () => this.apply(pickTeaLeaf(CFG, this.state, leaf.id, this.nowMs)));
            this.leafBtns.push(b);
        });
        this.actBtn = makeBox(card, 'Act', C_BTN);
        placeBox(this.actBtn, (cw - bw) / 2, ch * 0.34, bw, bh);
        this.actLb = makeLabel(this.actBtn, 'Text', 22, C_TEXT);
        fitLabel(this.actLb, bw, bh);
        this.actBtn.on(Node.EventType.TOUCH_END, () => this.onAct());
        const close = makeBox(card, 'Close', C_CLOSE);
        placeBox(close, (cw - bw) / 2, ch * 0.08, bw, bh);
        const cl = makeLabel(close, 'Text', 20, C_TEXT);
        fitLabel(cl, bw, bh);
        cl.string = this.t('life.tea.close');
        close.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
    }

    private isFirstBrew(): boolean {
        return !brewedThisRun;
    }

    private restart(): void {
        this.apply(startTea(CFG, Math.random, this.isFirstBrew()));
    }

    private onAct(): void {
        const s = this.state;
        if (s.step === 'water') this.apply(stopTeaWater(CFG, s, this.nowMs));
        else if (s.step === 'steep') {
            this.apply(serveTea(CFG, s, this.nowMs));
            brewedThisRun = true;
        } else if (s.step === 'result') this.restart();
    }

    private apply(s: TeaPanelState): void {
        this.state = s;
        const step = s.step;
        this.titleLb.string = this.t(CFG.titleKey);
        this.wantLb.string = this.t('life.tea.want', this.t(`life.tea.taste.${s.wantTaste}`));
        for (const b of this.leafBtns) b.active = step === 'leaf';
        this.actBtn.active = step !== 'leaf';
        this.liveLb.node.active = step === 'water' || step === 'steep';
        this.resultLb.node.active = step === 'result';
        if (step === 'result') {
            const o = s.outcome!;
            this.hintLb.string = this.t(`life.tea.rating.${o.rating}`);
            this.resultLb.string = this.t(o.reward.msgKey);
            this.actLb.string = this.t('life.tea.again');
        } else if (step === 'leaf') {
            this.hintLb.string = this.t(CFG.stepKeys.leaf.hintKey);
        } else {
            this.hintLb.string = this.t(CFG.stepKeys[step].hintKey);
            this.actLb.string = this.t(step === 'water' ? 'life.tea.stop' : 'life.tea.serve');
        }
    }

    public update(dt: number): void {
        this.nowMs += dt * 1000;
        const s = this.state;
        if (!s) return;
        if (s.step === 'water') this.liveLb.string = this.t('life.tea.temp', String(Math.round(currentWaterTemp(CFG, s, this.nowMs))));
        else if (s.step === 'steep') this.liveLb.string = this.t('life.tea.steeping', ((this.nowMs - s.steepStartMs) / 1000).toFixed(1));
    }
}
