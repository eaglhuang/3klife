/**
 * LifeCookingShopPanel — 食物店烹飪小遊戲的畫面（單人、三站：切、煮、上菜）
 *
 * 遊戲邏輯在 core/life/cooking/CookingShopGame.ts（純邏輯）；入口開關與獎勵在 CookingShopBridge。
 * 這裡只負責版面與按鈕：每 0.1 秒 tick 一次，結束後顯示成績，並把結果交給 onDone。
 * 第一版為靜態畫面（無 Q 頭動畫），文字 key 走 i18n，缺譯用中文 fallback。
 */
import { Color, Label, Node, sys } from 'cc';
import { HOWTO_KEYS, howToLines, markHowToSeen, shouldAutoShowHowTo } from '../LifeHowTo';
import { howToTr, makeHowToHelpButton, openHowToCard } from './LifeHowToCard';
import { createCookingShopGame, type CookingShopGame, type CookStation, type CookingShopResult } from '../../../core/life/cooking/CookingShopGame';
import type { CookingShopCfg } from '../../../core/life/cooking/CookingShopBridge';
import { makeBox, makeLabel, newUiNode, placeBox, fitLabel } from './LifeUiKit';

export type CookingTr = (key: string, fallback: string) => string;

const TICK_SEC = 0.1;
const DISH_NAME_KEYS: Record<string, string> = { stew: '燉菜', noodle: '湯麵', stirfry: '炒菜' };

export class LifeCookingShopPanel {
    /** 開一個覆蓋面板；結束（按收工）時呼叫 onDone(result) 並拆除 */
    /** held：個人錢包黃金（做菜結果列顯示「持有金幣 N 金」），不給就不顯示 */
    static open(parent: Node, w: number, h: number, cfg: CookingShopCfg, tr: CookingTr, onDone: (result: CookingShopResult | null) => void, held?: () => number): void {
        const game: CookingShopGame = createCookingShopGame({ rng: Math.random, durationSec: cfg.durationSec });
        new LifeCookingShopPanel(parent, w, h, game, cfg, tr, onDone, held).build();
    }

    private root: Node | null = null;
    private timer: ReturnType<typeof setInterval> | null = null;
    private info: Label | null = null;
    private queueLb: Label | null = null;
    private board: Label | null = null;
    private pot: Label | null = null;
    private resultLb: Label | null = null;

    private constructor(
        private readonly parent: Node,
        private readonly w: number,
        private readonly h: number,
        private readonly game: CookingShopGame,
        private readonly cfg: CookingShopCfg,
        private readonly tr: CookingTr,
        private readonly onDone: (result: CookingShopResult | null) => void,
        private readonly held?: () => number,
    ) {}

    private build(): void {
        const root = newUiNode('CookingShopPanel', this.parent);
        this.root = root;
        const scrim = makeBox(root, 'Scrim', new Color(0, 0, 0, 170));
        placeBox(scrim, -this.w / 2, -this.h / 2, this.w, this.h);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const cardW = Math.min(this.w * 0.9, 720);
        const cardH = Math.min(this.h * 0.9, 1000);
        const card = makeBox(root, 'Card', new Color(44, 30, 22, 245));
        placeBox(card, -cardW / 2, -cardH / 2, cardW, cardH);

        const title = makeLabel(card, 'Title', 40, new Color(255, 214, 120, 255));
        placeBox(title.node, cardW * 0.05, cardH * 0.9, cardW * 0.9, cardH * 0.07);
        title.string = this.tr('life.cooking.title', '食物店・做菜');

        this.info = this.label(card, 'Info', cardW * 0.05, cardH * 0.82, cardW * 0.9, cardH * 0.06, 30);
        this.queueLb = this.label(card, 'Queue', cardW * 0.05, cardH * 0.68, cardW * 0.9, cardH * 0.12, 28);
        this.board = this.label(card, 'Board', cardW * 0.05, cardH * 0.56, cardW * 0.9, cardH * 0.08, 28);
        this.pot = this.label(card, 'Pot', cardW * 0.05, cardH * 0.46, cardW * 0.9, cardH * 0.08, 28);
        this.resultLb = this.label(card, 'Result', cardW * 0.05, cardH * 0.3, cardW * 0.9, cardH * 0.14, 32);

        const stations: { id: CookingStation; key: string; fb: string }[] = [
            { id: 'cut', key: 'life.cooking.station.cut', fb: '切' },
            { id: 'cook', key: 'life.cooking.station.cook', fb: '下鍋' },
            { id: 'serve', key: 'life.cooking.station.serve', fb: '上菜' },
        ];
        stations.forEach((s, i) => {
            const bw = cardW * 0.27;
            const x = cardW * 0.05 + i * cardW * 0.3;
            this.button(card, `Station_${s.id}`, x, cardH * 0.14, bw, cardH * 0.1, this.tr(s.key, s.fb), () => this.game.pressStation(s.id));
        });
        this.button(card, 'Done', cardW * 0.25, cardH * 0.03, cardW * 0.5, cardH * 0.08, this.tr('life.cooking.done', '收工'), () => this.finish());

        this.refresh();
        // 「？」鈕：隨時重看說明（看說明時暫停計時）；第一次進來自動先彈出，關掉才開始計時（PROG-2-12535）
        makeHowToHelpButton(card, cardW - 70, cardH - 70, howToTr((k, fb) => this.tr(k, fb))(HOWTO_KEYS.help), () => this.showHowTo(false), 56);
        if (!this.showHowTo(true)) this.startTimer();
    }

    private startTimer(): void {
        if (this.timer === null && !this.game.finished()) this.timer = setInterval(() => this.step(), TICK_SEC * 1000);
    }

    private howToStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | null {
        try { return sys.localStorage; } catch { return null; }
    }

    /** 回傳是否真的彈出了說明卡（auto 且已看過則不彈） */
    private showHowTo(auto: boolean): boolean {
        const id = 'shop:cooking';
        const storage = this.howToStorage();
        if (!this.root || (auto && !shouldAutoShowHowTo(storage, id))) return false;
        this.stopTimer();
        const goal = this.tr('life.cooking.howto.goal', '照訂單做菜：上方會列出客人點的菜，依序按「切」「下鍋」，鍋裡煮好了就快按「上菜」；上得慢或漏單會扣評價。');
        openHowToCard(this.root, this.w, this.h, {
            lines: howToLines(goal, howToTr((k, fb) => this.tr(k, fb))),
            okText: howToTr((k, fb) => this.tr(k, fb))(HOWTO_KEYS.ok),
            onClose: () => { markHowToSeen(storage, id); this.startTimer(); },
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
        if (this.info) this.info.string = this.tr('life.cooking.time', '剩餘 {0} 秒').replace('{0}', Math.ceil(v.timeLeftSec).toString());
        if (this.queueLb) {
            const names = v.queue.map((o) => this.dishName(o.dish)).join('、');
            this.queueLb.string = this.tr('life.cooking.queue', '點單：') + (names || this.tr('life.cooking.none', '（無）'));
        }
        if (this.board) {
            this.board.string = v.board
                ? `${this.dishName(v.board.dish)}：${v.board.ready ? this.tr('life.cooking.board_ready', '切好了') : Math.round(v.board.progress * 100) + '%'}`
                : this.tr('life.cooking.board_empty', '砧板空著');
        }
        if (this.pot) {
            this.pot.string = v.pot
                ? `${this.dishName(v.pot.dish)}：${v.pot.state === 'ready' ? this.tr('life.cooking.pot_ready', '煮好了，快上菜') : this.tr('life.cooking.pot_cooking', '煮中')}`
                : this.tr('life.cooking.pot_empty', '鍋是空的');
        }
    }

    private showResult(r: CookingShopResult | null): void {
        if (!this.resultLb || !r) return;
        const line = this.tr('life.cooking.result', '上菜 {0}，漏單 {1}，評價 {2}')
            .replace('{0}', String(r.served)).replace('{1}', String(r.missed)).replace('{2}', String(r.stars));
        const heldLine = this.held ? this.tr('life.wallet.held', '持有金幣 {0} 金').replace('{0}', String(this.held())) : '';
        this.resultLb.string = heldLine ? `${line}\n${heldLine}` : line;
        // 獎勵實際入帳由場景端的 onDone 做（金幣、心情、經驗）；這裡只顯示成績
    }

    private finish(): void {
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
