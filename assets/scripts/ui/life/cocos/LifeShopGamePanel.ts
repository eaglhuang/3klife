// @spec-source → 市井店面小玩法（#3116 雛型移植）；PROG-2-10795
/**
 * LifeShopGamePanel — 市井大街店面小玩法的 Cocos 畫面端（每店玩一次，看結果）
 *
 * 判定與抽題全在 ui/life/LifeShopGameLogic.ts（純邏輯）；數值與文字 key 來自
 * resources/data/life-shop-games.json。這裡只負責：
 *  - 版面以父節點比例（0～1）定位，節點一次建好（重用，不逐次新增）；
 *  - 四種玩法的手感（計時擺動、布莊閃色、客棧點房、書坊對調）；
 *  - 結算頁：呼叫 settle 寫入熟練度（GameSession）與銀兩／物品（reward.claim），再顯示實際入帳結果。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import shopGamesJson from '../../../../resources/data/life-shop-games.json';
import {
    bestValue, bookDeal, bookTier, innDeal, innHas, innTier, isSorted, packBreakdown, packSum, packTier, pourAdd, pourAmount, pourTier,
    sequenceDeal, sequenceTier, swapped, timingPos, timingTier,
} from '../LifeShopGameLogic';
import type { PackBreakdown, PourCfg, Range, Room, ShopTier } from '../LifeShopGameLogic';
import { PHONE_MIN_FONT, fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import { uxNeedsLatinWrap } from '../../coreux/UxDraw';
import { centeredPanel } from '../LifePortraitLayout';
import { ShopGameExit } from '../LifeShopGameExit';
import type { Translate } from './LifePanelView';
import type { ShopGainDef, ShopSettleResult } from '../LifeShopGameSettle';

export type ShopGameKind = 'timing' | 'sequence' | 'match' | 'reorder' | 'pour' | 'pack';

export interface ShopGameDef {
    game: ShopGameKind;
    lineKey: string;
    helpKey: string;
    good?: Range;
    ok?: Range;
    colorKeys?: string[];
    length?: number;
    rooms?: { nameKey: string; tags: string[] }[];
    tagKeys?: Record<string, string>;
    rounds?: number;
    boardSize?: number;
    volumeKeys?: string[];
    thr?: { good: number; max: number };
    /** 茶樓：水位上限與每次加水量（水位 0～cap，好／可接受區間沿用 good／ok） */
    cap?: number;
    amount?: Range;
    /** 雜貨鋪：背籃容量、物品與裝值占最佳值的比例門檻 */
    items?: { nameKey: string; w: number; v: number }[];
    ratio?: { good: number; ok: number };
    /** 熟練度寫入的生活技能；null＝無對應技能 */
    skill?: string | null;
    gain: Record<ShopTier, ShopGainDef>;
}

const SHOP_DEFS: Record<string, ShopGameDef> = (shopGamesJson as unknown as { shops: Record<string, ShopGameDef> }).shops;

/** 該市井場景是否有店面小玩法（沒有就只顯示店家一句話） */
export function shopGameOf(sceneId: string): ShopGameDef | undefined {
    return SHOP_DEFS[sceneId];
}

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(44, 30, 22, 245);
const C_BTN = new Color(70, 110, 170, 255);
const C_TILE = new Color(88, 64, 46, 255);
const C_TILE_SEL = new Color(214, 160, 60, 255);
const C_TILE_DONE = new Color(60, 120, 80, 255);
const C_TILE_BAD = new Color(150, 60, 50, 255);
const C_TRACK = new Color(24, 28, 40, 255);
const C_ZONE_OK = new Color(200, 170, 80, 255);
const C_ZONE_GOOD = new Color(230, 80, 50, 255);
/** 茶館加水：四語說明都寫「綠色區間」，好區間用綠色（鐵匠鋪說明寫紅線，維持紅色） */
const C_ZONE_POUR = new Color(86, 190, 104, 255);
const C_MARK = new Color(255, 240, 190, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_BODY = new Color(240, 236, 228, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const C_SUB = new Color(200, 170, 120, 255);
/** 布莊四色（依 colorKeys 順序） */
const THREAD_COLORS = [new Color(176, 52, 44, 255), new Color(52, 96, 176, 255), new Color(214, 178, 64, 255), new Color(52, 52, 56, 255)];
const THREAD_LIT = [new Color(255, 130, 116, 255), new Color(120, 170, 255, 255), new Color(255, 236, 130, 255), new Color(120, 120, 130, 255)];
const TILE_POOL = 8;

const { ccclass } = _decorator;

@ccclass('LifeShopGamePanel')
export class LifeShopGamePanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private settle: ((tier: ShopTier, playId: string) => Promise<ShopSettleResult>) | null = null;
    private playId = '';
    private def!: ShopGameDef;
    private shopId = '';
    /** 離開／結算狀態（純邏輯）：離開只生效一次，結算只送一次 */
    private readonly exit = new ShopGameExit();
    private get finished(): boolean { return this.exit.isFinished || this.exit.isClosed; }

    private titleLb!: Label;
    private lineLb!: Label;
    private helpLb!: Label;
    private statusLb!: Label;
    private area!: Node;
    private actionBtn!: Node;
    private actionLb!: Label;
    private resultPage!: Node;
    private resultTierLb!: Label;
    private resultMsgLb!: Label;
    private resultGainLb!: Label;
    private resultItemLb!: Label;
    private resultDetailLb!: Label;
    private resultStatLb!: Label;
    private resultComboLb!: Label;
    private resultNoteLb!: Label;
    private stopBtn!: Node;
    private stopLb!: Label;

    private tiles: Node[] = [];
    private tileLbs: Label[] = [];
    private tileOn: boolean[] = [];
    private timingTrack!: Node;
    private timingOk!: Node;
    private timingGood!: Node;
    private timingMark!: Node;
    private timingOn = false;
    private elapsedMs = 0;
    private markPos = 0;

    // 玩法狀態
    private seq: number[] = [];
    private seqK = 0;
    private seqPhase: 'show' | 'input' | 'done' = 'show';
    private deal: { board: Room[]; needs: string[] } = { board: [], needs: [] };
    private matchK = 0;
    private matchCorrect = 0;
    private matchWrong = 0;
    private order: number[] = [];
    private sel = -1;
    private swaps = 0;
    private pourLevel = 0;
    private pourOn = false;
    private packChosen: number[] = [];
    /** 雜貨鋪收籃時的明細（結果頁逐項列出） */
    private packResult: PackBreakdown | null = null;

    /**
     * 開啟店面小玩法：掛在 parent 底下、覆蓋整個 parent；離開即銷毀根節點。
     * 只需要一次：玩完顯示結果，按離開回到大街。
     */
    public static open(
        parent: Node, t: Translate, sceneId: string, onClose: () => void,
        settle?: (tier: ShopTier, playId: string) => Promise<ShopSettleResult>,
    ): LifeShopGamePanel | null {
        const def = shopGameOf(sceneId);
        if (!def) return null;
        const root = newUiNode('LifeShopGame', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        // 根節點錨點為左下角；父節點錨點若在中心，需位移到覆蓋父節點
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeShopGamePanel);
        panel.init(t, () => { if (root.isValid) root.destroy(); onClose(); }, sceneId, def, settle ?? null);
        return panel;
    }

    public init(t: Translate, onClose: () => void, sceneId: string, def: ShopGameDef, settle: ((tier: ShopTier, playId: string) => Promise<ShopSettleResult>) | null = null): void {
        this.t = t;
        this.onClose = onClose;
        this.settle = settle;
        this.playId = `${Date.now()}`;
        this.shopId = sceneId;
        this.def = def;
        this.build();
        this.startGame();
    }

    // ───────────────────────────── 建構 ─────────────────────────────

    /** 以父節點尺寸的比例定位：fx/fy 為左下角、fw/fh 為寬高（0～1）。 */
    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    private label(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, size: number, color: Color): Label {
        const box = newUiNode(name, parent);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', size, color, 'center');
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        return lb;
    }

    private button(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, color: Color, onTap: () => void): { box: Node; lb: Label } {
        const box = makeBox(parent, name, color);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', PHONE_MIN_FONT, C_TEXT);
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        box.on(Node.EventType.TOUCH_END, onTap);
        return { box, lb };
    }

    private build(): void {
        const root = this.node;
        // 遮罩與卡片：吃掉點擊，點外面不關
        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        this.place(scrim, 0, 0, 1, 1);
        scrim.on(Node.EventType.TOUCH_START, () => undefined);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const card = makeBox(root, 'Card', C_CARD);
        const rootUi = root.getComponent(UITransform)!;
        const cr = centeredPanel(rootUi.width, rootUi.height, 0.6, 0.8, 1.1);
        placeBox(card, cr.x, cr.y, cr.w, cr.h);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        // 右上角離開鈕：至少 44 CSS px（CSS px＝短邊÷390），標題列讓出它的位置
        const cardW = cr.w;
        const cardH = cr.h;
        const css = Math.min(rootUi.width, rootUi.height) / 390;
        const tapW = Math.min(cardW * 0.4, 44 * css);
        const tapH = Math.min(cardH * 0.2, 44 * css);
        const margin = Math.min(cardW, cardH) * 0.02;
        this.titleLb = this.label(card, 'Title', 0.06, 0.88, Math.max(0.3, 0.88 - (tapW + margin * 2) / cardW), 0.09, 40, C_GOLD);
        const close = this.button(card, 'Close', 1 - (tapW + margin) / cardW, 1 - (tapH + margin) / cardH, tapW / cardW, tapH / cardH, C_BTN, () => this.leave());
        close.lb.string = this.t('life.street_shop.close');
        this.lineLb = this.label(card, 'Line', 0.06, 0.78, 0.88, 0.08, 28, C_BODY);
        this.helpLb = this.label(card, 'Help', 0.06, 0.68, 0.88, 0.09, 24, C_SUB);
        this.helpLb.enableWrapText = true;

        // 玩法區（頁一）
        this.area = newUiNode('Area', card);
        this.place(this.area, 0.06, 0.2, 0.88, 0.46);
        this.statusLb = this.label(card, 'Status', 0.06, 0.13, 0.88, 0.06, 26, C_BODY);
        const act = this.button(card, 'Action', 0.3, 0.02, 0.4, 0.09, C_BTN, () => this.onAction());
        this.actionBtn = act.box;
        this.actionLb = act.lb;
        const stop = this.button(card, 'Stop', 0.52, 0.02, 0.4, 0.09, C_BTN, () => this.onStop());
        this.stopBtn = stop.box;
        this.stopLb = stop.lb;
        this.stopBtn.active = false;

        this.buildTiles();
        this.buildTiming();

        // 結算頁（頁二）：蓋在玩法區之上
        this.resultPage = newUiNode('Result', card);
        this.place(this.resultPage, 0, 0, 1, 1);
        this.resultTierLb = this.label(this.resultPage, 'Tier', 0.06, 0.78, 0.88, 0.11, 44, C_GOLD);
        this.resultMsgLb = this.label(this.resultPage, 'Msg', 0.06, 0.68, 0.88, 0.09, 26, C_BODY);
        this.resultDetailLb = this.label(this.resultPage, 'Detail', 0.06, 0.57, 0.88, 0.10, 24, C_BODY);
        this.resultStatLb = this.label(this.resultPage, 'Stat', 0.06, 0.48, 0.88, 0.08, 22, C_SUB);
        this.resultGainLb = this.label(this.resultPage, 'Gain', 0.06, 0.38, 0.88, 0.09, 28, C_GOLD);
        this.resultComboLb = this.label(this.resultPage, 'Combo', 0.06, 0.29, 0.88, 0.08, 24, C_BODY);
        this.resultItemLb = this.label(this.resultPage, 'Item', 0.06, 0.20, 0.88, 0.08, 24, C_BODY);
        this.resultNoteLb = this.label(this.resultPage, 'Note', 0.06, 0.145, 0.88, 0.055, 20, C_SUB);
        // 離開鈕與物品行：Label 預設字是「label」，沒設字會直接顯示在畫面上，玩家與實跑腳本都找不到離開鈕
        const leave = this.button(this.resultPage, 'Leave', 0.3, 0.02, 0.4, 0.11, C_BTN, () => this.leave());
        leave.lb.string = this.t('life.shop_game.leave');
        this.resultItemLb.string = '';
        this.resultDetailLb.string = '';
        this.resultStatLb.string = '';
        this.resultComboLb.string = '';
        this.resultPage.active = false;
    }

    private buildTiles(): void {
        for (let i = 0; i < TILE_POOL; i++) {
            const box = makeBox(this.area, `Tile${i}`, C_TILE);
            const lb = makeLabel(box, 'Text', PHONE_MIN_FONT, C_TEXT);
            this.tiles.push(box);
            this.tileLbs.push(lb);
            this.tileOn.push(false);
            box.on(Node.EventType.TOUCH_END, () => this.onTile(i));
            box.active = false;
        }
    }

    private buildTiming(): void {
        this.timingTrack = makeBox(this.area, 'Track', C_TRACK);
        this.timingOk = makeBox(this.timingTrack, 'ZoneOk', C_ZONE_OK);
        this.timingGood = makeBox(this.timingTrack, 'ZoneGood', C_ZONE_GOOD);
        this.timingMark = makeBox(this.timingTrack, 'Mark', C_MARK);
        this.timingTrack.active = false;
    }

    // ───────────────────────────── 流程 ─────────────────────────────

    /** 不可叫 start：引擎會在第一幀自動呼叫同名函式，會害整局重發一次 */
    private startGame(): void {
        const t = this.t;
        this.titleLb.string = t(`life.scene.${this.shopId}`);
        this.lineLb.string = t(this.def.lineKey);
        this.helpLb.string = t(this.def.helpKey);
        this.actionBtn.active = false;
        this.stopBtn.active = false;
        this.hideTiles();
        this.timingTrack.active = false;
        switch (this.def.game) {
            case 'timing': this.startTiming(); break;
            case 'sequence': this.startSequence(); break;
            case 'match': this.startMatch(); break;
            case 'reorder': this.startReorder(); break;
            case 'pour': this.startPour(); break;
            case 'pack': this.startPack(); break;
        }
    }

    private hideTiles(): void {
        for (let i = 0; i < TILE_POOL; i++) this.tiles[i].active = false;
    }

    /** 依格數排成網格（座標為 area 的 0～1 比例） */
    private layoutTiles(n: number, cols: number): void {
        const rows = Math.ceil(n / cols);
        const gap = 0.03;
        for (let i = 0; i < n; i++) {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const fx = c / cols + gap / 2;
            const fy = 1 - (r + 1) / rows + gap / 2;
            const fw = 1 / cols - gap;
            const fh = 1 / rows - gap;
            const box = this.tiles[i];
            box.active = true;
            this.placeIn(box, this.area, fx, fy, fw, fh);
            const lb = this.tileLbs[i];
            const ui = box.getComponent(UITransform)!;
            fitLabel(lb, ui.width, ui.height);
        }
    }

    private placeIn(n: Node, parent: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = parent.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    // 茶樓斟茶：每點一下加一段水量，水位落在好區間時收壺；溢出即失敗
    private startPour(): void {
        this.timingTrack.active = true;
        setBoxColor(this.timingGood, C_ZONE_POUR);
        this.placeIn(this.timingTrack, this.area, 0.05, 0.3, 0.9, 0.3);
        const place = (n: Node, r: Range) => {
            this.placeIn(n, this.timingTrack, r[0] / 100, 0, (r[1] - r[0]) / 100, 1);
        };
        if (this.def.ok) place(this.timingOk, this.def.ok);
        if (this.def.good) place(this.timingGood, this.def.good);
        this.placeIn(this.timingMark, this.timingTrack, 0, 0, 0.012, 1);
        this.pourLevel = 0;
        this.pourOn = true;
        this.place(this.actionBtn, 0.08, 0.02, 0.4, 0.09);
        this.place(this.stopBtn, 0.52, 0.02, 0.4, 0.09);
        this.actionLb.string = this.t('life.shop_game.pour.add');
        this.stopLb.string = this.t('life.shop_game.pour.stop');
        this.actionBtn.active = true;
        this.stopBtn.active = true;
        this.refreshPour();
    }

    private pourCfg(): PourCfg {
        return { cap: this.def.cap ?? 100, good: this.def.good ?? [0, 0], ok: this.def.ok ?? [0, 0] };
    }

    private refreshPour(): void {
        const cap = this.def.cap ?? 100;
        const x = Math.min(1, this.pourLevel / cap);
        this.placeIn(this.timingMark, this.timingTrack, x - 0.006, 0, 0.012, 1);
        this.statusLb.string = this.t('life.shop_game.pour.level', String(Math.round(this.pourLevel)), String(cap));
    }

    // 雜貨鋪打包：點物品放進籃子（不能超重），按收籃結算
    private startPack(): void {
        const items = this.def.items ?? [];
        this.packChosen = [];
        this.layoutTiles(items.length, 4);
        items.forEach((it, i) => {
            this.tileOn[i] = true;
            this.tileLbs[i].string = `${this.t(it.nameKey)}\n${this.t('life.shop_game.pack.info', String(it.w), String(it.v))}`;
        });
        this.place(this.actionBtn, 0.3, 0.02, 0.4, 0.09);
        this.actionLb.string = this.t('life.shop_game.pack.done');
        this.actionBtn.active = true;
        this.refreshPack();
    }

    private tapPack(i: number): void {
        const items = this.def.items ?? [];
        const at = this.packChosen.indexOf(i);
        if (at >= 0) {
            this.packChosen.splice(at, 1);
        } else {
            const trial = [...this.packChosen, i];
            if (packSum(trial, items, this.def.cap ?? 0).over) {
                this.statusLb.string = this.t('life.shop_game.pack.full');
                return;
            }
            this.packChosen = trial;
        }
        this.refreshPack();
    }

    private refreshPack(): void {
        const items = this.def.items ?? [];
        const cap = this.def.cap ?? 0;
        items.forEach((_, i) => setBoxColor(this.tiles[i], this.packChosen.includes(i) ? C_TILE_SEL : C_TILE));
        const s = packSum(this.packChosen, items, cap);
        this.statusLb.string = this.t('life.shop_game.pack.load', String(s.weight), String(cap));
    }

    // 計時敲擊（鍛造）
    private startTiming(): void {
        this.timingTrack.active = true;
        this.elapsedMs = 0;
        this.timingOn = true;
        const def = this.def;
        // 先定軌道大小，區間與指針才能以軌道為基準定位
        this.placeIn(this.timingTrack, this.area, 0.05, 0.3, 0.9, 0.3);
        const place = (n: Node, r: Range) => {
            this.placeIn(n, this.timingTrack, r[0] / 100, 0, (r[1] - r[0]) / 100, 1);
        };
        if (def.ok) place(this.timingOk, def.ok);
        if (def.good) place(this.timingGood, def.good);
        this.placeIn(this.timingMark, this.timingTrack, 0, 0, 0.012, 1);
        this.place(this.actionBtn, 0.3, 0.02, 0.4, 0.09);
        this.actionLb.string = this.t('life.shop_game.hit');
        this.actionBtn.active = true;
        this.statusLb.string = '';
    }

    // 布莊：先看閃色順序，再照樣點回去
    private startSequence(): void {
        const def = this.def;
        const count = def.colorKeys?.length ?? 0;
        const length = def.length ?? 0;
        this.seq = sequenceDeal(count, length, Math.random);
        this.seqK = 0;
        this.seqPhase = 'show';
        this.layoutTiles(count, count);
        for (let i = 0; i < count; i++) {
            this.tileLbs[i].string = this.t((def.colorKeys ?? [])[i]);
            setBoxColor(this.tiles[i], THREAD_COLORS[i % THREAD_COLORS.length]);
            // 點擊是否有效由 seqPhase 決定（看示範時不收點擊）
            this.tileOn[i] = true;
        }
        this.statusLb.string = this.t('life.shop_game.watch');
        this.showStep(0);
    }

    private showStep(n: number): void {
        if (n >= this.seq.length) {
            this.scheduleOnce(() => {
                this.seqPhase = 'input';
                this.statusLb.string = this.t('life.shop_game.your_turn');
            }, 0.4);
            return;
        }
        this.scheduleOnce(() => {
            this.flash(this.seq[n]);
            this.scheduleOnce(() => this.showStep(n + 1), 0.48);
        }, 0.3);
    }

    private flash(idx: number): void {
        setBoxColor(this.tiles[idx], THREAD_LIT[idx % THREAD_LIT.length]);
        this.scheduleOnce(() => setBoxColor(this.tiles[idx], THREAD_COLORS[idx % THREAD_COLORS.length]), 0.42);
    }

    // 客棧配房
    private startMatch(): void {
        const def = this.def;
        const rooms = (def.rooms ?? []).map((r) => ({ name: this.t(r.nameKey), tags: r.tags }));
        const rounds = def.rounds ?? 0;
        const deal = innDeal(rooms, rounds, def.boardSize ?? rooms.length, Math.random);
        this.deal = { board: deal.board, needs: deal.needs };
        this.matchK = 0;
        this.matchCorrect = 0;
        this.matchWrong = 0;
        const n = deal.board.length;
        this.layoutTiles(n, n <= 4 ? n : 3);
        deal.board.forEach((room, i) => {
            this.tileOn[i] = true;
            setBoxColor(this.tiles[i], C_TILE);
            this.tileLbs[i].string = `${room.name}\n${room.tags.map((tg) => this.tagName(tg)).join('・')}`;
        });
        this.showNeed();
    }

    private tagName(tag: string): string {
        const key = this.def.tagKeys?.[tag];
        return key ? this.t(key) : tag;
    }

    private showNeed(): void {
        const rounds = this.def.rounds ?? 0;
        const need = this.tagName(this.deal.needs[this.matchK] ?? '');
        this.statusLb.string = this.t('life.shop_game.need', need, String(this.matchK + 1), String(rounds));
    }

    // 書坊排書
    private startReorder(): void {
        const def = this.def;
        const count = def.volumeKeys?.length ?? 0;
        this.order = bookDeal(count, Math.random);
        this.sel = -1;
        this.swaps = 0;
        this.layoutTiles(count, count);
        this.renderReorder();
    }

    private renderReorder(): void {
        const def = this.def;
        const count = this.order.length;
        for (let pos = 0; pos < count; pos++) {
            const vol = this.order[pos];
            this.tileLbs[pos].string = this.t((def.volumeKeys ?? [])[vol]);
            setBoxColor(this.tiles[pos], pos === this.sel ? C_TILE_SEL : C_TILE);
            this.tileOn[pos] = true;
        }
        const hint = this.sel >= 0 ? ' ' + this.t('life.shop_game.swap_next') : '';
        this.statusLb.string = this.t('life.shop_game.swaps', String(this.swaps)) + hint;
    }

    // ───────────────────────────── 輸入 ─────────────────────────────

    private onAction(): void {
        if (this.finished) return;
        if (this.def.game === 'pour') { this.pourOnce(); return; }
        if (this.def.game === 'pack') { this.packDone(); return; }
        if (!this.timingOn) return;
        this.timingOn = false;
        this.actionBtn.active = false;
        const tier = timingTier(this.markPos, { good: this.def.good ?? [0, 0], ok: this.def.ok ?? [0, 0] });
        this.finish(tier);
    }

    private pourOnce(): void {
        if (!this.pourOn) return;
        this.pourLevel = pourAdd(this.pourLevel, pourAmount(this.def.amount ?? [0, 0], Math.random));
        if (this.pourLevel > (this.def.cap ?? 100)) {
            this.pourOn = false;
            this.actionBtn.active = false;
            this.stopBtn.active = false;
            this.refreshPour();
            this.statusLb.string = this.t('life.shop_game.pour.over');
            this.scheduleOnce(() => this.finish('bad'), 0.5);
            return;
        }
        this.refreshPour();
    }

    private onStop(): void {
        if (this.finished || !this.pourOn) return;
        this.pourOn = false;
        this.finish(pourTier(this.pourLevel, this.pourCfg()));
    }

    private packDone(): void {
        if (this.finished) return;
        const items = this.def.items ?? [];
        const cap = this.def.cap ?? 0;
        const s = packSum(this.packChosen, items, cap);
        this.packResult = packBreakdown(this.packChosen, items, cap);
        this.finish(packTier(s.value, bestValue(items, cap), this.def.ratio ?? { good: 1, ok: 1 }));
    }

    private onTile(i: number): void {
        if (this.finished || !this.tileOn[i]) return;
        switch (this.def.game) {
            case 'pack': this.tapPack(i); break;
            case 'sequence': this.tapSequence(i); break;
            case 'match': this.tapMatch(i); break;
            case 'reorder': this.tapReorder(i); break;
            default: break;
        }
    }

    private tapSequence(i: number): void {
        if (this.seqPhase !== 'input') return;
        this.flash(i);
        if (i === this.seq[this.seqK]) {
            this.seqK++;
            if (this.seqK >= this.seq.length) {
                this.seqPhase = 'done';
                this.statusLb.string = this.t('life.shop_game.your_turn');
                this.scheduleOnce(() => this.finish(sequenceTier(this.seqK, this.seq.length)), 0.5);
            }
            return;
        }
        this.seqPhase = 'done';
        this.statusLb.string = this.t('life.shop_game.wrong');
        const tier = sequenceTier(this.seqK, this.seq.length);
        this.scheduleOnce(() => this.finish(tier), 0.5);
    }

    private tapMatch(i: number): void {
        const room = this.deal.board[i];
        const rounds = this.def.rounds ?? 0;
        const need = this.deal.needs[this.matchK];
        if (innHas(room, need)) {
            this.matchCorrect++;
            this.matchK++;
            this.tileOn[i] = false;
            setBoxColor(this.tiles[i], C_TILE_DONE);
            this.tileLbs[i].string = `${room.name}\n${room.tags.map((tg) => this.tagName(tg)).join('・')}\n${this.tf('life.shop_game.inn.settled', '已安頓')}`;
            if (this.matchK >= rounds) {
                this.finish(innTier(this.matchCorrect, rounds, this.matchWrong));
                return;
            }
            this.showNeed();
            return;
        }
        this.matchWrong++;
        setBoxColor(this.tiles[i], C_TILE_BAD);
        if (this.matchWrong >= 3) {
            this.finish(innTier(this.matchCorrect, rounds, this.matchWrong));
        }
    }

    private tapReorder(i: number): void {
        if (this.sel < 0) {
            this.sel = i;
            this.renderReorder();
            return;
        }
        if (this.sel === i) {
            this.sel = -1;
            this.renderReorder();
            return;
        }
        this.order = swapped(this.order, this.sel, i);
        this.sel = -1;
        this.swaps++;
        const thr = this.def.thr ?? { good: 0, max: 0 };
        if (isSorted(this.order)) {
            this.renderReorder();
            this.finish(bookTier(true, this.swaps, thr));
            return;
        }
        if (this.swaps >= thr.max) {
            this.finish(bookTier(false, this.swaps, thr));
            return;
        }
        this.renderReorder();
    }

    // ───────────────────────────── 結算 ─────────────────────────────

    private finish(tier: ShopTier): void {
        if (!this.exit.beginFinish()) return;
        this.hideTiles();
        this.timingTrack.active = false;
        this.actionBtn.active = false;
        this.stopBtn.active = false;
        this.lineLb.node.active = false;
        this.helpLb.node.active = false;
        const g = this.def.gain[tier];
        this.resultPage.active = true;
        this.resultTierLb.string = this.t(`life.shop_game.tier.${tier}`);
        this.resultMsgLb.string = this.t(g.msgKey);
        this.resultGainLb.string = this.t('life.shop_game.result.settling');
        this.resultNoteLb.string = '';
        this.showPackDetail();
        this.statusLb.string = '';
        if (!this.settle) { this.showSettled(null); return; }
        // 送出的結算照常入帳；離開後只是不再顯示結算頁
        void this.settle(tier, this.playId).then((r) => { if (!this.exit.isClosed) this.showSettled(r); }, () => { if (!this.exit.isClosed) this.showSettled(null); });
    }

    /** 翻譯；新鍵在翻譯管理員補譯前讀取端顯示中文原文 */
    private tf(key: string, zhTW: string): string {
        const r = this.t(key);
        return r !== key && r !== '' ? r : zhTW;
    }

    /** 結算結果：只顯示真的入帳的內容（次數用完或存檔被拒時說明沒有入帳） */
    private showSettled(r: ShopSettleResult | null): void {
        if (!r || r.refused) {
            const reason = r?.practice && !r.practice.ok ? r.practice.reason : undefined;
            if (r?.quotaExhausted) {
                // 沒有熟練度的店：講清楚沒拿到的是銀兩與物品
                this.resultGainLb.string = this.tf('life.shop_game.result.casual', '純玩玩：沒有銀兩與物品');
                this.resultNoteLb.string = this.tf('life.shop_game.result.casualNote', '本季次數已用完，這局只是玩玩；下一季再來。');
                return;
            }
            if (reason === 'quotaExhausted') {
                // 次數用完＝純玩玩：與練習面板同一套說明（沒有熟練度、沒有獎勵），缺譯時顯示中文
                this.resultGainLb.string = this.tf('life.practice.casual.result', '純玩玩：沒有獲得熟練度與材料');
                this.resultNoteLb.string = this.tf('life.practice.casual.note', '本季練習次數已用完，這局只是玩玩；下一季再來累積熟練度。');
                const noteW = this.resultNoteLb.node.getComponent(UITransform)?.width ?? 0;
                this.resultNoteLb.enableWrapText = noteW > 0 && uxNeedsLatinWrap(this.resultNoteLb.string, this.resultNoteLb.fontSize, noteW);
                return;
            }
            this.resultGainLb.string = this.t('life.shop_game.result.refused');
            this.resultNoteLb.string = this.t('life.shop_game.result.refusedNote');
            return;
        }
        this.showCombo(r);
        const parts: string[] = [];
        if (r.reward) parts.push(this.t('life.shop_game.result.silver', String(r.reward.silver)));
        if (r.practice && r.practice.ok) parts.push(this.t('life.shop_game.result.prof', String(r.practice.gained)));
        this.resultGainLb.string = parts.join('　');
        const items = r.reward?.items ?? [];
        if (items.length > 0) {
            const names = items.map((it) => `${this.t(`life.shop_game.item.${it.itemId}`)} ×${it.qty}`).join('、');
            this.resultItemLb.string = this.t('life.shop_game.result.item', names);
        }
        this.resultNoteLb.string = this.t(r.reward && r.reward.ok ? 'life.shop_game.result.saved' : 'life.shop_game.result.rewardFailed');
    }

    /** 雜貨鋪：逐項列出裝進籃的貨，總重與總值照各項加總 */
    private showPackDetail(): void {
        const b = this.packResult;
        if (!b || this.def.game !== 'pack') return;
        const items = this.def.items ?? [];
        this.resultDetailLb.string = b.lines.length > 0
            ? this.t('life.shop_game.result.packed', b.lines.map((l) => this.t(items[l.index].nameKey)).join('、'))
            : this.t('life.shop_game.result.packedNone');
        this.resultStatLb.string = this.t('life.shop_game.result.packStat',
            String(b.lines.length), String(b.weight), String(b.cap), String(b.value), String(b.best));
    }

    /** 連擊與每日首次：只顯示真的入帳的加成 */
    private showCombo(r: ShopSettleResult): void {
        const b = r.bonus;
        if (!b) return;
        const parts: string[] = [];
        if (b.streak > 0) parts.push(this.t('life.shop_game.result.combo', String(b.streak)));
        else parts.push(this.t('life.shop_game.result.comboBroke'));
        if (b.streakSilver > 0) parts.push(this.t('life.shop_game.result.comboBonus', String(b.streakSilver)));
        if (b.dailySilver > 0) parts.push(this.t('life.shop_game.result.dailyFirst', String(b.dailySilver)));
        this.resultComboLb.string = parts.join('　');
    }

    /** 離開（玩法中或結算頁都可按）：只生效一次；不再送結算，onClose 會銷毀面板（排程由引擎一併清掉） */
    private leave(): void {
        if (!this.exit.close()) return;
        this.timingOn = false;
        this.onClose();
    }

    // 計時：擺動條每幀推進
    public update(dt: number): void {
        if (!this.timingOn) return;
        this.elapsedMs += dt * 1000;
        this.markPos = timingPos(this.elapsedMs);
        const track = this.timingTrack.getComponent(UITransform)!;
        const mark = this.timingMark.getComponent(UITransform)!;
        const x = (this.markPos / 100) * track.width - mark.width / 2;
        this.timingMark.setPosition(x, 0, 0);
    }
}
