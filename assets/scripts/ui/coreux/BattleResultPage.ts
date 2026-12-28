// @spec-source → 戰果頁新版型（PROG-2-12455）
/**
 * BattleResultPage — 戰果頁（打贏／沒打贏）與戰報。按「戰報」進戰報頁、「回戰果」回來；
 * 再打一場與回大廳交給宿主處理（結算與入帳都不在這裡）。
 * Unity 對照：一個全螢幕 Page，Presenter 是傳進來的 handlers。
 */
import { Color, Label, UITransform, type Node } from 'cc';
import { battleResultView, type BattleResultInput, type ResultMode } from './BattleResultModel';
import { battleResultScreen } from './BattleResultLayout';
import { UX_LINE, uxLineCount, type UxFrame, type UxRect } from './UxDraw';
import { uiNode, uiScroll, uiScrollSize, type UiScroll } from '../kit/UiKitNodes';
import { wireExp, wireLoot, type WireVictoryView } from './BattleResultWire';
import { battleResultText, type BattleResultT } from './BattleResultText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';
import { dressBattleResult } from './PremiumResultSkin';
import { LogCategory, UCUFLogger } from '../../core/utils/UCUFLogger';

export interface BattleResultHandlers { onRetry(): void; onLobby(): void }

export class BattleResultPage {
    private readonly _page: UxPage;
    private readonly _t: BattleResultT;
    private _input: BattleResultInput | null = null;
    private _mode: ResultMode = 'main';
    private _renderSeq = 0;
    private _listRect: UxRect | null = null;
    private _list: { host: Node; scroll: UiScroll; rows: Label[] } | null = null;

    constructor(parent: Node, private readonly _handlers: BattleResultHandlers, lookup?: UxLookup) {
        this._t = battleResultText(lookup);
        this._page = new UxPage(parent, 'BattleResultPage', ({ width, height, insets }) => {
            const view = battleResultView(this._input!, this._mode, this._t);
            const screen = battleResultScreen(width, height, view, this._t, insets);
            this._listRect = screen.list ?? null;
            return screen;
        }, (action) => this.act(action));
        this._page.afterRender = (painter, frame, items) => {
            const seq = ++this._renderSeq;
            this._drawList(frame);
            void dressBattleResult(painter, frame, items, () => seq === this._renderSeq)
                .catch((error) => { UCUFLogger.warn(LogCategory.UI, '[BattleResultPage] 外觀套用失敗', error); });
        };
    }

    public get node(): Node { return this._page.node; }
    public get mode(): ResultMode { return this._mode; }

    public open(input: BattleResultInput): void {
        this._input = input;
        this._mode = 'main';
        this._page.show();
        this._page.render();
    }

    /** 入帳完成後原地更新獎勵與經驗，不換頁；頁面沒開或不是勝利就不動 */
    public updateRewards(view: WireVictoryView): void {
        if (!this._input || !this._page.node.active || this._input.outcome !== 'win') return;
        this._input = { ...this._input, exp: wireExp(view), rewards: wireLoot(view.loot) };
        this._page.render();
    }

    /** 戰後非同步結算（裝備、虎符、地窖…）後到的明細行 */
    public appendDetails(lines: readonly string[]): void {
        if (!this._input || lines.length === 0) return;
        this._input = { ...this._input, details: [...(this._input.details ?? []), ...lines] };
        this._page.render();
    }

    /** 明細清單：放進明細頁的面板裡上下捲動；其他頁收起來 */
    private _drawList(frame: UxFrame): void {
        const rect = this._listRect;
        if (!rect || !this._input) { if (this._list) this._list.host.active = false; return; }
        if (!this._list) {
            const host = uiNode(this._page.node, 'DetailList');
            this._list = { host, scroll: uiScroll(host, 'DetailScroll'), rows: [] };
        }
        const { host, scroll, rows } = this._list;
        host.active = true;
        host.setScale(frame.scale, frame.scale, 1);
        host.setSiblingIndex(this._page.node.children.length - 1);
        const size = frame.portrait ? 15 : 33;
        const lines = battleResultView(this._input, 'details', this._t).details;
        const gap = Math.ceil(size * 0.6);
        const heights = lines.map((line) => Math.ceil(Math.max(1, uxLineCount(line, size, rect.w)) * size * UX_LINE));
        const total = heights.reduce((sum, h) => sum + h + gap, 0);
        uiScrollSize(scroll, { x: rect.x + rect.w / 2 - frame.w / 2, y: frame.h / 2 - rect.y - rect.h / 2, w: rect.w, h: rect.h }, total);
        let offset = 0;
        lines.forEach((line, i) => {
            const label = rows[i] ?? (rows[i] = uiNode(scroll.content, `Row${i}`).addComponent(Label));
            label.node.active = true;
            label.fontSize = size;
            label.lineHeight = Math.ceil(size * UX_LINE);
            label.enableWrapText = true;
            label.overflow = Label.Overflow.SHRINK;
            label.horizontalAlign = Label.HorizontalAlign.LEFT;
            label.verticalAlign = Label.VerticalAlign.TOP;
            label.color = new Color(246, 236, 210, 255);
            label.string = line;
            const box = label.node.getComponent(UITransform)!;
            box.setAnchorPoint(0.5, 1);
            box.setContentSize(rect.w, heights[i]);
            label.node.setPosition(0, -offset, 0);
            offset += heights[i] + gap;
        });
        rows.slice(lines.length).forEach((label) => { label.node.active = false; });
    }

    public close(): void { this._page.hide(); }

    /** 按鈕動作：report、details、back、retry、lobby */
    public act(action: string): void {
        if (!this._input) return;
        if (action === 'report') { this._mode = 'report'; this._page.render(); }
        else if (action === 'details') { this._mode = 'details'; this._page.render(); this._list?.scroll.scroll.scrollToTop?.(0); }
        else if (action === 'back') { this._mode = 'main'; this._page.render(); }
        else if (action === 'retry' && this._input.replayAllowed) this._handlers.onRetry();
        else if (action === 'lobby') this._handlers.onLobby();
    }
}
