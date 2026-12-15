// @spec-source → 大廳系統.md (doc_spec_0002) 平時大廳即時風雲榜；PROG-2-9601 PR2 使用者 11/22 裁決；PROG-2-11194
/**
 * LobbyRankingBoardController — 大廳「天下風雲榜」即時看板彈窗（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - 只讀 LobbyRankingBoardView（ViewModel）取得各榜前 3 名＋玩家自家名次，不自行計算名次
 *   - 一次顯示一張榜，上一榜／下一榜循環切換
 *   - 輸出扁平 FlowView，key 與 lobby-ranking-board-main 版面節點 id 一一對應
 *   - 完整 4~10 名與分數留待年終揭曉；ViewModel 已遮蔽的欄位原樣顯示
 *
 * 文案一律經 t() 取得（ui.lobbyranking.* 與榜單標題 key），不寫死中文。
 * Unity 對照：Presenter。
 */
import type { LobbyRankingBoardView, DisplayCardItem } from '../../core/systems/annual_ranking/LobbyRankingBoardView';
import type { RankingContext } from '../../core/systems/annual_ranking/AnnualRankingTypes';

/** 版面上的榜單列數 = 前 3 名 ＋ 玩家自家名次 */
export const LOBBY_RANKING_ROWS = 4;

export interface LobbyRankingBoardDeps {
    view: LobbyRankingBoardView;
    /** 啟用中的榜單 id，依 ceremonyOrder 排序 */
    boardIds: () => string[];
    candidateIds: () => string[];
    playerGeneralIds: () => string[];
    context: () => RankingContext;
    /** generalId → 顯示名；沒給時直接顯示 generalId */
    nameOf?: (generalId: string) => string;
    t: (key: string, params?: Record<string, string | number>) => string;
}

export interface LobbyRankingBoardFlowView {
    texts: Record<string, string>;
    visible: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export class LobbyRankingBoardController {
    private _index = 0;

    constructor(private readonly _deps: LobbyRankingBoardDeps) {}

    /** 打開時回到第一張榜 */
    public reset(): void {
        this._index = 0;
    }

    public get boardCount(): number {
        return this._deps.boardIds().length;
    }

    public get currentBoardId(): string | null {
        const ids = this._deps.boardIds();
        return ids.length > 0 ? ids[this._index % ids.length] : null;
    }

    public prevBoard(): void {
        const n = this.boardCount;
        if (n > 0) this._index = (this._index + n - 1) % n;
    }

    public nextBoard(): void {
        const n = this.boardCount;
        if (n > 0) this._index = (this._index + 1) % n;
    }

    /** 目前榜的展示卡片（至多 LOBBY_RANKING_ROWS 張）；沒有榜時回空陣列 */
    public getCards(): DisplayCardItem[] {
        const boardId = this.currentBoardId;
        if (boardId === null) return [];
        const display = this._deps.view.getBoardDisplayCards(
            boardId,
            this._deps.candidateIds(),
            this._deps.playerGeneralIds(),
            this._deps.context()
        );
        return display.cards.slice(0, LOBBY_RANKING_ROWS);
    }

    public getFlowView(): LobbyRankingBoardFlowView {
        const boardId = this.currentBoardId;
        const display = boardId === null
            ? null
            : this._deps.view.getBoardDisplayCards(
                boardId,
                this._deps.candidateIds(),
                this._deps.playerGeneralIds(),
                this._deps.context()
            );
        const cards = display ? display.cards.slice(0, LOBBY_RANKING_ROWS) : [];
        const total = this.boardCount;
        const t = this._deps.t;
        const nameOf = this._deps.nameOf ?? ((id: string) => id);

        const texts: Record<string, string> = {
            lrbTitle: t('ui.lobbyranking.title'),
            lrbNotice: t('ui.lobbyranking.notice'),
            // 設定檔的 titleKey 不帶 "ui." 前綴（如 ceremony.board.kills.title），翻譯鍵在 i18n 內為 ui.ceremony.*
            lrbBoardTitle: display && display.titleKey
                ? t(display.titleKey.startsWith('ui.') ? display.titleKey : `ui.${display.titleKey}`)
                : '',
            lrbPage: total > 0 ? t('ui.lobbyranking.page', { index: this._index + 1, total }) : '',
            lrbEmpty: cards.length === 0 ? t('ui.lobbyranking.empty') : '',
            btnPrevBoardLabel: t('ui.lobbyranking.prev'),
            btnNextBoardLabel: t('ui.lobbyranking.next'),
            btnCloseLabel: t('ui.lobbyranking.close'),
        };
        const visible: Record<string, boolean> = {};
        for (let i = 0; i < LOBBY_RANKING_ROWS; i++) {
            const card = cards[i];
            texts[`lrbRow${i}`] = card
                ? [card.rankText, nameOf(card.generalId), card.scoreText, card.trendText].join('｜')
                    + (card.isPlayer ? `（${t('ui.lobbyranking.mine')}）` : '')
                : '';
            visible[`lrbRow${i}`] = card !== undefined;
        }
        visible.lrbEmpty = cards.length === 0;

        const enabled: Record<string, boolean> = {
            btnPrevBoard: total > 1,
            btnNextBoard: total > 1,
            btnClose: true,
        };
        return { texts, visible, enabled };
    }
}
