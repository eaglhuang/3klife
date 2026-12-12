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
import type { TeaBrewConfig, TeaRating } from '../../../core/systems/life/TeaBrewing';
import { currentWaterTemp, pickTeaLeaf, serveTea, startTea, stopTeaWater } from '../LifeTeaPanelModel';
import type { TeaPanelState } from '../LifeTeaPanelModel';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const CFG = teaJson as unknown as TeaBrewConfig & { titleKey: string; stepKeys: Record<'leaf' | 'water' | 'steep', { titleKey: string; hintKey: string }> };
/** 在場可請喝茶的武將（由呼叫端在開面板時列出，最多顯示三位） */
export interface TeaGuest { id: string; name: string }
export interface LifeTeaPanelOpts {
    t: Translate;
    onClose: () => void;
    /** 存檔記錄的泡茶次數為 0 時才給新手保底（PROG-2-11993 起改由存檔決定） */
    isFirstBrew: boolean;
    guests: TeaGuest[];
    /** 出茶結算時呼叫一次，由呼叫端寫進存檔 */
    onBrewed: () => void;
    /** 請武將喝茶：回傳反應台詞（呼叫端負責加好感與取句） */
    onInvite: (guestId: string, rating: TeaRating) => Promise<string>;
}
const GUEST_MAX = 3;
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
    private opts!: LifeTeaPanelOpts;
    private state!: TeaPanelState;
    private isFirst = false;
    private invited = false;
    private inviteLine: string | null = null;
    private invitedName = '';
    private cw = 0;
    private ch = 0;
    private readonly leafBtns: Node[] = [];
    private readonly guestBtns: Node[] = [];
    private readonly guestLbs: Label[] = [];
    private actBtn!: Node;
    private closeBtn!: Node;
    private actLb!: Label;
    private titleLb!: Label;
    private wantLb!: Label;
    private hintLb!: Label;
    private liveLb!: Label;
    private resultLb!: Label;
    private nowMs = 0;
    private guests: TeaGuest[] = [];

    public open(opts: LifeTeaPanelOpts): void {
        this.opts = opts;
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.isFirst = opts.isFirstBrew;
        this.guests = opts.guests.slice(0, GUEST_MAX);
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
        this.cw = cw;
        this.ch = ch;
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
        for (let i = 0; i < GUEST_MAX; i++) {
            const b = makeBox(card, `Guest_${i}`, C_BTN);
            placeBox(b, cw * 0.06 + i * (bw + cw * 0.04), ch * 0.34, bw, bh);
            const lb = makeLabel(b, 'Text', 20, C_TEXT);
            fitLabel(lb, bw, bh);
            b.on(Node.EventType.TOUCH_END, () => this.onInvite(i));
            this.guestBtns.push(b);
            this.guestLbs.push(lb);
        }
        this.actBtn = makeBox(card, 'Act', C_BTN);
        this.actLb = makeLabel(this.actBtn, 'Text', 22, C_TEXT);
        fitLabel(this.actLb, bw, bh);
        this.actBtn.on(Node.EventType.TOUCH_END, () => this.onAct());
        this.closeBtn = makeBox(card, 'Close', C_CLOSE);
        const cl = makeLabel(this.closeBtn, 'Text', 20, C_TEXT);
        fitLabel(cl, bw, bh);
        cl.string = this.t('life.tea.close');
        this.closeBtn.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
        this.layoutActions(false);
    }

    /** 動作鈕排版：進行中＝「停／出茶」在中間；結果＝「再泡一杯」在左、「離開」在右（請喝茶占中間列） */
    private layoutActions(result: boolean): void {
        const cw = this.cw;
        const ch = this.ch;
        const bw = cw * 0.26;
        const bh = ch * 0.16;
        if (result) {
            placeBox(this.actBtn, cw * 0.06, ch * 0.08, bw, bh);
            placeBox(this.closeBtn, cw - cw * 0.06 - bw, ch * 0.08, bw, bh);
        } else {
            placeBox(this.actBtn, (cw - bw) / 2, ch * 0.34, bw, bh);
            placeBox(this.closeBtn, (cw - bw) / 2, ch * 0.08, bw, bh);
        }
    }

    private restart(): void {
        this.invited = false;
        this.inviteLine = null;
        this.apply(startTea(CFG, Math.random, this.isFirst));
    }

    private onAct(): void {
        const s = this.state;
        if (s.step === 'water') this.apply(stopTeaWater(CFG, s, this.nowMs));
        else if (s.step === 'steep') {
            this.apply(serveTea(CFG, s, this.nowMs));
            // 新手保底只給第一杯：出茶後本次開啟期間不再保底，並把泡茶次數寫進存檔
            this.isFirst = false;
            this.opts.onBrewed();
        } else if (s.step === 'result') this.restart();
    }

    /** 請第 i 位在場武將喝茶；每杯茶只請一次 */
    private onInvite(i: number): void {
        const guest = this.guests[i];
        const s = this.state;
        if (!guest || this.invited || s.step !== 'result' || !s.outcome) return;
        this.invited = true;
        this.invitedName = guest.name;
        this.inviteLine = null;
        this.apply(s);
        this.opts.onInvite(guest.id, s.outcome.rating).then((line) => {
            if (!this.node.isValid || this.state !== s) return;
            this.inviteLine = line;
            this.apply(s);
        }).catch(() => {
            if (!this.node.isValid || this.state !== s) return;
            this.inviteLine = this.t('life.tea.invite.failed');
            this.apply(s);
        });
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
        const result = step === 'result';
        this.layoutActions(result);
        // 請喝茶鈕：結果頁才出現，最多三位在場武將；請過一位後隱藏
        this.guestBtns.forEach((b, i) => {
            b.active = result && !this.invited && i < this.guests.length;
            if (b.active) this.guestLbs[i].string = this.guests[i].name;
        });
        if (result) {
            const o = s.outcome!;
            this.resultLb.string = this.t(o.reward.msgKey);
            this.actLb.string = this.t('life.tea.again');
            if (this.invited) {
                this.wantLb.string = this.t('life.tea.invite.done', this.invitedName);
                this.hintLb.string = this.inviteLine ?? this.t('life.tea.invite.wait');
            } else {
                this.wantLb.string = this.t(this.guests.length > 0 ? 'life.tea.invite.prompt' : 'life.tea.invite.none');
                this.hintLb.string = this.t(`life.tea.rating.${o.rating}`);
            }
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
