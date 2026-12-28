// @spec-source → 生活圈地點偶遇（PROG-2-10822）
/**
 * LifeEncounterPanel — 地點偶遇面板（Cocos 畫面端）
 *
 * 狀態與次數全在 ui/life/LifeEncounterModel.ts（純邏輯）。這裡只負責：
 *  - 一頁：台詞＋最多 3 個選項＋回應文字＋關閉鈕；節點一次建好，之後只改文字與顯示；
 *  - 版面以父節點相對位置定位（不寫死螢幕像素）；
 *  - 文字走 i18n（t 由外部注入）；武將名由外部 nameOf 查表；
 *  - 結算結果交給 onOutcome，好感與銀兩由呼叫端套用（這裡不碰友誼服務或錢包）。
 * 掛載點：尚未接進 LifeProtoScene（該檔被別張卡鎖住），接線見 PR 說明。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import encounterJson from '../../../../resources/data/life-encounter-events.json';
import {
    LifeEncounterModel, fillEncounterName, validateEncounterData,
} from '../LifeEncounterModel';
import type { EncounterData, EncounterOutcome, EncounterView } from '../LifeEncounterModel';
import { PHONE_MIN_FONT, fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';
import type { EncounterSettleResult } from '../../../core/life/LifeEncounterSettlement';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(60, 64, 76, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const ENCOUNTER_DATA = encounterJson as unknown as EncounterData;

const PANEL_W = 720;
const PANEL_H = 580; // 台詞、回應、提示、三個選項、離開鈕由上往下排得下
const BTN_H = 64;
const BTN_GAP = 16;
const MAX_CHOICES = 3;

const { ccclass } = _decorator;

@ccclass('LifeEncounterPanel')
export class LifeEncounterPanel extends Component {
    private t: Translate = (k) => k;
    private nameOf: (generalId: string) => string = (id) => id;
    private onOutcome: (outcome: EncounterOutcome) => void = () => undefined;
    private onClose: () => void = () => undefined;
    private model: LifeEncounterModel = new LifeEncounterModel(ENCOUNTER_DATA);
    private view: EncounterView | null = null;

    private lineLb!: Label;
    private replyLb!: Label;
    private hintLb!: Label;
    private choiceBtns: Node[] = [];
    private choiceLbs: Label[] = [];
    private closeLb!: Label;

    /** 節點一次建好；之後只改文字與顯示。 */
    public build(parent: Node, opts: {
        t: Translate;
        nameOf: (generalId: string) => string;
        onOutcome: (outcome: EncounterOutcome) => void;
        onClose: () => void;
        model?: LifeEncounterModel;
    }): void {
        this.t = opts.t;
        this.nameOf = opts.nameOf;
        this.onOutcome = opts.onOutcome;
        this.onClose = opts.onClose;
        if (opts.model) this.model = opts.model;

        const root = newUiNode('LifeEncounterPanelRoot', parent);
        const pui = parent.getComponent(UITransform)!;
        placeBox(root, pui.width * (0.5 - pui.anchorX) - PANEL_W / 2, pui.height * (0.5 - pui.anchorY) - PANEL_H / 2, PANEL_W, PANEL_H);

        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        placeBox(scrim, PANEL_W / 2 - 2000, PANEL_H / 2 - 2000, 4000, 4000);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const panel = makeBox(root, 'Panel', C_PANEL);
        placeBox(panel, 0, 0, PANEL_W, PANEL_H);

        this.lineLb = this.addText(panel, 'Line', 30, 452, PANEL_W - 60, 110, 26, C_TEXT);
        this.replyLb = this.addText(panel, 'Reply', 30, 374, PANEL_W - 60, 70, 22, C_SUB);
        this.hintLb = this.addText(panel, 'Hint', 30, 328, PANEL_W - 60, 40, 20, C_GOLD);

        for (let i = 0; i < MAX_CHOICES; i++) {
            const btn = makeBox(panel, `Choice${i}`, C_BTN);
            const y = 256 - i * (BTN_H + BTN_GAP);
            placeBox(btn, 40, y, PANEL_W - 80, BTN_H);
            const lb = makeLabel(btn, 'Text', PHONE_MIN_FONT, C_TEXT);
            fitLabel(lb, PANEL_W - 80, BTN_H, 16);
            btn.active = false;
            btn.on(Node.EventType.TOUCH_END, () => this.pick(i));
            this.choiceBtns.push(btn);
            this.choiceLbs.push(lb);
        }

        const closeBtn = makeBox(panel, 'Close', C_CLOSE);
        placeBox(closeBtn, (PANEL_W - 200) / 2, 20, 200, 56);
        this.closeLb = makeLabel(closeBtn, 'Text', PHONE_MIN_FONT, C_TEXT);
        fitLabel(this.closeLb, 200, 56, 12);
        this.closeLb.string = this.t('life.encounter.close');
        closeBtn.on(Node.EventType.TOUCH_END, () => this.onClose());

        root.active = false;
        this.node.addChild(root);
    }

    /** 進入地點時呼叫：抽人、顯示台詞與選項；被擋（已用完或有待選）就顯示提示。 */
    public open(sceneId: string, rng: () => number = Math.random): boolean {
        const blocked = this.model.blockedReason(sceneId);
        const root = this.node.getChildByName('LifeEncounterPanelRoot');
        if (!root) return false;
        root.active = true;
        // 上次開了沒選就關掉：把那一位的選項再擺出來，否則之後哪裡都遇不到人
        if (blocked === 'pending') {
            const resumed = this.pendingView();
            if (resumed) return this.present(resumed);
        }
        if (blocked !== null) {
            this.showBlocked(blocked);
            return false;
        }
        const view = this.model.encounter(sceneId, rng);
        return view ? this.present(view) : false;
    }

    private pendingView(): EncounterView | null {
        const pending = this.model.serialize().pending;
        const loc = pending ? ENCOUNTER_DATA.locations.find((l) => l.sceneId === pending.sceneId) : undefined;
        if (!pending || !loc) return null;
        return { sceneId: pending.sceneId, generalId: pending.generalId, line: loc.line, choices: loc.choices.map((c) => ({ id: c.id, label: c.label })) };
    }

    private present(view: EncounterView): boolean {
        this.view = view;
        const name = this.nameOf(this.view.generalId);
        this.lineLb.string = fillEncounterName(this.view.line, name);
        this.replyLb.string = '';
        this.hintLb.string = '';
        this.view.choices.forEach((c, i) => {
            if (i >= MAX_CHOICES) return;
            this.choiceLbs[i].string = c.label;
            this.choiceBtns[i].active = true;
            setBoxColor(this.choiceBtns[i], C_BTN);
        });
        for (let i = this.view.choices.length; i < MAX_CHOICES; i++) this.choiceBtns[i].active = false;
        return true;
    }

    /** 點了第 i 個選項：結算、顯示回應、把效果交給呼叫端。 */
    public pick(index: number): void {
        if (!this.view) return;
        const choice = this.view.choices[index];
        if (!choice) return;
        const outcome = this.model.choose(choice.id);
        if (!outcome) return;
        this.view = null;
        const name = this.nameOf(outcome.generalId);
        this.replyLb.string = fillEncounterName(outcome.reply, name);
        this.hintLb.string = this.effectText(outcome);
        for (let i = 0; i < MAX_CHOICES; i++) setBoxColor(this.choiceBtns[i], C_BTN_OFF);
        this.onOutcome(outcome);
    }

    public get encounterModel(): LifeEncounterModel { return this.model; }

    /** 改用權威端的偶遇模型（季內次數與待選狀態都在 GameSession.lifeEncounterModel）。 */
    public useModel(model: LifeEncounterModel): void { this.model = model; }

    /** 結算回傳後顯示：銀兩不夠時整件未生效，提示換成未生效字樣（成功不覆蓋好感／銀兩提示）。 */
    public showSettle(result: EncounterSettleResult, notAppliedText: string): void {
        if (result.ok) return;
        this.hintLb.string = notAppliedText;
    }

    private showBlocked(reason: 'unknown' | 'exhausted' | 'pending'): void {
        this.lineLb.string = this.t(
            reason === 'exhausted' ? 'life.encounter.exhausted' : reason === 'pending' ? 'life.encounter.pending' : 'life.encounter.none',
        );
        this.replyLb.string = '';
        this.hintLb.string = '';
        for (const btn of this.choiceBtns) btn.active = false;
    }

    private effectText(o: EncounterOutcome): string {
        const parts: string[] = [];
        const f = o.effect.friendship ?? 0;
        const s = o.effect.silver ?? 0;
        if (f !== 0) parts.push(this.t('life.encounter.friendship', f > 0 ? `+${f}` : `${f}`));
        if (s !== 0) parts.push(this.t('life.encounter.silver', s > 0 ? `+${s}` : `${s}`));
        return parts.join('　');
    }

    private addText(parent: Node, name: string, x: number, y: number, w: number, h: number, size: number, color: Color): Label {
        const n = newUiNode(name, parent);
        placeBox(n, x, y, w, h);
        const lb = makeLabel(n, 'Text', size, color, 'center');
        fitLabel(lb, w, h, 8);
        lb.string = '';
        return lb;
    }
}

/** 測試與接線用：確認資料合法（不含 sceneId 登記檢查，那在測試做）。 */
export function encounterDataErrors(): string[] {
    return validateEncounterData(ENCOUNTER_DATA);
}
