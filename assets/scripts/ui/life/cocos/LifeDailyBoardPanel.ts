/**
 * LifeDailyBoardPanel — 生活圈左上角「今日大街告示板」（畫面；內容由 LifeDailyBoardModel 組好）
 *
 * 版面：左上角一塊底板，第一列日期，其下最多 BOARD_MAX_LINES 條看點。
 * 點一條：有跳轉目標就呼叫 onJump(sceneId)，沒有就只顯示。
 * 刷新：呼叫 refresh()（時段或季度變動時）；換畫面大小呼叫 layout(w, h)。
 */
import { Color, Label, Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { EMPTY_GROCERY_MARKET, parseGroceryShopConfig } from '../../../core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../../../core/economy/SeasonalPriceDrift';
import groceryShopJson from '../../../../resources/data/grocery-shop.json';
import seasonalPriceJson from '../../../../resources/data/seasonal-price-drift.provisional.json';
import {
    BOARD_MAX_LINES, buildDailyBoard, buildMarketRows,
} from '../LifeDailyBoardModel';
import type { BoardRosterEntry, DailyBoardLine } from '../LifeDailyBoardModel';
import type { Translate } from './LifePanelView';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface LifeDailyBoardDeps {
    readonly t: Translate;
    /** 生活層季度序號 */
    readonly quarter: () => number;
    /** 生活層時段序號 */
    readonly slotSeq: () => number;
    /** 目前作息名單（已解析顯示名） */
    readonly roster: () => readonly BoardRosterEntry[];
    /** 點看點條時的跳轉（由生活圈場景切換） */
    readonly onJump: (sceneId: string) => void;
}

const MARGIN_REL = 0.012;
const BOARD_W_REL = 0.24;
const HEADER_H_REL = 0.06;
const ROW_H_REL = 0.052;
const PAD_REL = 0.008;
const MIN_BOARD_W = 300;
const MAX_BOARD_W = 460;

const GROCERY_CFG = parseGroceryShopConfig(groceryShopJson);
const SEASONAL_CFG = parseSeasonalPriceConfig(seasonalPriceJson);

interface RowView {
    readonly box: Node;
    readonly label: Label;
    sceneId: string | null;
}

export class LifeDailyBoardPanel {
    private readonly root: Node;
    private readonly bg: Node;
    private readonly headerBox: Node;
    private readonly header: Label;
    private readonly rows: RowView[] = [];

    private constructor(host: Node, private readonly deps: LifeDailyBoardDeps) {
        this.root = newUiNode('LifeDailyBoard', host);
        this.bg = makeBox(this.root, 'Bg', hexToColor('1E2A36', 200));
        this.bg.on(Node.EventType.TOUCH_START, () => undefined);
        this.headerBox = newUiNode('Header', this.bg);
        this.header = makeLabel(this.headerBox, 'Text', 24, new Color(255, 236, 170, 255), 'left');
        for (let i = 0; i < BOARD_MAX_LINES; i++) {
            const box = makeBox(this.bg, `Line${i}`, hexToColor('2C3E50', 220));
            const label = makeLabel(box, 'Text', 22, new Color(245, 245, 245, 255), 'left');
            const row: RowView = { box, label, sceneId: null };
            box.on(Node.EventType.TOUCH_END, () => {
                if (row.sceneId) this.deps.onJump(row.sceneId);
            });
            this.rows.push(row);
        }
    }

    /** 掛在生活圈場景節點下，回傳面板實例；之後由場景呼叫 layout／refresh。 */
    public static mount(host: Node, deps: LifeDailyBoardDeps): LifeDailyBoardPanel {
        const panel = new LifeDailyBoardPanel(host, deps);
        panel.refresh();
        return panel;
    }

    /** 依視窗大小放到左上角（host 座標，原點＝畫面中心；子節點以左下角為錨點） */
    public layout(viewW: number, viewH: number): void {
        const short = Math.min(viewW, viewH);
        const boardW = Math.min(MAX_BOARD_W, Math.max(MIN_BOARD_W, viewW * BOARD_W_REL));
        const headerH = Math.max(28, short * HEADER_H_REL);
        const rowH = Math.max(30, short * ROW_H_REL);
        const pad = Math.max(6, short * PAD_REL);
        const boardH = pad + headerH + BOARD_MAX_LINES * (rowH + pad);
        const margin = viewW * MARGIN_REL;
        const left = -viewW / 2 + margin;
        const top = viewH / 2 - margin;
        placeBox(this.bg, left, top - boardH, boardW, boardH);
        placeBox(this.headerBox, pad, boardH - pad - headerH, boardW - pad * 2, headerH);
        fitLabel(this.header, boardW - pad * 2, headerH, 0);
        this.rows.forEach((row, i) => {
            const y = pad + (BOARD_MAX_LINES - 1 - i) * (rowH + pad);
            placeBox(row.box, pad, y, boardW - pad * 2, rowH);
            fitLabel(row.label, boardW - pad * 2, rowH, pad);
        });
    }

    /** 重算內容（市集季價、大街名將、美女大會倒數） */
    public refresh(): void {
        const svc = services();
        const market = buildMarketRows(GROCERY_CFG, SEASONAL_CFG, svc.session.groceryMarket ?? EMPTY_GROCERY_MARKET, svc.session.gameTime.currentSeason);
        const view = buildDailyBoard({
            quarter: this.deps.quarter(),
            slotSeq: this.deps.slotSeq(),
            market,
            roster: this.deps.roster(),
        }, this.deps.t);
        this.header.string = view.dateText;
        this.rows.forEach((row, i) => {
            const line: DailyBoardLine | undefined = view.lines[i];
            row.box.active = !!line;
            row.sceneId = line ? line.sceneId : null;
            if (line) row.label.string = line.text;
        });
    }
}
