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
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import streetEventJson from '../../../../resources/data/life-street-events.json';
import {
    LifeStreetEventModel, canAffordStreetEffect, dayKeyOf, emptyStreetEventState, formatStreetEffectLines, streetEffectShortfall, validateStreetEventData,
} from '../LifeStreetEventModel';
import { StreetEventPicker } from '../LifeStreetEventApply';
import type { StreetEventApplyResult } from '../LifeStreetEventApply';
import type { StreetEventData, StreetEventOutcome, StreetEventState, StreetEventView } from '../LifeStreetEventModel';
import { PHONE_MIN_FONT, fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';
import { STREET_CHOICE_COUNT, streetPanelCenter, streetPanelLayout, streetPanelSize } from '../LifeStreetEventLayout';
import type { StreetPanelLayout, StreetRect } from '../LifeStreetEventLayout';
import { SPRING_GIFT_FALLBACK_ZH } from './LifeSpringGiftFallbackZh';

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
const SCRIM_SIZE = 4000;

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
    /** 目前軍糧餘額（有軍糧花費的選項才用；省略＝不檢查軍糧） */
    grainBalance?: () => Promise<number>;
    nameOf: (generalId: string) => string;
    /** 結算：applied=false 代表銀兩不夠、整件未生效（當天不算處理，可重選）；skillApplied 決定要不要顯示技能經驗 */
    onOutcome: (outcome: StreetEventOutcome) => Promise<StreetEventApplyResult>;
    /** 預設用本地日期；測試或特殊情境可注入 */
    dayKey?: string;
    /** 今天改出這一件（春季小事）：事件資料與狀態由呼叫端給；省略＝照常抽今天的大街小事 */
    forced?: { data: StreetEventData; state: StreetEventState };
    /** 交情對象（體力花費的武將）現有體力；省略＝不檢查體力；沒有對象回 Infinity */
    staminaOf?: () => Promise<number>;
}

const { ccclass } = _decorator;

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
    private grainBalanceOf: () => Promise<number> = async () => Infinity;
    private staminaOf: () => Promise<number> = async () => Infinity;
    /** 各選項目前是否可選（銀兩夠）；尚未查到餘額前一律不可選 */
    private affordable: boolean[] = [false, false, false];
    private model: LifeStreetEventModel = new LifeStreetEventModel(STREET_EVENT_DATA);
    private view: StreetEventView | null = null;

    private root: Node | null = null;
    private panelNode: Node | null = null;
    private closeBtn: Node | null = null;
    private titleLb!: Label;
    private lineLb!: Label;
    private replyLb!: Label;
    private hintLb!: Label;
    private titleBox: Node | null = null;
    private lineBox: Node | null = null;
    private replyBox: Node | null = null;
    private hintBox: Node | null = null;
    private choiceBtns: Node[] = [];
    private choiceLbs: Label[] = [];
    /** 上次排版時父節點的尺寸；轉螢幕（尺寸改變）時重新排位 */
    private laidW = -1;
    private laidH = -1;

    /**
     * 開啟「今天的街頭小事」：抽件（或讀回今天已抽的那件）並顯示。
     * 資料不合法或沒有可用的存檔環境時回傳 null（不擋住生活圈其他功能）。
     */
    public static openToday(parent: Node, opts: StreetEventOpenOpts): LifeStreetEventPanel | null {
        if (validateStreetEventData(STREET_EVENT_DATA).length > 0) return null;
        const node = newUiNode('LifeStreetEventPanel', parent);
        const panel = node.addComponent(LifeStreetEventPanel);
        panel.build(node, opts);
        panel.relayout();
        panel.showDay(opts.dayKey ?? dayKeyOf(new Date()));
        return panel;
    }

    /** 每幀比對父節點尺寸，直橫轉向時重新排位（只改位置與尺寸，不動狀態） */
    protected update(): void {
        const pui = this.node.parent?.getComponent(UITransform);
        if (!pui) return;
        if (pui.width !== this.laidW || pui.height !== this.laidH) this.relayout();
    }

    /**
     * 依父節點的真實原點與尺寸排位：根節點放在父節點中心（不管父節點 anchor 在哪），
     * 彈窗以中心置中，區塊位置由 streetPanelLayout 給（左下為原點）。
     */
    private relayout(): void {
        const parent = this.node.parent;
        const pui = parent?.getComponent(UITransform);
        const W = pui?.width ?? PANEL_W;
        const H = pui?.height ?? PANEL_H;
        const anchorX = pui?.anchorX ?? 0.5;
        const anchorY = pui?.anchorY ?? 0.5;
        const size = streetPanelSize(W, H);
        const c = streetPanelCenter(W, H, anchorX, anchorY);
        const L = streetPanelLayout(size.w, size.h);
        this.laidW = W;
        this.laidH = H;
        this.root?.setPosition(c.x, c.y, 0);
        this.placeAll(size.w, size.h, L);
    }

    private placeAll(PW: number, PH: number, L: StreetPanelLayout): void {
        const scrim = this.root?.getChildByName('Scrim');
        if (scrim) place(scrim, { x: -SCRIM_SIZE / 2, y: -SCRIM_SIZE / 2, w: SCRIM_SIZE, h: SCRIM_SIZE });
        if (this.panelNode) place(this.panelNode, { x: -PW / 2, y: -PH / 2, w: PW, h: PH });
        if (this.titleBox) placeText(this.titleBox, this.titleLb, L.title, 8);
        if (this.lineBox) placeText(this.lineBox, this.lineLb, L.line, 8);
        if (this.replyBox) placeText(this.replyBox, this.replyLb, L.reply, 8);
        if (this.hintBox) placeText(this.hintBox, this.hintLb, L.hint, 8);
        this.choiceBtns.forEach((btn, i) => {
            const r = L.choices[i];
            if (!r) return;
            place(btn, r);
            fitLabel(this.choiceLbs[i], r.w, r.h, 16);
        });
        if (this.closeBtn) {
            place(this.closeBtn, L.close);
            const closeLb = this.closeBtn.getChildByName('Text')?.getComponent(Label);
            if (closeLb) fitLabel(closeLb, L.close.w, L.close.h, 12);
        }
    }

    /** 節點一次建好；位置由 relayout 排。 */
    private build(root: Node, opts: StreetEventOpenOpts): void {
        this.root = root;
        this.t = opts.t;
        this.nameOf = opts.nameOf;
        this.onOutcome = opts.onOutcome;
        this.store = opts.store;
        this.silverBalanceOf = opts.silverBalance;
        this.grainBalanceOf = opts.grainBalance ?? (async () => Infinity);
        this.staminaOf = opts.staminaOf ?? (async () => Infinity);
        this.model = opts.forced
            ? new LifeStreetEventModel(opts.forced.data, opts.forced.state)
            : new LifeStreetEventModel(STREET_EVENT_DATA, this.loadState());

        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const panel = makeBox(root, 'Panel', C_PANEL);
        this.panelNode = panel;

        this.titleBox = newUiNode('Title', panel);
        this.titleLb = this.addText(this.titleBox, 26, C_GOLD);
        this.titleLb.string = this.t('life.street_event.title');
        this.lineBox = newUiNode('Line', panel);
        this.lineLb = this.addText(this.lineBox, 24, C_TEXT);
        this.replyBox = newUiNode('Reply', panel);
        this.replyLb = this.addText(this.replyBox, 22, C_SUB);
        this.hintBox = newUiNode('Hint', panel);
        this.hintLb = this.addText(this.hintBox, 20, C_GOLD);

        for (let i = 0; i < STREET_CHOICE_COUNT; i++) {
            const btn = makeBox(panel, `Choice${i}`, C_BTN);
            const lb = makeLabel(btn, 'Text', PHONE_MIN_FONT, C_TEXT);
            btn.active = false;
            btn.on(Node.EventType.TOUCH_END, () => { void this.pick(i); });
            this.choiceBtns.push(btn);
            lb.enableWrapText = true;
            this.choiceLbs.push(lb);
        }

        const closeBtn = makeBox(panel, 'Close', C_CLOSE);
        this.closeBtn = closeBtn;
        const closeLb = makeLabel(closeBtn, 'Text', PHONE_MIN_FONT, C_TEXT);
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
            this.choiceLbs[i].string = this.choiceText(c.labelKey, c.id);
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
        const grain = await this.grainBalanceOf();
        const vitality = await this.staminaOf();
        if (this.view !== view) return;
        const effects = view.choices.map((c) => this.model.effectOf(c.id));
        let short = false;
        let shortText = '';
        let staminaShort = false;
        effects.forEach((effect, i) => {
            // 體力花費：交情對象體力不夠就灰掉（體力照扣，不夠不給選）
            const staminaOk = !effect || (effect.stamina ?? 0) >= 0 || vitality + (effect.stamina ?? 0) >= 0;
            const ok = !!effect && canAffordStreetEffect(effect, balance, grain) && staminaOk;
            this.affordable[i] = ok;
            if (!ok) short = true;
            if (!ok && effect && !staminaOk && canAffordStreetEffect(effect, balance, grain)) staminaShort = true;
            if (!ok && effect && !shortText) {
                const d = streetEffectShortfall(effect, { silver: balance, grain });
                if (d.silver > 0) shortText = `${this.t('ui.resource.silver')} ${d.silver}`;
                else if (d.grain > 0) shortText = `${this.t('life.street_event.grain_label')} ${d.grain}`;
            }
            setBoxColor(this.choiceBtns[i], ok ? C_BTN : C_BTN_OFF);
        });
        // 舊事件（沒有 detail）維持原來的銀兩不足字樣；新事件寫明差多少
        this.hintLb.string = !short ? ''
            : staminaShort && !shortText ? this.tWithFallback('life.spring_gift.stamina_short')
            : this.model.detailed && shortText ? this.t('life.street_event.short_by', shortText)
                : this.t('life.street_event.silver_short');
    }

    /** 譯文缺鍵（回傳與鍵同字）時用中文 fallback，不顯示裸鍵名 */
    private tWithFallback(key: string): string {
        const v = this.t(key);
        return v && v !== key ? v : (SPRING_GIFT_FALLBACK_ZH[key] ?? key);
    }

    /** 選項文字；detail 事件多一列花費與效果（只列確定會發生的，有機率的標「可能」） */
    private choiceText(labelKey: string, choiceId: string): string {
        const label = this.t(labelKey);
        if (!this.model.detailed) return label;
        const effect = this.model.effectOf(choiceId);
        if (!effect) return label;
        const lines = formatStreetEffectLines(effect, (k, ...a) => this.t(k, ...a));
        return lines.length ? `${label}\n${lines.join('　')}` : label;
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
        for (let i = 0; i < STREET_CHOICE_COUNT; i++) {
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

    private addText(box: Node, size: number, color: Color): Label {
        const lb = makeLabel(box, 'Text', size, color, 'center');
        lb.enableWrapText = true; // 窄畫布時文字換行，不超出彈窗左右
        lb.string = '';
        return lb;
    }
}

function place(n: Node, r: StreetRect): void {
    placeBox(n, r.x, r.y, r.w, r.h);
}

function placeText(box: Node, lb: Label, r: StreetRect, padX: number): void {
    place(box, r);
    fitLabel(lb, r.w, r.h, padX);
}
