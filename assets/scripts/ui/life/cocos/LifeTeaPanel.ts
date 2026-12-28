// @spec-source → 新手開場規格書 §19（泡茶）；PROG-2-11908
/**
 * LifeTeaPanel — 茶館「泡茶」小玩法面板（Cocos 畫面端）
 *
 * 步驟狀態與判定在 ui/life/LifeTeaPanelModel.ts 與 core/systems/life/TeaBrewing.ts（純邏輯）；
 * 這裡只畫：三顆茶葉鈕 → 水溫跳動「停」鈕 → 浸泡秒數「出茶」鈕 → 結果。
 * 外框（底板、關閉 ×、遮罩）與所有按鈕都用 ui/kit 共用元件；本檔不自己接點擊、不自畫底。
 * 版面以彈窗內容區寬高比例定位；文字全走 i18n（TEABREW.* 與 life.tea.*，後備字見 tr()）。
 */
import { _decorator, Component, Label, UITransform } from 'cc';
import teaJson from '../../../../resources/data/life/tea-brewing.json';
import type { TeaBrewConfig, TeaRating } from '../../../core/systems/life/TeaBrewing';
import { currentWaterTemp, pickTeaLeaf, serveTea, startTea, stopTeaWater } from '../LifeTeaPanelModel';
import type { TeaPanelState } from '../LifeTeaPanelModel';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { mountUiPopup, type UiPopupHandle } from '../../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiWrite } from '../../kit/UiKitNodes';
import type { UiBox } from '../../kit/UiKitLogic';
import { teaLeafGrid } from '../LifeTeaLeafLayout';
import type { UiButtonEvent, UiPopupEvent } from '../../kit/UiKitTypes';
import type { Translate } from './LifePanelView';
import type { TeaSeasonOutcome } from '../TeaBrewWiring';

const CFG = teaJson as unknown as TeaBrewConfig & { titleKey: string; stepKeys: Record<'leaf' | 'water' | 'steep', { titleKey: string; hintKey: string }> };
/** 在場可請喝茶的武將（由呼叫端在開面板時列出，最多顯示三位） */
export interface TeaGuest { id: string; name: string }
export interface LifeTeaPanelOpts {
    t: Translate;
    onClose: () => void;
    /** 存檔記錄的泡茶次數為 0 時才給新手保底（PROG-2-11993 起改由存檔決定） */
    isFirstBrew: boolean;
    guests: TeaGuest[];
    /** 出茶結算時呼叫一次，由呼叫端寫進存檔；傳入在場可請的武將 id，回傳本季泡茶好感的結果（畫面據此說明） */
    onBrewed: (guestIds: string[]) => TeaSeasonOutcome;
    /** 請武將喝茶：回傳反應台詞（呼叫端負責加好感與取句） */
    onInvite: (guestId: string, rating: TeaRating) => Promise<string>;
}
const GUEST_MAX = 3;
const POPUP_KEY = 'life.tea';

/** 後備字：翻譯未入庫時畫面顯示這些中文，不顯示鍵名 */
const TASTE_ZH: Record<string, string> = { light: '清淡', warm: '溫潤', rich: '濃郁' };
const RATING_ZH: Record<TeaRating, string> = { good: '好茶', ok: '普通', bad: '失手' };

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
    /** 本杯出茶後的本季好感結果；再泡一杯時清掉 */
    private seasonOutcome: TeaSeasonOutcome | null = null;
    private nowMs = 0;
    private guests: TeaGuest[] = [];
    private popup: UiPopupHandle | null = null;
    private closed = false;
    /** 按鈕 id → 點下去要做的事；按鈕本身由 ui/kit 掛與拆 */
    private readonly handlers = new Map<string, () => void>();
    private readonly leafBtns: UiButtonHandle[] = [];
    private readonly guestBtns: UiButtonHandle[] = [];
    private actBtn: UiButtonHandle | null = null;
    private leaveBtn: UiButtonHandle | null = null;
    private wantLb: Label | null = null;
    private hintLb: Label | null = null;
    private liveLb: Label | null = null;
    private resultLb: Label | null = null;
    private cw = 0;
    private ch = 0;

    public open(opts: LifeTeaPanelOpts): void {
        this.opts = opts;
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.isFirst = opts.isFirstBrew;
        this.guests = opts.guests.slice(0, GUEST_MAX);
        this.build();
        this.restart();
    }

    /** 後備字版翻譯：鍵缺譯時回中文，args 代入 {0} {1}… */
    private tr(key: string, fallback: string, ...args: string[]): string {
        const text = this.t(key, ...args);
        return text && text !== key ? text : args.reduce((s, v, i) => s.replace(`{${i}}`, v), fallback);
    }

    private build(): void {
        const popup = mountUiPopup(this.node, {
            key: POPUP_KEY, size: 'medium', title: { key: CFG.titleKey, zhTW: '泡茶' },
            close: { corner: true, mask: false },
        }, (e: UiPopupEvent) => this.onPopup(e));
        this.popup = popup;
        const content = popup.content;
        const ink = uiMaterial(content);
        this.wantLb = uiLabel(content, 'Want');
        this.hintLb = uiLabel(content, 'Hint');
        this.liveLb = uiLabel(content, 'Live');
        this.resultLb = uiLabel(content, 'Result');
        for (const lb of [this.wantLb, this.hintLb, this.liveLb, this.resultLb]) uiInk(lb, ink);

        CFG.leaves.forEach((leaf) => {
            const id = `life.tea.leaf.${leaf.id}` as const;
            this.handlers.set(id, () => this.apply(pickTeaLeaf(CFG, this.state, leaf.id, this.nowMs)));
            this.leafBtns.push(mountUiButton(content, { id, role: 'secondary', text: { literal: this.t(leaf.nameKey) } }, (e) => this.onButton(e)));
        });
        for (let i = 0; i < GUEST_MAX; i++) {
            const id = `life.tea.guest.${i}` as const;
            this.handlers.set(id, () => this.onInvite(i));
            this.guestBtns.push(mountUiButton(content, { id, role: 'secondary', text: { literal: '' } }, (e) => this.onButton(e)));
        }
        this.actBtn = mountUiButton(content, { id: 'life.tea.act', role: 'primary', text: { literal: '' } }, (e) => this.onButton(e));
        this.handlers.set('life.tea.act', () => this.onAct());
        this.leaveBtn = mountUiButton(content, { id: 'life.tea.leave', role: 'tertiary', text: { key: 'life.tea.close', zhTW: '離開' } }, (e) => this.onButton(e));
        this.handlers.set('life.tea.leave', () => this.closeNow());
        this.layoutAll();
    }

    private onPopup(e: UiPopupEvent): void {
        if (e.type === 'relayout') this.layoutAll();
        else if (e.type === 'close') this.closeNow();
    }

    private onButton(e: UiButtonEvent): void {
        if (e.type !== 'press') return;
        this.handlers.get(e.id)?.();
    }

    /** 關閉：拆按鈕與彈窗（節點、貼圖隨彈窗一起還），再通知呼叫端 */
    private closeNow(): void {
        if (this.closed) return;
        this.closed = true;
        for (const b of [...this.leafBtns, ...this.guestBtns, this.actBtn, this.leaveBtn]) b?.destroy();
        this.leafBtns.length = 0;
        this.guestBtns.length = 0;
        this.handlers.clear();
        this.popup?.destroy();
        this.popup = null;
        if (this.node.isValid) this.node.destroy();
        this.onClose();
    }

    private contentSize(): { w: number; h: number } {
        const s = this.popup?.contentSize();
        if (s && s.width > 0 && s.height > 0) return { w: s.width, h: s.height };
        const ui = this.node.getComponent(UITransform);
        return { w: ui?.width ?? 640, h: ui?.height ?? 420 };
    }

    /** 內容區比例框（左下角為原點，轉成內容節點中心原點） */
    private boxAt(x0: number, y0: number, w: number, h: number): UiBox {
        const { w: cw, h: ch } = this.contentSize();
        return { x: x0 - cw / 2 + w / 2, y: y0 - ch / 2 + h / 2, w, h };
    }

    /** 版面：三列——茶葉／請喝茶在 0.34 列，動作鈕與離開鈕在下方 */
    private layoutAll(): void {
        if (!this.popup || this.closed) return;
        const { w: cw, h: ch } = this.contentSize();
        this.cw = cw;
        this.ch = ch;
        const bw = cw * 0.26;
        const bh = ch * 0.16;
        const result = this.state?.step === 'result';
        const leafBoxes = teaLeafGrid(cw, ch, this.leafBtns.length);
        this.leafBtns.forEach((b, i) => {
            const g = leafBoxes[i];
            const r = this.boxAt(g.x, g.y, g.w, g.h);
            b.place(r.x, r.y, r.w, r.h);
        });
        this.guestBtns.forEach((b, i) => {
            const r = this.boxAt(cw * 0.06 + i * (bw + cw * 0.04), ch * 0.34, bw, bh);
            b.place(r.x, r.y, r.w, r.h);
        });
        if (result) {
            const a = this.boxAt(cw * 0.06, ch * 0.08, bw, bh);
            this.actBtn?.place(a.x, a.y, a.w, a.h);
            const l = this.boxAt(cw - cw * 0.06 - bw, ch * 0.08, bw, bh);
            this.leaveBtn?.place(l.x, l.y, l.w, l.h);
        } else {
            const a = this.boxAt((cw - bw) / 2, ch * 0.34, bw, bh);
            this.actBtn?.place(a.x, a.y, a.w, a.h);
            const l = this.boxAt((cw - bw) / 2, ch * 0.08, bw, bh);
            this.leaveBtn?.place(l.x, l.y, l.w, l.h);
        }
        this.writeTexts();
    }

    private restart(): void {
        this.invited = false;
        this.inviteLine = null;
        this.seasonOutcome = null;
        this.apply(startTea(CFG, Math.random, this.isFirst));
    }

    private onAct(): void {
        const s = this.state;
        if (s.step === 'water') this.apply(stopTeaWater(CFG, s, this.nowMs));
        else if (s.step === 'steep') {
            // 先入帳（本季好感與泡茶次數），再畫結果頁，結果頁才讀得到本季結果
            this.seasonOutcome = this.opts.onBrewed(this.guests.map((g) => g.id));
            this.apply(serveTea(CFG, s, this.nowMs));
            // 新手保底只給第一杯：出茶後本次開啟期間不再保底，並把泡茶次數寫進存檔
            this.isFirst = false;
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
            if (!this.node.isValid || this.closed || this.state !== s) return;
            this.inviteLine = line;
            this.apply(s);
        }).catch(() => {
            if (!this.node.isValid || this.closed || this.state !== s) return;
            this.inviteLine = this.tr('life.tea.invite.failed', '這次沒請成，下次再試');
            this.apply(s);
        });
    }

    private apply(s: TeaPanelState): void {
        this.state = s;
        const step = s.step;
        const result = step === 'result';
        for (const b of this.leafBtns) b.node.active = step === 'leaf';
        this.actBtn!.node.active = step !== 'leaf';
        this.liveLb!.node.active = step === 'water' || step === 'steep';
        this.resultLb!.node.active = result;
        // 請喝茶鈕：結果頁才出現，最多三位在場武將；請過一位後隱藏
        this.guestBtns.forEach((b, i) => {
            b.node.active = result && !this.invited && i < this.guests.length;
            if (b.node.active) b.update({ id: `life.tea.guest.${i}`, role: 'secondary', text: { literal: this.guests[i].name } });
        });
        this.layoutAll();
    }

    /** 本季泡茶好感的說明行（結果頁用）；沒有結果就不顯示 */
    private seasonLine(): string | null {
        if (this.seasonOutcome === 'granted') return this.tr('life.tea.season.granted', '本季第一杯：在場的人好感 +{0}', String(CFG.seasonFriendship ?? 0));
        if (this.seasonOutcome === 'no-guest') return this.tr('life.tea.season.noGuest', '店裡沒有人，好感留到有人在再加');
        if (this.seasonOutcome === 'used') return this.tr('life.tea.season.used', '本季的泡茶好感已經給過了');
        return null;
    }

    /** 文字與動作鈕字樣；版面變動時一起重寫 */
    private writeTexts(): void {
        const s = this.state;
        if (!s || !this.popup) return;
        const { w: cw, h: ch } = this.contentSize();
        const put = (lb: Label, x0: number, y0: number, w: number, h: number, text: string, css: number): void => {
            uiWrite(lb, text, this.boxAt(x0, y0, w, h), css);
        };
        const taste = this.tr(`life.tea.taste.${s.wantTaste}`, TASTE_ZH[s.wantTaste] ?? s.wantTaste);
        const step = s.step;
        const result = step === 'result';
        // 行一：客人想喝／請喝茶字樣（0.78）
        const wantRow = (text: string): void => put(this.wantLb!, cw * 0.04, ch * 0.78, cw * 0.92, ch * 0.08, text, 20);
        const hintRow = (text: string): void => put(this.hintLb!, cw * 0.04, ch * 0.68, cw * 0.92, ch * 0.08, text, 18);
        put(this.liveLb!, cw * 0.04, ch * 0.5, cw * 0.92, ch * 0.14, this.liveLb!.string, 30);
        if (result) {
            const o = s.outcome!;
            const seasonText = this.seasonLine();
            put(this.resultLb!, cw * 0.04, ch * 0.5, cw * 0.92, ch * 0.14, seasonText ? `${this.t(o.reward.msgKey)}\n${seasonText}` : this.t(o.reward.msgKey), 22);
            this.actBtn!.update({ id: 'life.tea.act', role: 'primary', text: { key: 'life.tea.again', zhTW: '再泡一杯' } });
            if (this.invited) {
                wantRow(this.tr('life.tea.invite.done', '已請 {0} 喝茶', this.invitedName));
                hintRow(this.inviteLine ?? this.tr('life.tea.invite.wait', '等他回話…'));
            } else {
                wantRow(this.guests.length > 0
                    ? this.tr('life.tea.invite.prompt', '請店裡的人喝杯茶？選一位吧')
                    : this.tr('life.tea.invite.none', '店裡現在沒有人可以請'));
                hintRow(this.tr(`life.tea.rating.${o.rating}`, RATING_ZH[o.rating]));
            }
        } else {
            wantRow(this.tr('life.tea.want', '客人想喝：{0}', taste));
            if (step === 'leaf') hintRow(this.t(CFG.stepKeys.leaf.hintKey));
            else {
                hintRow(this.t(CFG.stepKeys[step].hintKey));
                this.actBtn!.update({ id: 'life.tea.act', role: 'primary', text: step === 'water'
                    ? { key: 'life.tea.stop', zhTW: '停' } : { key: 'life.tea.serve', zhTW: '出茶' } });
            }
        }
        this.leaveBtn!.update({ id: 'life.tea.leave', role: 'tertiary', text: { key: 'life.tea.close', zhTW: '離開' } });
    }

    public update(dt: number): void {
        this.nowMs += dt * 1000;
        const s = this.state;
        if (!s || !this.liveLb) return;
        if (s.step === 'water') this.liveLb.string = this.tr('life.tea.temp', '水溫 {0}°C', String(Math.round(currentWaterTemp(CFG, s, this.nowMs))));
        else if (s.step === 'steep') this.liveLb.string = this.tr('life.tea.steeping', '浸泡 {0} 秒', ((this.nowMs - s.steepStartMs) / 1000).toFixed(1));
    }
}
