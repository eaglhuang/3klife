// @spec-source → 騎術系統與馬廄規格書 §3、§4.1；PROG-2-11944
/**
 * LifeHorseEventPanel — 馬市「名駒事件」面板（Cocos 畫面端）
 *
 * 流程與判定在 ui/life/LifeHorseEventModel.ts（純邏輯）；這裡只畫：馬名、目前步驟文字、
 * 「前進」鈕（每按一次推進一步，最後一步擲收服）、結果與關閉。無線索時顯示引導文字。
 * 版面用父節點寬高比例；文字走 i18n（HORSE.* 與 life.horse.*）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import horseJson from '../../../../resources/data/riding/famous-horses.json';
import { parseFamousHorseData } from '../../../core/systems/riding/FamousHorseEvents';
import type { FamousHorseDef, HorseEventTrigger } from '../../../core/systems/riding/FamousHorseEvents';
import { allHorseFacts, beginHorseQuest, stepHorseQuest } from '../LifeHorseEventModel';
import type { HorseQuestState } from '../LifeHorseEventModel';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const { ccclass } = _decorator;

export interface HorsePanelOptions {
    t: Translate;
    onClose: () => void;
    /** 目前武將中最高的騎術等級 */
    riderTier: number;
    /** 已達成的事件事實；沒有就沒有線索 */
    facts: readonly HorseEventTrigger[];
    /** QA 強制觸發（?horseQa=1）：所有名駒事實視為已達成、騎術視為神駒 */
    force?: boolean;
}

@ccclass('LifeHorseEventPanel')
export class LifeHorseEventPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private state!: HorseQuestState;
    private titleLb!: Label;
    private bodyLb!: Label;
    private subLb!: Label;
    private loreLb!: Label;
    private actBtn!: Node;
    private actLb!: Label;

    public open(opts: HorsePanelOptions): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        const data = parseFamousHorseData(horseJson);
        const facts = opts.force ? allHorseFacts(data) : opts.facts;
        const tier = opts.force ? 3 : opts.riderTier;
        this.state = beginHorseQuest(data, facts, tier, new Set());
        this.build();
        this.render();
    }

    private build(): void {
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 1280;
        const H = ui?.height ?? 720;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const cw = Math.min(W * 0.7, 640);
        const ch = Math.min(H * 0.9, 520);
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        const line = (name: string, size: number, color: Color, fy: number, fh: number): Label => {
            const lb = makeLabel(card, name, size, color, 'center');
            lb.enableWrapText = true;
            placeBox(lb.node, cw * 0.05, ch * fy, cw * 0.9, ch * fh);
            fitLabel(lb, cw * 0.9, ch * fh);
            return lb;
        };
        this.titleLb = line('Title', 26, C_GOLD, 0.88, 0.1);
        this.bodyLb = line('Body', 20, C_TEXT, 0.62, 0.2);
        this.subLb = line('Sub', 18, C_SUB, 0.54, 0.07);
        this.loreLb = line('Lore', 17, C_SUB, 0.3, 0.22);
        const bw = cw * 0.3;
        const bh = ch * 0.14;
        this.actBtn = makeBox(card, 'Act', C_BTN);
        placeBox(this.actBtn, (cw - bw) / 2, ch * 0.16, bw, bh);
        this.actLb = makeLabel(this.actBtn, 'Text', 22, C_TEXT);
        fitLabel(this.actLb, bw, bh);
        this.actBtn.on(Node.EventType.TOUCH_END, () => { this.state = stepHorseQuest(this.state, Math.random); this.render(); });
        const close = makeBox(card, 'Close', C_CLOSE);
        placeBox(close, (cw - bw) / 2, ch * 0.02, bw, bh);
        const cl = makeLabel(close, 'Text', 20, C_TEXT);
        fitLabel(cl, bw, bh);
        cl.string = this.t('life.horse.close');
        close.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
    }

    private render(): void {
        const s = this.state;
        this.actBtn.active = s.status === 'running';
        if (s.status === 'none' || !s.horse) {
            this.titleLb.string = this.t('life.horse.title');
            this.bodyLb.string = this.t(s.reason ? 'life.horse.tier_low' : 'life.horse.no_clue');
            this.subLb.string = '';
            this.loreLb.string = '';
            return;
        }
        this.titleLb.string = this.t(s.horse.nameKey);
        this.loreLb.string = this.loreText(s.horse);
        if (s.status === 'running' && s.step) {
            this.bodyLb.string = this.t(s.step.textKey);
            this.subLb.string = this.t(`life.horse.kind.${s.step.kind}`);
            this.actLb.string = this.t(s.step.kind === 'capture' ? 'life.horse.capture' : 'life.horse.go');
        } else {
            this.bodyLb.string = this.t(s.status === 'captured' ? 'life.horse.captured' : 'life.horse.failed', this.t(s.horse.nameKey));
            this.subLb.string = '';
        }
    }

    /** 傳說文字；資料未補（或 i18n 沒有此 key，t 原樣回傳）時回空字串 */
    private loreText(horse: FamousHorseDef): string {
        if (!horse.loreKey) return '';
        const text = this.t(horse.loreKey);
        return text === horse.loreKey ? '' : text;
    }
}
