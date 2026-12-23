// @spec-source → 武將生活圈「市井大街每日小事件」（肉鴿式三選一）
/**
 * LifeStreetEventPanel — 每日街頭小事面板（Cocos 畫面端）
 *
 * 狀態與抽選全在 ui/life/LifeStreetEventModel.ts（純邏輯）。這裡只負責：
 *  - 進生活圈時依今天的日期抽一件（同一天不重抽）；已處理過就只顯示「明天再來」；
 *  - 一頁：台詞＋3 個選項＋回應＋效果說明＋離開鈕；節點一次建好，之後只改文字與顯示；
 *  - 版面以父節點相對位置定位（不寫死螢幕像素）；文字全走 i18n（t 由外部注入）；
 *  - 銀兩不夠的選項顯示灰色、說明「銀兩不足」，不能點（不會把當天標成已處理）。
 *  - 結算交給 onOutcome（銀兩、好感、技能經驗由呼叫端套用），applied=false 代表銀兩不夠、整件未生效，當天不存成已處理。
 * 存檔：狀態經注入的 store 寫入 GameSession 存檔（PROG-2-12016，不再用 localStorage）。
 */
import { _decorator, Color, Component, Label, Node, UITransform, view } from 'cc';
import streetEventJson from '../../../../resources/data/life-street-events.json';
import {
    LifeStreetEventModel, canAffordStreetEffect, dayKeyOf, emptyStreetEventState, streetPanelFitScale, validateStreetEventData,
} from '../LifeStreetEventModel';
import { StreetEventPicker } from '../LifeStreetEventApply';
import type { StreetEventApplyResult } from '../LifeStreetEventApply';
import type { StreetEventData, StreetEventOutcome, StreetEventState, StreetEventView } from '../LifeStreetEventModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(60, 64, 76, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const STREET_EVENT_DATA = streetEventJson as unknown as StreetEventData;

const PANEL_W = 720;
const PANEL_H = 580;
const BTN_H = 56;
const BTN_GAP = 14;
const CHOICE_COUNT = 3;

/** 每日一件的狀態存取（由呼叫端接到 GameSession 存檔） */
export interface StreetEventStore {
    load(): StreetEventState;
    save(state: StreetEventState): void;
}

export interface StreetEventOpenOpts {
    t: Translate;
    store: StreetEventStore | null;
    /** 目前銀兩餘額（用來決定哪些選項能點） */
    silverBalance: () => Promise<number>;
    nameOf: (generalId: string) => string;
    /** 結算：applied=false 代表銀兩不夠、整件未生效（當天不算處理，可重選）；skillApplied 決定要不要顯示技能經驗 */
    onOutcome: (outcome: StreetEventOutcome) => Promise<StreetEventApplyResult>;
    /** 預設用本地日期；測試或特殊情境可注入 */
    dayKey?: string;
}

const { ccclass } = _decorator;

/**
 * newUiNode 預設錨點在左下，子節點座標會從左下算起，整張卡會偏到螢幕中心的右上。
 * 這個面板的版面以中心為原點設計，所以節點錨點統一改成中心（0.5, 0.5）。
 */
function centerAnchor(n: Node): Node {
    n.getComponent(UITransform)?.setAnchorPoint(0.5, 0.5);
    return n;
}

@ccclass('LifeStreetEventPanel')
export class LifeStreetEventPanel extends Component {
    private t: Translate = (k) => k;
    private nameOf: (generalId: string) => string = (id) => id;
    private onOutcome: (outcome: StreetEventOutcome) => Promise<StreetEventApplyResult> = async () => ({ applied: true, friendshipApplied: true, skillApplied: true });
    /** 結算中：擋連點重複套用 */
    private readonly picker = new StreetEventPicker();
    private dayKey = '';
    private store: StreetEventStore | null = null;
    private silverBalanceOf: () => Promise<number> = async () => 0;
    /** 各選項目前是否可選（銀兩夠）；尚未查到餘額前一律不可選 */
    private affordable: boolean[] = [false, false, false];
    private model: LifeStreetEventModel = new LifeStreetEventModel(STREET_EVENT_DATA);
    private view: StreetEventView | null = null;

    private titleLb!: Label;
    private lineLb!: Label;
    private replyLb!: Label;
    private hintLb!: Label;
    private choiceBtns: Node[] = [];
    private choiceLbs: Label[] = [];

    /**
     * 開啟「今天的街頭小事」：抽件（或讀回今天已抽的那件）並顯示。
     * 資料不合法或沒有可用的存檔環境時回傳 null（不擋住生活圈其他功能）。
     */
    public static openToday(parent: Node, opts: StreetEventOpenOpts): LifeStreetEventPanel | null {
        if (validateStreetEventData(STREET_EVENT_DATA).length > 0) return null;
        const node = centerAnchor(newUiNode('LifeStreetEventPanel', parent));
        // 置中並縮到可視區內：離開鈕一定在畫面裡（PM 12/18 裁示）
        const vs = view.getVisibleSize();
        const pw = parent.getComponent(UITransform)?.width ?? 0;
        const ph = parent.getComponent(UITransform)?.height ?? 0;
        const fit = streetPanelFitScale(
            pw > 0 ? Math.min(pw, vs.width) : vs.width,
            ph > 0 ? Math.min(ph, vs.height) : vs.height,
            PANEL_W, PANEL_H,
        );
        node.setPosition(0, 0, 0);
        node.setScale(fit, fit, 1);
        const panel = node.addComponent(LifeStreetEventPanel);
        panel.build(node, opts);
        panel.showDay(opts.dayKey ?? dayKeyOf(new Date()));
        return panel;
    }

    /** 節點一次建好；之後只改文字與顯示。 */
    private build(root: Node, opts: StreetEventOpenOpts): void {
        this.t = opts.t;
        this.nameOf = opts.nameOf;
        this.onOutcome = opts.onOutcome;
        this.store = opts.store;
        this.silverBalanceOf = opts.silverBalance;
        this.model = new LifeStreetEventModel(STREET_EVENT_DATA, this.loadState());

        const scrim = centerAnchor(makeBox(root, 'Scrim', C_SCRIM));
        placeBox(scrim, 0, 0, 4000, 4000);
        // 遮罩點空白可關（離開後同一天仍可再開，已抽的那件不變）
        scrim.on(Node.EventType.TOUCH_END, () => this.node.destroy());

        const panel = centerAnchor(makeBox(root, 'Panel', C_PANEL));
        placeBox(panel, 0, 0, PANEL_W, PANEL_H);

        this.titleLb = this.addText(panel, 'Title', 0, PANEL_H / 2 - 40, PANEL_W - 60, 44, 26, C_GOLD);
        this.titleLb.string = this.t('life.street_event.title');
        this.lineLb = this.addText(panel, 'Line', 0, 150, PANEL_W - 60, 120, 24, C_TEXT);
        this.replyLb = this.addText(panel, 'Reply', 0, 50, PANEL_W - 60, 50, 22, C_SUB);
        this.hintLb = this.addText(panel, 'Hint', 0, -4, PANEL_W - 60, 28, 20, C_GOLD);

        for (let i = 0; i < CHOICE_COUNT; i++) {
            const btn = centerAnchor(makeBox(panel, `Choice${i}`, C_BTN));
            placeBox(btn, 0, -70 - i * (BTN_H + BTN_GAP), PANEL_W - 80, BTN_H);
            const lb = makeLabel(btn, 'Text', 24, C_TEXT);
            centerAnchor(lb.node);
            fitLabel(lb, PANEL_W - 80, BTN_H, 16);
            btn.active = false;
            btn.on(Node.EventType.TOUCH_END, () => { void this.pick(i); });
            this.choiceBtns.push(btn);
            this.choiceLbs.push(lb);
        }

        const closeBtn = centerAnchor(makeBox(panel, 'Close', C_CLOSE));
        placeBox(closeBtn, 0, -PANEL_H / 2 + 28, 200, 44);
        const closeLb = makeLabel(closeBtn, 'Text', 24, C_TEXT);
        centerAnchor(closeLb.node);
        fitLabel(closeLb, 200, 44, 12);
        closeLb.string = this.t('life.street_event.close');
        closeBtn.on(Node.EventType.TOUCH_END, () => this.node.destroy());

    }

    private showDay(dayKey: string): void {
        this.dayKey = dayKey;
        const view = this.model.drawForDay(dayKey);
        this.saveState();
        this.replyLb.string = '';
        this.hintLb.string = '';
        if (!view) {
            this.view = null;
            this.lineLb.string = this.t('life.street_event.done');
            this.setChoicesVisible(false);
            return;
        }
        this.view = view;
        this.lineLb.string = this.fillName(this.t(view.lineKey), view.generalId);
        view.choices.forEach((c, i) => {
            this.choiceLbs[i].string = this.t(c.labelKey);
            this.choiceBtns[i].active = true;
            this.affordable[i] = false;
            setBoxColor(this.choiceBtns[i], C_BTN_OFF);
        });
        this.setChoicesVisible(true);
        void this.refreshAffordability();
    }

    /** 查餘額，銀兩不夠的選項灰掉並說明；查不到前全部灰著 */
    private async refreshAffordability(): Promise<void> {
        const view = this.view;
        if (!view) return;
        const balance = await this.silverBalanceOf();
        if (this.view !== view) return;
        const effects = view.choices.map((c) => this.model.effectOf(c.id));
        let short = false;
        effects.forEach((effect, i) => {
            const ok = !!effect && canAffordStreetEffect(effect, balance);
            this.affordable[i] = ok;
            if (!ok) short = true;
            setBoxColor(this.choiceBtns[i], ok ? C_BTN : C_BTN_OFF);
        });
        this.hintLb.string = short ? this.t('life.street_event.silver_short') : '';
    }

    /** 點了第 i 個選項：先套用，套用成功（applied===true）才把當天存成已處理並顯示回應；失敗就還原讓玩家重選。連點由 picker 擋。 */
    private async pick(index: number): Promise<void> {
        if (this.picker.busy || !this.view || !this.affordable[index]) return;
        const choice = this.view.choices[index];
        if (!choice) return;
        this.view = null;
        this.setChoicesVisible(false);
        const r = await this.picker.pick(this.model, choice.id, (o) => this.onOutcome(o), () => this.saveState());
        if (r.status === 'busy') return;
        if (!this.node.isValid) return;
        if (r.status !== 'applied' || !r.outcome || !r.result) {
            this.showDay(this.dayKey);
            if (r.status === 'failed') this.hintLb.string = this.t('life.encounter.not_applied');
            return;
        }
        this.lineLb.string = '';
        this.replyLb.string = this.fillName(this.t(r.outcome.replyKey), r.outcome.generalId);
        this.hintLb.string = this.effectText(r.outcome, r.result);
    }

    private setChoicesVisible(on: boolean): void {
        for (let i = 0; i < CHOICE_COUNT; i++) {
            this.choiceBtns[i].active = on;
            if (on) setBoxColor(this.choiceBtns[i], C_BTN);
            else setBoxColor(this.choiceBtns[i], C_BTN_OFF);
        }
    }

    private fillName(text: string, generalId: string): string {
        return text.replace(/\{name\}/g, this.nameOf(generalId));
    }

    private effectText(o: StreetEventOutcome, result: StreetEventApplyResult): string {
        const parts: string[] = [];
        const f = o.effect.friendship ?? 0;
        const s = o.effect.silver ?? 0;
        if (f !== 0 && result.friendshipApplied) parts.push(this.t('life.street_event.friendship', f > 0 ? `+${f}` : `${f}`));
        if (s !== 0) parts.push(this.t('life.street_event.silver', s > 0 ? `+${s}` : `${s}`));
        if (o.effect.skill && result.skillApplied) parts.push(this.t('life.street_event.skill_exp', `${o.effect.skill.exp}`));
        return parts.join('　');
    }

    private loadState(): StreetEventState {
        try {
            return this.store?.load() ?? emptyStreetEventState();
        } catch {
            return emptyStreetEventState();
        }
    }

    private saveState(): void {
        try {
            this.store?.save(this.model.serialize());
        } catch {
            // 存檔失敗不擋遊戲（下次進來會依狀態重抽或顯示已處理）
        }
    }

    private addText(parent: Node, name: string, x: number, y: number, w: number, h: number, size: number, color: Color): Label {
        const n = centerAnchor(newUiNode(name, parent));
        placeBox(n, x, y, w, h);
        const lb = makeLabel(n, 'Text', size, color, 'center');
        centerAnchor(lb.node);
        fitLabel(lb, w, h, 8);
        lb.string = '';
        return lb;
    }
}
