// @spec-source → 騎術系統與馬廄規格書 §5、§4；PROG-2-11944
/**
 * LifeStablePanel — 生活圈「馬廄」小面板（唯讀）
 *
 * 列出存檔 stable 裡已收服的名駒（依收服順序）；沒有就顯示空馬廄引導。
 * 清單本身由 core/systems/riding/HorseStable 算好，這裡只畫。版面用父節點寬高比例；文字走 i18n（life.stable.* 與 HORSE.*）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import horseJson from '../../../../resources/data/riding/famous-horses.json';
import { parseFamousHorseData } from '../../../core/systems/riding/FamousHorseEvents';
import { stableFamousHorses } from '../../../core/systems/riding/HorseStable';
import type { StableSave } from '../../../core/systems/riding/HorseStable';
import { fitLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const { ccclass } = _decorator;

export interface StablePanelOptions {
    t: Translate;
    onClose: () => void;
    stable: StableSave;
}

@ccclass('LifeStablePanel')
export class LifeStablePanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private stable: StableSave = { famousHorseIds: [] };

    public open(opts: StablePanelOptions): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.stable = opts.stable;
        this.build();
    }

    /** 關閉（與「離開」鈕同一段邏輯） */
    public close(): void {
        if (this.node.isValid) this.node.destroy();
        this.onClose();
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
        const ch = Math.min(H * 0.8, 440 * k);
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const line = (name: string, size: number, color: Color, fy: number, fh: number): Label => {
            const lb = makeLabel(card, name, Math.round(size * k), color, 'center');
            lb.enableWrapText = true;
            placeBox(lb.node, cw * 0.05, ch * fy, cw * 0.9, ch * fh);
            return lb;
        };
        const data = parseFamousHorseData(horseJson);
        const horses = stableFamousHorses(this.stable, data);
        line('Title', 26, C_GOLD, 0.86, 0.1).string = this.tt('life.stable.title', '馬廄');
        line('Sub', 18, C_SUB, 0.78, 0.07).string = this.tt('life.stable.count', '已收服 {0} 匹名駒', String(horses.length));
        const body = line('Body', 22, C_TEXT, 0.22, 0.52);
        body.string = horses.length > 0
            ? horses.map((h) => `・${this.tt(h.nameKey, h.name)}`).join('\n')
            : this.tt('life.stable.empty', '馬廄還空著。到馬市打聽名駒的消息，收服了牠就會養在這裡。');

        const bw = cw * 0.3;
        const bh = ch * 0.1;
        const close = makeBox(card, 'Close', C_CLOSE);
        placeBox(close, (cw - bw) / 2, ch * 0.05, bw, bh);
        const cl = makeLabel(close, 'Text', Math.round(20 * k), C_TEXT);
        fitLabel(cl, bw, bh);
        cl.string = this.tt('life.stable.close', '離開');
        close.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
    }
}
