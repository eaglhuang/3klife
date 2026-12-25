/**
 * LifeCookingShopPanel — 食物店烹飪小遊戲的畫面（單人、三站：切、煮、上菜）
 *
 * 遊戲邏輯在 core/life/cooking/CookingShopGame.ts（純邏輯）；入口開關與獎勵在 CookingShopBridge。
 * 這裡只負責版面與按鈕：每 0.1 秒 tick 一次，結束後顯示成績，並把結果交給 onDone。
 * 第一版為靜態畫面（無 Q 頭動畫），文字 key 走 i18n，缺譯用中文 fallback。
 */
import { Color, Label, Node } from 'cc';
import { HOWTO_KEYS, howToLines, markHowToSeen, shouldAutoShowHowTo } from '../LifeHowTo';
import type { HintStorage } from '../LifeFirstVisitHint';
import { howToTr, makeHowToHelpButton, openHowToCard } from './LifeHowToCard';
import { createCookingShopGame, type CookingShopGame, type CookStation, type CookingShopResult } from '../../../core/life/cooking/CookingShopGame';
import type { CookingShopCfg } from '../../../core/life/cooking/CookingShopBridge';
import { makeBox, makeLabel, newUiNode, placeBox, fitLabel } from './LifeUiKit';
import { LifeFindButton } from './LifeFindButton';
import { cookingCardSize } from '../LifeCookingPanelLayout';

/** 開著的做菜面板：找人頁要蓋上來時暫停、關掉時收工（不結算）、找人頁關掉後接著做 */
export interface LifeCookingShopHandle {
    pauseForFind(): void;
    resumeAfterFind(): void;
    close(): void;
}

/** 面板上的找人鈕（有給才顯示）：t 為翻譯、onTap 為點擊後要開找人頁的動作 */
export interface CookingFindOpts {
    t: (key: string) => string;
    onTap: () => void;
}

export type CookingTr = (key: string, fallback: string) => string;

const TICK_SEC = 0.1;
const DISH_NAME_KEYS: Record<string, string> = { stew: '燉菜', noodle: '湯麵', stirfry: '炒菜' };

export class LifeCookingShopPanel implements LifeCookingShopHandle {
    /** 開一個覆蓋面板；結束（按收工）時呼叫 onDone(result) 並拆除 */
    /** held：個人錢包黃金（做菜結果列顯示「持有金幣 N 金」），不給就不顯示 */
    /** storage：說明卡「已看過」的本機偏好；不給＝無法記住，說明卡仍可顯示（每次進來都會自動跳） */
    /** find：給了就在面板上放共用「找人」鈕（不蓋文字與按鈕，只能蓋卡片底色） */
    static open(parent: Node, w: number, h: number, cfg: CookingShopCfg, tr: CookingTr, onDone: (result: CookingShopResult | null) => void, held?: () => number, storage?: HintStorage | null, find?: CookingFindOpts): LifeCookingShopHandle {
        const game: CookingShopGame = createCookingShopGame({ rng: Math.random, durationSec: cfg.durationSec });
        const panel = new LifeCookingShopPanel(parent, w, h, game, cfg, tr, onDone, held, storage ?? null, find ?? null);
        panel.build();
        return panel;
    }

    /** 找人頁開著：計時停住（畫面留著，找人頁蓋在上面） */
    public pauseForFind(): void {
        this.pausedForFind = true;
        this.stopTimer();
    }

    /** 找人頁關掉：若沒有說明卡擋著、也還沒收工，接著計時 */
    public resumeAfterFind(): void {
        this.pausedForFind = false;
        if (!this.howToOpen) this.startTimer();
    }

    /** 同關閉鈕：收工但不結算（找人「帶我去」時用） */
    public close(): void {
        this.finish();
    }

    private root: Node | null = null;
    /** 已收工或關閉：之後不再送結果 */
    private closed = false;
    private timer: ReturnType<typeof setInterval> | null = null;
    private info: Label | null = null;
    private queueLb: Label | null = null;
    private board: Label | null = null;
    private pot: Label | null = null;
    private resultLb: Label | null = null;
    private pausedForFind = false;
    private howToOpen = false;

    private constructor(
        private readonly parent: Node,
        private readonly w: number,
        private readonly h: number,
        private readonly game: CookingShopGame,
        private readonly cfg: CookingShopCfg,
        private readonly tr: CookingTr,
        private readonly onDone: (result: CookingShopResult | null) => void,
        private readonly held?: () => number,
        private readonly storage: HintStorage | null = null,
        private readonly find: CookingFindOpts | null = null,
    ) {}

    private build(): void {
        const root = newUiNode('CookingShopPanel', this.parent);
        this.root = root;
        const scrim = makeBox(root, 'Scrim', new Color(0, 0, 0, 170));
        placeBox(scrim, -this.w / 2, -this.h / 2, this.w, this.h);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        // 有找人鈕時卡片讓出右下角（見 LifeCookingPanelLayout）
        const { w: cardW, h: cardH } = cookingCardSize(this.w, this.h, !!this.find);
        const card = makeBox(root, 'Card', new Color(44, 30, 22, 245));
        placeBox(card, -cardW / 2, -cardH / 2, cardW, cardH);

        const title = makeLabel(card, 'Title', 40, new Color(255, 214, 120, 255));
        // 右上角關閉鈕（至少 44 CSS px）：標題與「？」讓出位置
        const css = Math.min(this.w, this.h) / 390;
        const tap = Math.min(Math.min(cardW, cardH) * 0.2, 44 * css);
        const gap = 8;
        placeBox(title.node, cardW * 0.05, cardH * 0.9, Math.max(cardW * 0.3, cardW * 0.9 - tap - gap * 2), cardH * 0.07);
        title.string = this.tr('life.cooking.title', '食物店・做菜');

        this.info = this.label(card, 'Info', cardW * 0.05, cardH * 0.82, cardW * 0.9, cardH * 0.06, 30);
        this.queueLb = this.label(card, 'Queue', cardW * 0.05, cardH * 0.68, cardW * 0.9, cardH * 0.12, 28);
        this.board = this.label(card, 'Board', cardW * 0.05, cardH * 0.56, cardW * 0.9, cardH * 0.08, 28);
        this.pot = this.label(card, 'Pot', cardW * 0.05, cardH * 0.46, cardW * 0.9, cardH * 0.08, 28);
        this.resultLb = this.label(card, 'Result', cardW * 0.05, cardH * 0.3, cardW * 0.9, cardH * 0.14, 32);

        const stations: { id: CookStation; key: string; fb: string; sym: string }[] = [
            { id: 'cut', key: 'life.cooking.station.cut', fb: '切', sym: '■' },
            { id: 'cook', key: 'life.cooking.station.cook', fb: '下鍋', sym: '▼' },
            { id: 'serve', key: 'life.cooking.station.serve', fb: '上菜', sym: '→' },
        ];
        stations.forEach((s, i) => {
            const bw = cardW * 0.27;
            const x = cardW * 0.05 + i * cardW * 0.3;
            this.button(card, `Station_${s.id}`, x, cardH * 0.14, bw, cardH * 0.1, `${s.sym} ${this.tr(s.key, s.fb)}`, () => this.game.pressStation(s.id));
        });
        this.button(card, 'Done', cardW * 0.25, cardH * 0.03, cardW * 0.5, cardH * 0.08, this.tr('life.cooking.done', '收工'), () => this.finish());

        this.refresh();
        // 「？」鈕：隨時重看說明（看說明時暫停計時）；第一次進來自動先彈出，關掉才開始計時（PROG-2-12535）
        this.button(card, 'Close', cardW - tap - gap, cardH - tap - gap, tap, tap, this.tr('life.street_shop.close', '關閉'), () => this.finish());
        makeHowToHelpButton(card, cardW - tap - gap - 56 - gap, cardH - tap - gap + (tap - 56) / 2, howToTr((k, fb) => this.tr(k, fb))(HOWTO_KEYS.help), () => this.showHowTo(false), 56);
        if (this.find) LifeFindButton.mount(root, this.w, this.h, { t: this.find.t, onTap: () => this.find?.onTap() });
        if (!this.showHowTo(true)) this.startTimer();
    }

    private startTimer(): void {
        if (this.closed || this.pausedForFind) return;
        if (this.timer === null && !this.game.finished()) this.timer = setInterval(() => this.step(), TICK_SEC * 1000);
    }

    /** 回傳是否真的彈出了說明卡（auto 且已看過則不彈） */
    private showHowTo(auto: boolean): boolean {
        const id = 'shop:cooking';
        const storage = this.storage;
        if (!this.root || (auto && !shouldAutoShowHowTo(storage, id))) return false;
        this.stopTimer();
        this.howToOpen = true;
        const goal = this.tr('life.cooking.howto.goal', '照訂單做菜：上方會列出客人點的菜，依序按「切」「下鍋」，鍋裡煮好了就快按「上菜」；上得慢或漏單會扣評價。');
        openHowToCard(this.root, this.w, this.h, {
            lines: howToLines(goal, howToTr((k, fb) => this.tr(k, fb))),
            okText: howToTr((k, fb) => this.tr(k, fb))(HOWTO_KEYS.ok),
            onClose: () => { markHowToSeen(storage, id); this.howToOpen = false; this.startTimer(); },
        });
        return true;
    }

    private step(): void {
        if (!this.root || !this.root.isValid) return this.stopTimer();
        this.game.tick(TICK_SEC);
        this.refresh();
        if (this.game.finished()) {
            this.stopTimer();
            this.showResult(this.game.result());
        }
    }

    private refresh(): void {
        const v = this.game.view();
        // 圖示＋數字為主（不用彩色 emoji）；說明長句收在 showHowTo 的說明卡
        if (this.info) this.info.string = `▶ ${Math.ceil(v.timeLeftSec)}`;
        if (this.queueLb) {
            const names = v.queue.map((o) => this.dishName(o.dish)).join(' / ');
            this.queueLb.string = `▤ ×${v.queue.length}` + (names ? `  ${names}` : '  —');
        }
        if (this.board) {
            this.board.string = v.board
                ? `■ ${this.dishName(v.board.dish)} ${v.board.ready ? '✓' : Math.round(v.board.progress * 100) + '%'}`
                : '■ —';
        }
        if (this.pot) {
            this.pot.string = v.pot
                ? `▼ ${this.dishName(v.pot.dish)} ${v.pot.state === 'ready' ? '★' : '…'}`
                : '▼ —';
        }
    }

    private showResult(r: CookingShopResult | null): void {
        if (!this.resultLb || !r) return;
        const line = `■ ${r.served}   × ${r.missed}   ★ ${r.stars}`;
        const heldLine = this.held ? `☆ ${this.held()}` : '';
        this.resultLb.string = heldLine ? `${line}\n${heldLine}` : line;
        // 獎勵實際入帳由場景端的 onDone 做（金幣、心情、經驗）；這裡只顯示成績
    }

    private finish(): void {
        // 只生效一次（連點關閉或收工）
        if (this.closed) return;
        this.closed = true;
        this.stopTimer();
        const r = this.game.finished() ? this.game.result() : null;
        this.onDone(r);
        if (this.root && this.root.isValid) this.root.destroy();
        this.root = null;
    }

    private stopTimer(): void {
        if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    }

    private dishName(d: string): string {
        return this.tr(`life.cooking.dish.${d}`, DISH_NAME_KEYS[d] ?? d);
    }

    private label(parent: Node, name: string, x: number, y: number, w: number, h: number, size: number): Label {
        const lb = makeLabel(parent, name, size, new Color(240, 236, 228, 255));
        placeBox(lb.node, x, y, w, h);
        lb.enableWrapText = true;
        lb.string = ''; // makeLabel 預設字樣是 Cocos 的 "label"，先清空，之後由 refresh 填入
        return lb;
    }

    private button(parent: Node, name: string, x: number, y: number, w: number, h: number, text: string, onTap: () => void): void {
        const box = makeBox(parent, name, new Color(70, 110, 170, 235));
        placeBox(box, x, y, w, h);
        const lb = makeLabel(box, 'Text', 28, new Color(255, 255, 255, 255));
        fitLabel(lb, w, h, 6);
        lb.string = text;
        box.on(Node.EventType.TOUCH_END, () => onTap());
    }
}
