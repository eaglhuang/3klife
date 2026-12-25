// @spec-source → 戰果頁新版型（PROG-2-12455）
/**
 * BattleResultPage — 戰果頁（打贏／沒打贏）與戰報。按「戰報」進戰報頁、「回戰果」回來；
 * 再打一場與回大廳交給宿主處理（結算與入帳都不在這裡）。
 * Unity 對照：一個全螢幕 Page，Presenter 是傳進來的 handlers。
 */
import type { Node } from 'cc';
import { battleResultView, type BattleResultInput, type ResultMode } from './BattleResultModel';
import { battleResultScreen } from './BattleResultLayout';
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

    constructor(parent: Node, private readonly _handlers: BattleResultHandlers, lookup?: UxLookup) {
        this._t = battleResultText(lookup);
        this._page = new UxPage(parent, 'BattleResultPage', ({ width, height, insets }) => {
            const view = battleResultView(this._input!, this._mode, this._t);
            return battleResultScreen(width, height, view, this._t, insets);
        }, (action) => this.act(action));
        this._page.afterRender = (painter, frame, items) => {
            const seq = ++this._renderSeq;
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

    public close(): void { this._page.hide(); }

    /** 按鈕動作：report、back、retry、lobby */
    public act(action: string): void {
        if (!this._input) return;
        if (action === 'report') { this._mode = 'report'; this._page.render(); }
        else if (action === 'back') { this._mode = 'main'; this._page.render(); }
        else if (action === 'retry' && this._input.replayAllowed) this._handlers.onRetry();
        else if (action === 'lobby') this._handlers.onLobby();
    }
}
