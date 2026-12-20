// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§7.3、§9；任務新畫面（PROG-2-12393）
/**
 * MissionHallScreens — 大廳的任務榜、進行中、任務回報三頁：開哪一頁、關了回哪裡。
 *
 * 畫面第一次用到才建；詳情由大廳原本的視窗管理開在任務榜上面。
 *
 * Unity 對照：管理三個 Panel 的協調腳本。
 */
import type { Node } from 'cc';
import type { HallMissionReportCardWithLine } from '../../core/mission/MissionReactionCards';
import type { HallBoardKey } from '../../core/systems/HallMissionBoard';
import { findCard, type WallOfTheme } from './MissionBoardPresenter';
import { MissionBoardScreen } from './MissionBoardScreen';
import type { MissionDetailContext } from './MissionDetailModel';
import { MissionResultScreen } from './MissionResultScreen';
import { MissionRunningScreen } from './MissionRunningScreen';

export interface MissionHallScreensHost {
    /** 任務榜與進行中放在大廳節點下，和任務詳情同一層 */
    readonly parent: Node;
    /** 回報放在畫布下，蓋過整個大廳 */
    reportParent(): Node;
    /** 資料還沒載好時回 null */
    context(): MissionDetailContext | null;
    wallOfTheme: WallOfTheme;
    extremeLeft(): number;
    openDetail(missionId: string): void;
    openExtreme(): void;
    /** 頁面提到最上層之後呼叫，讓提示文字仍在最上面 */
    raised(node: Node): void;
    /** 任務榜在最上面時為 true；打開其他頁或關閉時為 false */
    boardOnTop(on: boolean): void;
}

export class MissionHallScreens {
    private _board: MissionBoardScreen | null = null;
    private _running: MissionRunningScreen | null = null;
    private _result: MissionResultScreen | null = null;

    constructor(private readonly _host: MissionHallScreensHost) {}

    public get boardOpen(): boolean {
        return this._board?.isOpen ?? false;
    }

    /** 資料還沒載好回 false */
    public openBoard(wall: HallBoardKey = 'Domestic'): boolean {
        const host = this._host;
        if (!host.context()) return false;
        this._board ??= new MissionBoardScreen(host.parent);
        this._board.show(wall, () => ({ ...host.context()!, wallOfTheme: host.wallOfTheme, extremeLeft: host.extremeLeft() }), {
            onOpen: (id) => { host.boardOnTop(false); host.openDetail(id); },
            onRunning: (id) => this.openRunning(id),
            onExtreme: () => host.openExtreme(),
            onClose: () => this.closeBoard(),
        });
        host.raised(this._board.node);
        host.boardOnTop(true);
        return true;
    }

    public closeBoard(): void {
        this._board?.close();
        this._host.boardOnTop(false);
    }

    /** 已派出的任務才開得了；其他回 false，由呼叫端開詳情 */
    public openRunning(missionId: string): boolean {
        const host = this._host;
        const context = host.context();
        const board = context?.service.getBoard();
        const card = board && board.ok ? findCard(board.value, missionId) : undefined;
        if (!context || card?.status !== 'ACTIVE') return false;
        this._running ??= new MissionRunningScreen(host.parent);
        const shown = this._running.show(missionId, context, {
            onBack: () => {
                this._running?.close();
                if (this.boardOpen) host.boardOnTop(true);
                else this.openBoard(host.wallOfTheme(card.theme));
            },
            onClose: () => { this._running?.close(); this.closeBoard(); },
        });
        if (!shown) return false;
        host.boardOnTop(false);
        host.raised(this._running.node);
        return true;
    }

    /** 看完、全部收下或被略過時完成 */
    public showReport(cards: readonly HallMissionReportCardWithLine[]): Promise<void> {
        const context = this._host.context();
        if (!context) return Promise.resolve();
        this._result ??= new MissionResultScreen(this._host.reportParent());
        return this._result.show(cards, () => this._host.context() ?? context);
    }

    public closeReport(): void {
        this._result?.close();
    }

    /** 派人、打聽或換季後重畫任務榜 */
    public refresh(): void {
        this._board?.refresh();
    }

    /** 返回鍵可以關的頁面；回報不給跳過，要看完或按全部收下 */
    public backTargets(): Array<{ node: Node; close: () => void }> {
        const list: Array<{ node: Node; close: () => void }> = [];
        if (this._board?.isOpen) list.push({ node: this._board.node, close: () => this.closeBoard() });
        const running = this._running;
        if (running?.isOpen) list.push({ node: running.node, close: () => { running.close(); if (this.boardOpen) this._host.boardOnTop(true); } });
        return list;
    }

    public closeAll(): void {
        this._running?.close();
        this.closeBoard();
    }

    public destroy(): void {
        this._board?.destroy();
        this._running?.destroy();
        this._result?.destroy();
        this._board = null;
        this._running = null;
        this._result = null;
    }
}
