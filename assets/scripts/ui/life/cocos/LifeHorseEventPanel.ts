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
import type { HorseEventTrigger } from '../../../core/systems/riding/FamousHorseEvents';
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
    /** 馬廄已擁有的名駒 id：不再開出來 */
    owned?: ReadonlySet<string>;
    /** 收服成功時回傳馬 id（由呼叫端寫入馬廄存檔） */
    onCaptured?: (horseId: string) => void;
}

@ccclass('LifeHorseEventPanel')
export class LifeHorseEventPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private onCaptured: (horseId: string) => void = () => undefined;
    private state!: HorseQuestState;
    private titleLb!: Label;
    private bodyLb!: Label;
    private subLb!: Label;
    private actBtn!: Node;
    private actLb!: Label;

    public open(opts: HorsePanelOptions): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.onCaptured = opts.onCaptured ?? (() => undefined);
        const data = parseFamousHorseData(horseJson);
        const facts = opts.force ? allHorseFacts(data) : opts.facts;
        const tier = opts.force ? 3 : opts.riderTier;
        this.state = beginHorseQuest(data, facts, tier, new Set(opts.owned ?? []));
        this.build();
        this.render();
    }

    /** 缺譯時退回中文（四語系由翻譯管理員補；{0} 代入參數） */
    private tt(key: string, zh: string, ...args: string[]): string {
        const v = this.t(key, ...args);
        return v === key ? args.reduce((acc, a, i) => acc.split(`{${i}}`).join(a), zh) : v;
    }

    private build(): void {
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 1280;
        const H = ui?.height ?? 720;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        // 場景尺寸可能是 1920×1080：版面與字級依高度等比放大
        const k = Math.max(1, H / 720);
        const cw = Math.min(W * 0.7, 640 * k);
        const ch = Math.min(H * 0.8, 400 * k);
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        const line = (name: string, size: number, color: Color, fy: number, fh: number): Label => {
            const lb = makeLabel(card, name, Math.round(size * k), color, 'center');
            lb.enableWrapText = true;
            placeBox(lb.node, cw * 0.05, ch * fy, cw * 0.9, ch * fh);
            return lb;
        };
        this.titleLb = line('Title', 26, C_GOLD, 0.84, 0.12);
        this.bodyLb = line('Body', 20, C_TEXT, 0.5, 0.3);
        this.subLb = line('Sub', 18, C_SUB, 0.38, 0.1);
        const bw = cw * 0.3;
        const bh = ch * 0.16;
        this.actBtn = makeBox(card, 'Act', C_BTN);
        placeBox(this.actBtn, (cw - bw) / 2, ch * 0.2, bw, bh);
        this.actLb = makeLabel(this.actBtn, 'Text', Math.round(22 * k), C_TEXT);
        fitLabel(this.actLb, bw, bh);
        this.actBtn.on(Node.EventType.TOUCH_END, () => {
            this.state = stepHorseQuest(this.state, Math.random);
            if (this.state.status === 'captured' && this.state.horse) this.onCaptured(this.state.horse.id);
            this.render();
        });
        const close = makeBox(card, 'Close', C_CLOSE);
        placeBox(close, (cw - bw) / 2, ch * 0.03, bw, bh);
        const cl = makeLabel(close, 'Text', Math.round(20 * k), C_TEXT);
        fitLabel(cl, bw, bh);
        cl.string = this.tt('life.horse.close', '離開');
        close.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
    }

    private render(): void {
        const s = this.state;
        this.actBtn.active = s.status === 'running';
        if (s.status === 'none' || !s.horse) {
            this.titleLb.string = this.tt('life.horse.title', '馬市');
            this.bodyLb.string = (s.reason ? this.tt('life.horse.tier_low', '你的騎術還不夠，名駒不會讓你靠近。先練騎術吧。') : this.tt('life.horse.no_clue', '馬販說：名駒不賣，要憑本事。先打聽哪裡有名駒的消息吧。'));
            this.subLb.string = '';
            return;
        }
        this.titleLb.string = this.tt(s.horse.nameKey, s.horse.name);
        if (s.status === 'running' && s.step) {
            this.bodyLb.string = this.tt(s.step.textKey, s.step.note ?? '');
            this.subLb.string = this.tt(`life.horse.kind.${s.step.kind}`, ({ scout: '打聽', trial: '試煉', capture: '收服' } as Record<string, string>)[s.step.kind] ?? '');
            this.actLb.string = (s.step.kind === 'capture' ? this.tt('life.horse.capture', '套韁繩') : this.tt('life.horse.go', '前進'));
        } else {
            this.bodyLb.string = this.tt(s.status === 'captured' ? 'life.horse.captured' : 'life.horse.failed', s.status === 'captured' ? '收服了{0}！牠願意跟你走。' : '{0}掙脫跑遠了，下次再來。', this.tt(s.horse.nameKey, s.horse.name));
            this.subLb.string = '';
        }
    }
}
