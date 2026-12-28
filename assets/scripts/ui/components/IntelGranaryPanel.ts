/**
 * IntelGranaryPanel — 打聽情報（銀兩買消息，三檔 25／60／120 兩）＋ 糧倉（金⇄糧，每季共用上限 120）畫面。
 *
 * - 只做畫面（View）。邏輯全在埠（port）後面：消息走 purchaseIntel（沿用補差額與說不準），
 *   糧倉走 GameSession.exchangeTreasuryGoldFood（沿用 planBankExchange，另加每季上限）。
 * - 「偵察」（出征前看敵軍，花糧 reconGrainCost）是另一個功能，本檔不碰。
 * - 全程式建構、只建一次；收起時隱藏不銷毀。版面用宿主可視尺寸的比例定位。
 */
import { Color, Graphics, Label, Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { PremiumFrame } from './PremiumFrame';
import { listIntelTiers } from '../../core/systems/IntelService';
import type { NationState } from '../../core/systems/RivalNations';
import { boughtLines, intelOffers, purchaseIntel, type IntelShopPort } from '../coreux/IntelPurchaseModel';
import { GRANARY_QUARTER_CAP, type BankExchangeDirection, type BankExchangeResult } from '../../core/economy/BankExchangeModel';

type StopEvent = { propagationStopped?: boolean };

/** 糧倉埠：府庫金、糧、糧倉上限、匯率（整數）、本季剩餘額度、兌換（實際扣款與入糧在宿主做） */
export interface GranaryPort {
    gold: () => number;
    food: () => number;
    foodCap: () => number;
    grainPerGold: () => number;
    quotaLeft: (direction: BankExchangeDirection) => number;
    exchange: (direction: BankExchangeDirection, amount: number) => BankExchangeResult;
}

/** 情報＋糧倉埠。nationId 為 null＝沒有可打聽的勢力，消息鈕全部停用 */
export interface IntelGranaryPort {
    intel: IntelShopPort;
    nations: () => readonly NationState[];
    names: () => Readonly<Record<string, string>>;
    nationId: () => string | null;
    /** 畫面頂端：哪座城、誰的勢力、離戰場多遠；拿不到的欄位給 null，畫面顯示「—」 */
    header: () => { city: string | null; faction: string | null; distance: string | null };
    granary: GranaryPort;
    /** 兌換或打聽成功後立刻存檔（宿主接 session.save，失敗由宿主吞掉） */
    save: () => void;
}

const PAPER_RATIO = { width: 0.86, height: 0.84 } as const;
const SHADE = new Color(0, 0, 0, 160);
const PAPER_FILL = new Color(232, 222, 196, 255);   // 宣紙色
const PAPER_BORDER = new Color(120, 84, 44, 255);    // 木框色
const CARD_FILL = new Color(246, 240, 224, 255);
const TEXT_TITLE = new Color(70, 44, 20, 255);
const TEXT_BODY = new Color(60, 50, 40, 255);
const TEXT_DIM = new Color(130, 118, 100, 255);
const BTN_FILL = new Color(112, 78, 40, 255);
const BTN_DISABLED = new Color(180, 170, 150, 255);
const BTN_TEXT = new Color(250, 244, 230, 255);
const MIN_BTN_PX = 44;
const STEP = 10;

/** 三檔的可靠度文字鍵（依檔位順序：25、60、120） */
const RELIABILITY_KEYS = ['nine-half', 'eight-half', 'nine-plus'] as const;

/** 購買失敗的理由 → 畫面文字鍵（沿用 purchaseIntel 的 reason） */
const BUY_ERROR_KEYS: Readonly<Record<string, string>> = {
    no_silver: 'intel.err.silver',
    unavailable: 'intel.err.unavailable',
    nothing_new: 'intel.err.nothing_new',
};

const GRANARY_ERROR_KEYS: Readonly<Record<string, string>> = {
    'quota-full': 'granary.err.quota-full',
    'granary-full': 'granary.err.granary-full',
    'insufficient-gold': 'granary.err.insufficient-gold',
    'insufficient-food': 'granary.err.insufficient-food',
    'invalid-amount': 'granary.err.invalid-amount',
    'no-treasury': 'granary.err.no-treasury',
};

interface Slot {
    readonly node: Node;
    readonly label: Label;
    readonly bg: Graphics;
    readonly hit: Node;
}

interface TierCard {
    readonly box: Node;
    readonly frame: Graphics;
    readonly name: Slot;
    readonly body: Slot;
    readonly reliability: Slot;
    readonly buy: Slot;
}

export class IntelGranaryPanel {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _title!: Slot;
    private _target!: Slot;
    private _faction!: Slot;
    private _distance!: Slot;
    private _silverHave!: Slot;
    private _cards: TierCard[] = [];
    private _intelResult!: Slot;
    private _granaryTitle!: Slot;
    private _rate!: Slot;
    private _held!: Slot;
    private _dirA!: Slot;
    private _dirB!: Slot;
    private _minus!: Slot;
    private _amount!: Slot;
    private _plus!: Slot;
    private _after!: Slot;
    private _quota!: Slot;
    private _exchange!: Slot;
    private _close!: Slot;
    private _shade!: Graphics;
    private _paper!: Node;
    private _paperGraphics!: Graphics;

    // 純 UI 狀態（不寫存檔；存檔的是情報記憶與糧倉用量，由宿主負責）
    private _silver: number | null = null;
    private _notice = '';
    private _direction: BankExchangeDirection = 'goldToFood';
    private _amountSel = 0;
    private _busy = false;

    constructor(private readonly _port: IntelGranaryPort) {}

    get active(): boolean { return !!this._root?.isValid && this._root.active; }

    show(host: Node): void {
        const root = this._ensureBuilt(host);
        this.refresh();
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._layout();
    }

    dismiss(): void {
        if (this._root?.isValid) this._root.active = false;
    }

    dispose(): void {
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
        this._cards = [];
    }

    refresh(): void {
        if (!this._root?.isValid) return;
        const t = services().i18n.t;
        const h = this._port.header();
        this._title.label.string = t('intel.title');
        this._target.label.string = t('intel.target', h.city ?? '—');
        this._faction.label.string = t('intel.faction', h.faction ?? '—');
        this._distance.label.string = t('intel.distance', h.distance ?? '—');
        this._silverHave.label.string = t('intel.silverHave', this._silver === null ? '…' : String(this._silver));
        void this._loadSilver();
        this._refreshResult();
        this._refreshCards();
        this._refreshGranary();
        this._close.label.string = t('intel.btn.close');
    }

    /** 依情報埠的「已買」狀態算出三檔的現況：ownedIdx＝已買到的檔位（-1 未買） */
    private _tierState(): { ownedIdx: number; dueOf: (tierId: string) => number | undefined } {
        const nid = this._port.nationId();
        if (!nid) return { ownedIdx: -1, dueOf: () => undefined };
        const tiers = listIntelTiers();
        const offers = intelOffers(this._port.intel, nid);
        const ownedIdx = offers.length > 0 && offers[0].due === 0 ? tiers.findIndex((x) => x.id === offers[0].tier.id) : -1;
        return { ownedIdx, dueOf: (tierId) => offers.find((o) => o.tier.id === tierId)?.due };
    }

    private _refreshCards(): void {
        const t = services().i18n.t;
        const tiers = listIntelTiers();
        const nid = this._port.nationId();
        const { ownedIdx, dueOf } = this._tierState();
        for (let i = 0; i < this._cards.length && i < tiers.length; i++) {
            const card = this._cards[i];
            const tier = tiers[i];
            const owned = ownedIdx >= 0 && i <= ownedIdx;
            const due = dueOf(tier.id);
            card.name.label.string = t(`intel.tier.${i + 1}.name`);
            card.body.label.string = owned ? t(`intel.tier.${i + 1}.content`) : t('intel.tier.locked');
            card.reliability.label.string = owned
                ? t('intel.tier.reliability', t(`intel.tier.reliability.${RELIABILITY_KEYS[i]}`))
                : t('intel.tier.price', String(tier.cost));
            let text: string;
            let enabled: boolean;
            if (!nid) {
                text = t('intel.btn.buy', String(tier.cost));
                enabled = false;
            } else if (owned) {
                text = t('intel.btn.owned');
                enabled = false;
            } else if (due === undefined) {
                // 已買更高檔：低檔不再單獨買
                text = t('intel.btn.owned');
                enabled = false;
            } else {
                text = ownedIdx >= 0 ? t('intel.btn.upgrade', String(due)) : t('intel.btn.buy', String(tier.cost));
                enabled = true;
            }
            this._setButton(card.buy, text, enabled, () => { void this._buy(i); });
        }
    }

    /** 結果列：有錯就顯示錯誤；否則顯示這家已買到的內容（含說不準） */
    private _refreshResult(): void {
        const t = services().i18n.t;
        const nid = this._port.nationId();
        if (this._notice) {
            this._intelResult.label.string = this._notice;
            return;
        }
        const lines = nid ? boughtLines(this._port.intel, nid) : undefined;
        this._intelResult.label.string = lines && lines.length > 0 ? lines.join('｜') : t('intel.result.empty');
    }

    private _refreshGranary(): void {
        const t = services().i18n.t;
        const g = this._port.granary;
        const rate = Math.max(1, g.grainPerGold());
        const gold = g.gold();
        const food = g.food();
        const toFood = this._direction === 'goldToFood';
        this._amountSel = Math.max(0, Math.min(this._amountSel, this._maxAmount()));
        const sel = this._amountSel;
        const p = this._preview(sel);
        this._granaryTitle.label.string = t('granary.title');
        this._rate.label.string = t('granary.rate', String(rate));
        this._held.label.string = t('granary.held', String(gold), String(food));
        this._setButton(this._dirA, t('granary.dir.goldToGrain'), true, () => this._setDir('goldToFood'), toFood);
        this._setButton(this._dirB, t('granary.dir.grainToGold'), true, () => this._setDir('foodToGold'), !toFood);
        this._amount.label.string = t('granary.amount', String(sel), String(p.gained));
        this._after.label.string = this._notice && this._amountSel === 0 ? this._notice : t('granary.after', String(p.afterGold), String(p.afterFood));
        this._quota.label.string = t('granary.quota', String(GRANARY_QUARTER_CAP), String(GRANARY_QUARTER_CAP - g.quotaLeft(this._direction)));
        const max = this._maxAmount();
        this._setButton(this._minus, '－', sel > 0, () => this._step(-STEP));
        this._setButton(this._plus, '＋', sel < max, () => this._step(STEP));
        this._setButton(this._exchange, t('granary.btn.exchange'), sel > 0 && p.gained > 0, () => this._doExchange());
    }

    /** 本次最多能付出多少：金換糧看金、糧倉剩餘空間與本季額度；糧換金看糧與本季額度 */
    private _maxAmount(): number {
        const g = this._port.granary;
        const rate = Math.max(1, g.grainPerGold());
        const left = g.quotaLeft(this._direction);
        if (this._direction === 'goldToFood') {
            const room = Math.max(0, Math.floor((g.foodCap() - g.food()) / rate));
            return Math.max(0, Math.min(g.gold(), room, left));
        }
        return Math.max(0, Math.min(g.food(), left));
    }

    /** 換完的預覽（與 planBankExchange 同算法，只用來顯示） */
    private _preview(sel: number): { gained: number; afterGold: number; afterFood: number } {
        const g = this._port.granary;
        const rate = Math.max(1, g.grainPerGold());
        const gold = g.gold();
        const food = g.food();
        if (this._direction === 'goldToFood') {
            const got = sel * rate;
            return { gained: got, afterGold: gold - sel, afterFood: food + got };
        }
        const gain = Math.floor(sel / rate);
        return { gained: gain, afterGold: gold + gain, afterFood: food - gain * rate };
    }

    private async _loadSilver(): Promise<void> {
        const next = await this._port.intel.silver();
        if (this._silver === next) return;
        this._silver = next;
        if (this._root?.isValid) this._silverHave.label.string = services().i18n.t('intel.silverHave', String(next));
    }

    /** 買一檔（或補差額）；成功就顯示內容，失敗就顯示原因。銀兩與記憶都由 purchaseIntel 負責 */
    private async _buy(i: number): Promise<void> {
        const nid = this._port.nationId();
        const tier = listIntelTiers()[i];
        if (!nid || !tier || this._busy) return;
        this._busy = true;
        try {
            const r = await purchaseIntel(this._port.intel, this._port.nations(), this._port.names(), nid, tier.id);
            this._notice = r.ok ? '' : services().i18n.t(BUY_ERROR_KEYS[r.reason] ?? 'intel.err.unavailable');
            if (r.ok) this._port.save();
        } finally {
            this._busy = false;
        }
        await this._loadSilver();
        this.refresh();
    }

    private _setDir(dir: BankExchangeDirection): void {
        this._direction = dir;
        this._amountSel = 0;
        this._notice = '';
        this.refresh();
    }

    private _step(delta: number): void {
        this._amountSel = Math.max(0, Math.min(this._maxAmount(), this._amountSel + delta));
        this.refresh();
    }

    private _doExchange(): void {
        const t = services().i18n.t;
        const r = this._port.granary.exchange(this._direction, this._amountSel);
        if (r.ok) {
            this._notice = '';
            this._amountSel = 0;
            this._port.save();
        } else {
            this._notice = t(GRANARY_ERROR_KEYS[r.reason] ?? 'granary.err.invalid-amount');
        }
        this.refresh();
    }

    private _layout(): void {
        if (!this._host?.isValid || !this._root?.isValid) return;
        const hostTf = this._host.getComponent(UITransform);
        if (!hostTf) return;
        const w = hostTf.width;
        const h = hostTf.height;
        const pw = w * PAPER_RATIO.width;
        const ph = h * PAPER_RATIO.height;
        this._shade.clear();
        this._shade.fillColor = SHADE;
        this._shade.rect(-w / 2, -h / 2, w, h);
        this._shade.fill();
        this._paper.getComponent(UITransform)?.setContentSize(pw, ph);
        this._paperGraphics.clear();
        this._paperGraphics.fillColor = PAPER_FILL;
        this._paperGraphics.rect(-pw / 2, -ph / 2, pw, ph);
        this._paperGraphics.fill();
        this._paperGraphics.strokeColor = PAPER_BORDER;
        this._paperGraphics.rect(-pw / 2, -ph / 2, pw, ph);
        this._paperGraphics.stroke();
        PremiumFrame.attach(this._paper, { width: pw, height: ph, style: 'gold' });

        const top = ph / 2;
        const at = (f: number) => top - ph * f;
        const btnH = Math.max(MIN_BTN_PX, ph * 0.06);

        // 上半：打聽對象與銀兩
        this._place(this._title, 0, at(0.06), pw * 0.9, ph * 0.06);
        this._place(this._target, -pw * 0.3, at(0.12), pw * 0.28, ph * 0.045);
        this._place(this._faction, 0, at(0.12), pw * 0.28, ph * 0.045);
        this._place(this._distance, pw * 0.3, at(0.12), pw * 0.28, ph * 0.045);
        this._place(this._silverHave, -pw * 0.3, at(0.18), pw * 0.5, ph * 0.045);
        this._place(this._intelResult, pw * 0.2, at(0.18), pw * 0.5, ph * 0.045);

        // 三張檔位卡
        const cardH = ph * 0.24;
        const cardW = pw * 0.29;
        for (let i = 0; i < this._cards.length; i++) {
            const card = this._cards[i];
            const x = (i - 1) * pw * 0.31;
            const y = at(0.25) - cardH / 2;
            card.box.setPosition(x, y, 0);
            card.box.getComponent(UITransform)?.setContentSize(cardW, cardH);
            card.frame.clear();
            card.frame.fillColor = CARD_FILL;
            card.frame.rect(-cardW / 2, -cardH / 2, cardW, cardH);
            card.frame.fill();
            card.frame.strokeColor = PAPER_BORDER;
            card.frame.rect(-cardW / 2, -cardH / 2, cardW, cardH);
            card.frame.stroke();
            this._place(card.name, 0, cardH * 0.36, cardW * 0.9, cardH * 0.12);
            this._place(card.body, 0, cardH * 0.08, cardW * 0.9, cardH * 0.22);
            this._place(card.reliability, 0, -cardH * 0.1, cardW * 0.9, cardH * 0.12);
            this._placeButton(card.buy, 0, -cardH * 0.36, cardW * 0.8, btnH);
        }

        // 下半：糧倉
        this._place(this._granaryTitle, -pw * 0.38, at(0.54), pw * 0.4, ph * 0.05);
        this._place(this._rate, -pw * 0.2, at(0.6), pw * 0.6, ph * 0.045);
        this._place(this._held, -pw * 0.2, at(0.65), pw * 0.6, ph * 0.045);
        this._placeButton(this._dirA, -pw * 0.2, at(0.72), pw * 0.36, btnH);
        this._placeButton(this._dirB, pw * 0.2, at(0.72), pw * 0.36, btnH);
        this._placeButton(this._minus, -pw * 0.3, at(0.8), MIN_BTN_PX * 1.4, MIN_BTN_PX);
        this._place(this._amount, 0, at(0.8), pw * 0.36, ph * 0.045);
        this._placeButton(this._plus, pw * 0.3, at(0.8), MIN_BTN_PX * 1.4, MIN_BTN_PX);
        this._place(this._after, -pw * 0.2, at(0.87), pw * 0.6, ph * 0.045);
        this._place(this._quota, -pw * 0.2, at(0.92), pw * 0.6, ph * 0.04);

        // 右下角常用鍵
        this._placeButton(this._exchange, pw * 0.2, at(0.92), pw * 0.22, btnH);
        this._placeButton(this._close, pw * 0.38, at(0.92), pw * 0.22, btnH);
    }

    private _place(slot: Slot, x: number, y: number, w: number, h: number): void {
        slot.node.setPosition(x, y, 0);
        const tf = slot.node.getComponent(UITransform) ?? slot.node.addComponent(UITransform);
        tf.setContentSize(w, h);
        slot.label.node.getComponent(UITransform)?.setContentSize(w, h);
        slot.label.overflow = Label.Overflow.SHRINK;
        slot.label.enableWrapText = false;
        slot.label.fontSize = Math.max(12, Math.round(h * 0.5));
        slot.label.lineHeight = Math.round(h * 0.6);
    }

    private _placeButton(slot: Slot, x: number, y: number, w: number, h: number): void {
        this._place(slot, x, y, w, h);
        slot.hit.getComponent(UITransform)?.setContentSize(w, h);
        this._paintBox(slot, BTN_FILL);
    }

    private _setButton(slot: Slot, text: string, enabled: boolean, onTap: () => void, selected = false): void {
        slot.label.string = text;
        slot.label.color = enabled ? BTN_TEXT : TEXT_DIM;
        this._paintBox(slot, !enabled ? BTN_DISABLED : selected ? PAPER_BORDER : BTN_FILL);
        slot.hit.off(Node.EventType.TOUCH_END);
        slot.hit.active = enabled;
        if (enabled) {
            slot.hit.on(Node.EventType.TOUCH_END, (event?: StopEvent) => {
                if (event) event.propagationStopped = true;
                onTap();
            });
        }
    }

    private _paintBox(slot: Slot, color: Color): void {
        const tf = slot.node.getComponent(UITransform);
        const w = tf?.width ?? 0;
        const h = tf?.height ?? 0;
        slot.bg.clear();
        slot.bg.fillColor = color;
        slot.bg.rect(-w / 2, -h / 2, w, h);
        slot.bg.fill();
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('IntelGranaryPanel');
        root.layer = host.layer;
        root.addComponent(UITransform);
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;

        this._shade = this._child(root, 'Shade').addComponent(Graphics);
        this._paper = this._child(root, 'Paper');
        this._paperGraphics = this._paper.addComponent(Graphics);
        this._title = this._slot(this._paper, 'Title', TEXT_TITLE);
        this._target = this._slot(this._paper, 'Target', TEXT_BODY);
        this._faction = this._slot(this._paper, 'Faction', TEXT_BODY);
        this._distance = this._slot(this._paper, 'Distance', TEXT_BODY);
        this._silverHave = this._slot(this._paper, 'SilverHave', TEXT_BODY);
        this._intelResult = this._slot(this._paper, 'IntelResult', TEXT_BODY);
        for (let i = 0; i < listIntelTiers().length; i++) {
            const box = this._child(this._paper, `Tier${i}`);
            const frame = box.addComponent(Graphics);
            this._cards.push({
                box,
                frame,
                name: this._slot(box, 'Name', TEXT_TITLE),
                body: this._slot(box, 'Body', TEXT_BODY),
                reliability: this._slot(box, 'Reliability', TEXT_DIM),
                buy: this._button(box, 'Buy'),
            });
        }
        this._granaryTitle = this._slot(this._paper, 'GranaryTitle', TEXT_TITLE);
        this._rate = this._slot(this._paper, 'Rate', TEXT_BODY);
        this._held = this._slot(this._paper, 'Held', TEXT_BODY);
        this._dirA = this._button(this._paper, 'DirA');
        this._dirB = this._button(this._paper, 'DirB');
        this._minus = this._button(this._paper, 'Minus');
        this._amount = this._slot(this._paper, 'Amount', TEXT_BODY);
        this._plus = this._button(this._paper, 'Plus');
        this._after = this._slot(this._paper, 'After', TEXT_BODY);
        this._quota = this._slot(this._paper, 'Quota', TEXT_DIM);
        this._exchange = this._button(this._paper, 'Exchange');
        this._close = this._button(this._paper, 'Close');
        this._close.hit.on(Node.EventType.TOUCH_END, (event?: StopEvent) => {
            if (event) event.propagationStopped = true;
            this.dismiss();
        });
        // 吃掉點擊，免得點穿到底下畫面；只有「關閉」收起。
        root.on(Node.EventType.TOUCH_END, (event?: StopEvent) => { if (event) event.propagationStopped = true; });

        host.addChild(root);
        this._root = root;
        this._host = host;
        host.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        this._layout();
        return root;
    }

    private _child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    /** 一格＝底色節點（Graphics）＋子節點放文字（Label）；不把兩種元件掛同一節點 */
    private _slot(parent: Node, name: string, color: Color): Slot {
        const node = this._child(parent, name);
        const bg = node.addComponent(Graphics);
        const textNode = this._child(node, `${name}Text`);
        const label = textNode.addComponent(Label);
        label.color = color;
        const hit = this._child(node, `${name}Hit`);
        return { node, label, bg, hit };
    }

    private _button(parent: Node, name: string): Slot {
        return this._slot(parent, name, BTN_TEXT);
    }
}
