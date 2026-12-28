/**
 * IntelGranaryPanel — 打聽情報（銀兩買消息）＋ 糧倉（金⇄糧，每季共用上限 120）畫面。
 *
 * - 只做畫面（View）。本輪不接邏輯：不扣銀兩、不換糧、不存檔。所有數字都是假資料。
 * - 「偵察」（出征前看敵軍，花糧 reconGrainCost）是另一個功能，本檔不碰 ScoutPanelController。
 * - 全程式建構、只建一次；收起時隱藏不銷毀。版面用宿主可視尺寸的比例定位。
 * - TODO(pkg/1230-a)：接入消息結算、銀兩餘額（familyState.silver）、匯率與季上限。
 */
import { Color, Graphics, Label, Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { PremiumFrame } from './PremiumFrame';

type StopEvent = { propagationStopped?: boolean };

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

/** TODO(pkg/1230-a)：以下全是假資料佔位，接邏輯時改成來自 ScoutIntel／家族帳本／經濟模組。 */
const FAKE = {
    target: '甲城',
    faction: '乙家',
    distance: '三程',
    silver: 200,
    gold: 300,
    grain: 500,
    grainPerGold: 10,     // TODO(pkg/1230-a)：接 gold-grain-rate 的平時匯率
    quarterCap: 120,
    quarterUsed: 0,       // TODO(pkg/1230-a)：接本季已換用量
} as const;

/** 三個檔位：累計價（兩）。已買初探再買深探，補差額 120-25＝95；已買細探補 120-60＝60。 */
const TIERS = [
    { price: 25, reliability: 'nine-half' },
    { price: 60, reliability: 'eight-half' },
    { price: 120, reliability: 'nine-plus' },
] as const;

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

    // 純 UI 狀態（不寫存檔）
    private _ownedTier = -1;           // -1 = 未買；0/1/2 = 已買到的檔位
    private _direction: 'goldToGrain' | 'grainToGold' = 'goldToGrain';
    private _amountSel = 0;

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
        this._title.label.string = t('intel.title');
        this._target.label.string = t('intel.target', FAKE.target);
        this._faction.label.string = t('intel.faction', FAKE.faction);
        this._distance.label.string = t('intel.distance', FAKE.distance);
        this._silverHave.label.string = t('intel.silverHave', String(FAKE.silver));
        this._intelResult.label.string = this._ownedTier < 0 ? t('intel.result.empty') : t('intel.result.placeholder');
        this._refreshCards();
        this._refreshGranary();
        this._close.label.string = t('intel.btn.close');
        this._exchange.label.string = t('granary.btn.exchange');
    }

    private _refreshCards(): void {
        const t = services().i18n.t;
        const tierKeys = ['1', '2', '3'];
        for (let i = 0; i < this._cards.length; i++) {
            const card = this._cards[i];
            const tier = TIERS[i];
            const owned = i <= this._ownedTier;
            card.name.label.string = t(`intel.tier.${tierKeys[i]}.name`);
            card.body.label.string = owned
                ? t(`intel.tier.${tierKeys[i]}.content`)
                : t('intel.tier.locked');
            card.reliability.label.string = owned
                ? t('intel.tier.reliability', t(`intel.tier.reliability.${tier.reliability}`))
                : t('intel.tier.price', String(tier.price));
            // TODO(pkg/1230-a)：補差額與扣銀兩。這一輪只切換顯示。
            const costText = owned
                ? t('intel.btn.owned')
                : this._ownedTier >= 0 && this._ownedTier < i
                    ? t('intel.btn.upgrade', String(tier.price - TIERS[this._ownedTier].price))
                    : t('intel.btn.buy', String(tier.price));
            this._setButton(card.buy, costText, !owned, () => this._buyTier(i));
        }
    }

    private _refreshGranary(): void {
        const t = services().i18n.t;
        const sel = this._amountSel;
        const isGoldToGrain = this._direction === 'goldToGrain';
        const gained = isGoldToGrain ? sel * FAKE.grainPerGold : Math.floor(sel / FAKE.grainPerGold);
        this._granaryTitle.label.string = t('granary.title');
        this._rate.label.string = t('granary.rate', String(FAKE.grainPerGold));
        this._held.label.string = t('granary.held', String(FAKE.gold), String(FAKE.grain));
        this._setButton(this._dirA, t('granary.dir.goldToGrain'), true, () => this._setDir('goldToGrain'), isGoldToGrain);
        this._setButton(this._dirB, t('granary.dir.grainToGold'), true, () => this._setDir('grainToGold'), !isGoldToGrain);
        this._amount.label.string = t('granary.amount', String(sel), String(gained));
        const afterGold = isGoldToGrain ? FAKE.gold - sel : FAKE.gold + gained;
        const afterGrain = isGoldToGrain ? FAKE.grain + gained : FAKE.grain - sel;
        this._after.label.string = t('granary.after', String(afterGold), String(afterGrain));
        this._quota.label.string = t('granary.quota', String(FAKE.quarterCap), String(FAKE.quarterUsed));
        this._setButton(this._minus, '－', sel > 0, () => this._step(-10));
        this._setButton(this._plus, '＋', sel < FAKE.gold, () => this._step(10));
    }

    private _buyTier(i: number): void {
        // TODO(pkg/1230-a)：扣銀兩、寫入消息結果。這一輪只改畫面狀態。
        if (i <= this._ownedTier) return;
        this._ownedTier = i;
        this.refresh();
    }

    private _setDir(dir: 'goldToGrain' | 'grainToGold'): void {
        this._direction = dir;
        this._amountSel = 0;
        this.refresh();
    }

    private _step(delta: number): void {
        // TODO(pkg/1230-a)：上限依方向與季上限（120）重算。
        const max = this._direction === 'goldToGrain' ? FAKE.gold : FAKE.grain;
        this._amountSel = Math.max(0, Math.min(max, this._amountSel + delta));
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
        for (let i = 0; i < TIERS.length; i++) {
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

    private _slot(parent: Node, name: string, color: Color): Slot {
        const node = this._child(parent, name);
        const label = node.addComponent(Label);
        label.color = color;
        const bg = node.addComponent(Graphics);
        const hit = this._child(node, `${name}Hit`);
        return { node, label, bg, hit };
    }

    private _button(parent: Node, name: string): Slot {
        return this._slot(parent, name, BTN_TEXT);
    }
}
