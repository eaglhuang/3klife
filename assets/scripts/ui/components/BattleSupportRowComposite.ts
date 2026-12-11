// @spec-source → docs/主戰場UI規格書.md §2.6 底部：輔助將領排；PROG-2-10391
/**
 * BattleSupportRowComposite — 戰場最下方的輔助將領排（軍師、參謀官、後勤官、＋1 預留）
 *
 * 版面全走錨點與相對比例：容器左下錨點（Widget），寬度＝畫面寬扣虎符列左緣與右下指令鈕群，
 * 高度＝畫面高 6.5%（螢幕 px 夾 60~96，1080 高約 70px），槽寬四等分；版型（完整／精簡／僅頭像）依實際量到的槽寬切換，
 * 門檻與色票在 data/battle-support-row.json，算式在 core/systems/BattleSupportRow（純邏輯、有單元測試）。
 * 底排為覆蓋式半透明條，疊在棋盤下緣之上；不縮主相機視口。回歸原因：36ed40499（PROG-2-10391）把 Main Camera rect 縮成 (0,0.11,1,0.89)，
 *   3D 棋盤格被縮放上移，但地板美術圖由 BGCamera（全視口）畫，綠色部署格與地板格因此錯位約 100px。地板圖是基準，棋盤格不再讓位。
 * 觸控：只有槽本身可點；容器底板與槽間空隙沒有監聽，點擊穿透到棋盤。點槽在槽上方彈出武將小卡。
 * 效能：槽與彈卡節點只建一次、之後重用；底板用 Graphics 繪製、不佔圖集；頭像沿用武將頭像快取。
 *
 * Unity 對照：底部 HorizontalLayoutGroup 加四個 Slot prefab，點擊時在槽上方開 Popover。
 */
import { _decorator, Color, Component, Graphics, Input, input, JsonAsset, Label, Node, resources, Sprite, Tween, tween, UIOpacity, UITransform, view, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadGeneralAvatar } from '../core/GeneralAvatarLoader';
import {
    BATTLE_SUPPORT_ROW_PATH, DEFAULT_BATTLE_SUPPORT_ROW, SUPPORT_ROLES, buildSupportRowViews, clipTextToWidth, fitSupportFontSize, parseBattleSupportRowConfig,
    supportCardLines, supportCardRect, supportCardShowsActivate, supportCardShowsCooling, supportCardSize, supportRowLayout, supportSlotOpensCard,
    type BattleSupportRowConfig, type SupportRowLayout, type SupportRect, type SupportRole, type SupportSlotInput, type SupportSlotView,
} from '../../core/systems/BattleSupportRow';
import { battleHitSize, cornerHitCenter, slotHitRange } from '../core/TouchTargetMin';

const { ccclass } = _decorator;

const TALLY_ROOT_NAME = 'TigerTallyRoot';
const COMMAND_ROOT_NAME = 'ActionCommandRoot';
const CARD_NODE = 'SupportCard';
const READY_RING_COLOR = '#FFE088';

/** 空槽觸控熱區子節點名稱（PROG-2-11210） */
const SLOT_TOUCH_HIT = 'TouchHit';

/** 透明熱區的觸控監聽：空函式，讓節點可被命中；事件冒泡到 root */
function passTouch(): void {}

interface SlotUi {
    root: Node;
    bg: Graphics;
    avatarNode: Node;
    avatar: Sprite;
    ring: Graphics;
    title: Label;
    name: Label;
    summary: Label;
    badge: Label;
    avatarSeq: number;
    avatarId: string | null;
    ringOpacity: UIOpacity;
}

interface CardUi {
    root: Node;
    bg: Graphics;
    portrait: Sprite;
    name: Label;
    title: Label;
    body: Label;
    close: Node;
    activate: Node;
    activateLabel: Label;
    seq: number;
}

function hex(h: string, alpha = 255): Color {
    const c = new Color().fromHEX(h);
    c.a = alpha;
    return c;
}

function makeLabel(parent: Node, name: string, bold = false): Label {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    const tf = node.addComponent(UITransform);
    tf.setAnchorPoint(0, 0.5);
    const label = node.addComponent(Label);
    label.isBold = bold;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.CLAMP;
    label.enableWrapText = false;
    label.enableOutline = true;
    label.outlineColor = new Color(16, 10, 6, 255);
    label.outlineWidth = 2;
    return label;
}

@ccclass('BattleSupportRowComposite')
export class BattleSupportRowComposite extends Component {
    private _cfg: BattleSupportRowConfig = DEFAULT_BATTLE_SUPPORT_ROW;
    private _slots: SlotUi[] = [];
    private _card: CardUi | null = null;
    private _inputs: Partial<Record<SupportRole, SupportSlotInput>> = {};
    private _views: SupportSlotView[] = [];
    private _layout: SupportRowLayout | null = null;
    private _unitsPerPx = 1;
    private _signature = '';
    /** 已編入與否的遮罩（'1'＝已編入）；變了就重排版，空槽收成小圖示 */
    private _filledSig = '';
    private _openRole: SupportRole | null = null;
    private _unsubLocale: (() => void) | null = null;
    private _outsideListening = false;
    /** 彈卡開啟期間記住底排原本的兄弟順位，關卡時放回去 */
    private _restingSiblingIndex: number | null = null;
    /** 發動鈕被按下的回呼（槽本身不施放，只有就緒時彈卡內的發動鈕可用，規格 §2.6.4） */
    public onActivate: ((role: SupportRole) => void) | null = null;
    /** 主動技沒填冷卻回合時的全域預設（資料檔 battle-support-row.json） */
    public get defaultActiveCooldownTurns(): number { return this._cfg.defaultActiveCooldownTurns; }

    protected onLoad(): void {
        const tf = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        tf.setAnchorPoint(0, 0);
        const widget = this.node.getComponent(Widget) ?? this.node.addComponent(Widget);
        widget.isAlignLeft = true;
        widget.isAlignBottom = true;
        widget.alignMode = Widget.AlignMode.ALWAYS;
        widget.left = this._cfg.leftInset;
        widget.bottom = this._cfg.bottomInset;
        this._buildSlots();
        this._loadConfig();
        this._unsubLocale = services().i18n.onLocaleChanged(() => this._refreshViews());
        this._refreshViews();
    }

    protected onDestroy(): void {
        this._unsubLocale?.();
        this._unsubLocale = null;
        this._stopOutsideListen();
        for (const s of this._slots) Tween.stopAllByTarget(s.ringOpacity);
    }

    // ── 對外 ──────────────────────────────────────────────────────────────

    /** 設定四槽內容（只傳有變的角色即可，沒傳的維持原值） */
    public setSlots(inputs: Partial<Record<SupportRole, SupportSlotInput>>): void {
        this._inputs = { ...this._inputs, ...inputs };
        this._refreshViews();
    }

    /** 目前四槽的檢視資料（測試與截圖驗收用） */
    public get views(): readonly SupportSlotView[] { return this._views; }
    public get layoutMode(): string { return this._layout?.mode ?? ''; }
    public get openRole(): SupportRole | null { return this._openRole; }

    public openCard(role: SupportRole): void {
        const idx = SUPPORT_ROLES.indexOf(role);
        const view = this._views[idx];
        if (!view || !supportSlotOpensCard(view)) return;
        this._openRole = role;
        this._renderCard();
        if (this._openRole) this._raiseRow();
        this._startOutsideListen();
    }

    public closeCard(): void {
        this._openRole = null;
        if (this._card?.root.isValid) this._card.root.active = false;
        this._restoreRow();
        this._stopOutsideListen();
    }

    /** 彈卡開著時整排移到最上層：加寬的卡會伸進虎符列與上方 HUD 的範圍，不抬高會被它們蓋掉文字 */
    private _raiseRow(): void {
        const parent = this.node.parent;
        if (!parent) return;
        this._restingSiblingIndex ??= this.node.getSiblingIndex();
        this.node.setSiblingIndex(parent.children.length - 1);
    }

    private _restoreRow(): void {
        if (this._restingSiblingIndex === null) return;
        if (this.node.isValid) this.node.setSiblingIndex(this._restingSiblingIndex);
        this._restingSiblingIndex = null;
    }

    // ── 建立（只建一次，之後重用節點）─────────────────────────────────────

    private _loadConfig(): void {
        resources.load(BATTLE_SUPPORT_ROW_PATH, JsonAsset, (err, asset) => {
            if (err || !asset || !this.isValid) return;
            this._cfg = parseBattleSupportRowConfig(asset.json);
            const widget = this.node.getComponent(Widget);
            if (widget) { widget.left = this._cfg.leftInset; widget.bottom = this._cfg.bottomInset; }
            this._signature = '';
        });
    }

    private _buildSlots(): void {
        for (const role of SUPPORT_ROLES) {
            const root = new Node(`Slot_${role}`);
            root.layer = this.node.layer;
            this.node.addChild(root);
            const tf = root.addComponent(UITransform);
            tf.setAnchorPoint(0, 0);
            const bg = root.addComponent(Graphics);
            const avatarNode = new Node('Avatar');
            avatarNode.layer = root.layer;
            root.addChild(avatarNode);
            avatarNode.addComponent(UITransform).setAnchorPoint(0, 0);
            const avatar = avatarNode.addComponent(Sprite);
            avatar.sizeMode = Sprite.SizeMode.CUSTOM;
            const ringNode = new Node('Ring');
            ringNode.layer = root.layer;
            root.addChild(ringNode);
            ringNode.addComponent(UITransform).setAnchorPoint(0, 0);
            const ring = ringNode.addComponent(Graphics);
            const ringOpacity = ringNode.addComponent(UIOpacity);
            const title = makeLabel(root, 'Title', true);
            const name = makeLabel(root, 'Name', true);
            const summary = makeLabel(root, 'Summary');
            const badge = makeLabel(root, 'Badge', true);
            badge.horizontalAlign = Label.HorizontalAlign.CENTER;
            badge.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            this._slots.push({ root, bg, avatarNode, avatar, ring, title, name, summary, badge, avatarSeq: 0, avatarId: null, ringOpacity });
            root.on(Node.EventType.TOUCH_END, () => this._onSlotTap(role), this);
        }
    }

    // ── 版面 ──────────────────────────────────────────────────────────────

    protected update(): void {
        const vs = view.getVisibleSize();
        const fs = view.getFrameSize();
        const sig = `${vs.width.toFixed(1)}x${vs.height.toFixed(1)}/${fs.width.toFixed(1)}x${fs.height.toFixed(1)}/${this._cfg.leftInset}`;
        if (sig !== this._signature) {
            this._signature = sig;
            this._relayout();
        }
    }

    /** 量虎符列左緣與指令鈕群左緣（設計單位，距畫面左緣）；量不到就用資料檔的錨點偏移 */
    private _measureInsets(visibleWidth: number): { left: number; right: number } {
        let left = this._cfg.leftInset;
        let right = this._cfg.rightInset;
        const canvas = this.node.parent;
        if (canvas) {
            const originX = this._canvasOriginX();
            const tally = this._findActive(canvas, TALLY_ROOT_NAME);
            const cmd = this._findActive(canvas, COMMAND_ROOT_NAME);
            const tallyBox = tally?.getComponent(UITransform)?.getBoundingBoxToWorld();
            const cmdBox = cmd?.getComponent(UITransform)?.getBoundingBoxToWorld();
            if (tallyBox && tallyBox.width > 0) left = Math.max(0, tallyBox.x - originX);
            if (cmdBox && cmdBox.width > 0) {
                const gap = Math.max(0, this._cfg.rightInset - 372);
                right = Math.max(0, visibleWidth - (cmdBox.x - originX) + gap);
            }
        }
        return { left, right };
    }

    /** Canvas 左緣的世界 x（設計單位換算用） */
    private _canvasOriginX(): number {
        const canvas = this.node.parent;
        const tf = canvas?.getComponent(UITransform);
        return canvas && tf ? canvas.worldPosition.x - tf.width * tf.anchorX : 0;
    }

    private _findActive(root: Node, name: string): Node | null {
        const stack: Node[] = [root];
        while (stack.length > 0) {
            const n = stack.pop()!;
            if (n.name === name && n.activeInHierarchy) return n;
            for (const c of n.children) stack.push(c);
        }
        return null;
    }

    private _relayout(): void {
        const vs = view.getVisibleSize();
        const fs = view.getFrameSize();
        if (vs.height <= 0 || fs.height <= 0) return;
        const unitsPerPx = vs.height / fs.height;
        this._unitsPerPx = unitsPerPx;
        const { left, right } = this._measureInsets(vs.width);
        const widget = this.node.getComponent(Widget);
        if (widget) { widget.left = left; widget.bottom = this._cfg.bottomInset; widget.updateAlignment(); }
        const filled = this._views.length > 0 ? this._views.map((v) => v.state !== 'empty') : undefined;
        const layout = supportRowLayout(this._cfg, {
            rowWidthUnits: Math.max(0, vs.width - left - right),
            visibleHeightUnits: vs.height,
            screenHeightPx: fs.height,
            unitsPerPx,
        }, filled);
        this._layout = layout;
        this.node.getComponent(UITransform)!.setContentSize(Math.max(0, vs.width - left - right), layout.rowHeight);
        this._slots.forEach((slot, i) => {
            const rect = layout.slots[i];
            slot.root.setPosition(rect.x, rect.y, 0);
            slot.root.getComponent(UITransform)!.setContentSize(rect.width, rect.height);
            const prev = i > 0 ? layout.slots[i - 1] : undefined;
            const next = i < layout.slots.length - 1 ? layout.slots[i + 1] : undefined;
            this._syncSlotHit(slot.root, rect, {
                leftGap: prev ? rect.x - (prev.x + prev.width) : Infinity,
                rightGap: next ? next.x - (rect.x + rect.width) : Infinity,
            }, unitsPerPx);
        });
        this._render();
        if (this._openRole) this._renderCard();
    }

    /**
     * 空槽收成小圖示（寬 emptySlotPx 螢幕 px，預設 44）時，點擊熱區補到 48 螢幕 px。
     * 做法是透明子節點 TouchHit（不畫圖、不改 root 尺寸，視覺與版面不變）；觸控事件冒泡回 root。PROG-2-11210
     */
    private _syncSlotHit(root: Node, rect: SupportRect, gaps: { leftGap: number; rightGap: number }, unitsPerPx: number): void {
        let hit = root.getChildByName(SLOT_TOUCH_HIT);
        // 水平：每邊最多伸入相鄰槽間距一半，不蓋鄰槽（間距不足時熱區會略小於 48）
        const hx = slotHitRange(rect.width, battleHitSize(rect.width, unitsPerPx), gaps.leftGap, gaps.rightGap);
        const w = hx.width;
        const h = battleHitSize(rect.height, unitsPerPx);
        const needed = w > rect.width + 1e-6 || h > rect.height + 1e-6;
        if (!needed) { if (hit) hit.active = false; return; }
        if (!hit) {
            hit = new Node(SLOT_TOUCH_HIT);
            hit.layer = root.layer;
            root.addChild(hit);
            hit.addComponent(UITransform);
            hit.on(Node.EventType.TOUCH_END, passTouch);
        }
        hit.active = true;
        hit.getComponent(UITransform)!.setContentSize(w, h);
        hit.setPosition(hx.x + w / 2, rect.height / 2, 0);
    }

    // ── 繪製 ──────────────────────────────────────────────────────────────

    private _refreshViews(): void {
        const t = (key: string, ...args: string[]) => services().i18n.t(key, ...args);
        this._views = buildSupportRowViews(t, this._inputs);
        const filledSig = this._views.map((v) => (v.state !== 'empty' ? '1' : '0')).join('');
        if (filledSig !== this._filledSig) {
            this._filledSig = filledSig;
            this._relayout();
        } else {
            this._render();
        }
        if (this._openRole) {
            const view = this._views[SUPPORT_ROLES.indexOf(this._openRole)];
            if (view && supportSlotOpensCard(view)) this._renderCard(); else this.closeCard();
        }
    }

    private _render(): void {
        const layout = this._layout;
        if (!layout || this._views.length === 0) return;
        const cfg = this._cfg;
        const sl0 = layout.slotLayout;
        this._slots.forEach((slot, i) => {
            const v = this._views[i];
            const rect = layout.slots[i];
            const sl = SUPPORT_ROLES[i] === 'strategist' ? layout.strategistLayout : sl0;
            const filled = v.state !== 'empty';
            this._drawSlotBg(slot.bg, rect, v);
            if (!filled) {
                // 空槽：收成窄框（虛線框＋「未編入」），不畫頭像、名稱與摘要；寬度仍是 emptySlotPx，不擠壓其他槽
                slot.avatarNode.active = false;
                slot.title.node.active = false;
                slot.name.node.active = false;
                slot.summary.node.active = false;
                slot.badge.node.active = true;
                slot.ring.clear();
                const emptyFont = fitSupportFontSize([v.name], layout.slotLayout.titleFont, layout.emptyLabel.width, cfg.minFontPx * this._unitsPerPx);
                // 空槽文字可能是拉丁字母（en「Unassigned」），估寬與實際字寬有落差；SHRINK 讓引擎再縮到框內，不被 CLAMP 裁切（812 en 實跑 FAIL 修正）
                slot.badge.overflow = Label.Overflow.SHRINK;
                this._setText(slot.badge, v.name, layout.emptyLabel, emptyFont, hex(cfg.emptyTint), true);
                return;
            }
            // 頭像：空槽不顯示；失能灰階；位置與尺寸取版型矩形
            slot.avatarNode.active = filled;
            this._place(slot.avatarNode, sl.avatar);
            slot.avatar.grayscale = v.state === 'disabled';
            if (filled && v.generalId) this._loadAvatar(slot, v.generalId);
            // 冷卻環
            this._drawRing(slot, sl.avatar, v);
            // 文字（依版型顯示，過長截字加省略號）
            const title = slot.title; const name = slot.name; const summary = slot.summary; const badge = slot.badge;
            if (sl.mode === 'avatar') {
                title.node.active = false; name.node.active = false; summary.node.active = false;
                badge.node.active = true;
                this._setText(badge, v.state === 'disabled' ? services().i18n.t('battle.support.badge.disabled') : v.shortTitle, sl.badge!, sl.titleFont, hex(v.state === 'disabled' ? '#FFB3A8' : this._cfg.titleTint));
            } else {
                badge.node.active = v.state === 'disabled';
                if (v.state === 'disabled' && sl.title) {
                    const r = { x: sl.avatar.x, y: sl.avatar.y, width: sl.avatar.width, height: sl.titleFont * 1.2 };
                    this._setText(badge, services().i18n.t('battle.support.badge.disabled'), r, sl.titleFont * 0.9, hex('#FFB3A8'));
                }
                title.node.active = !!sl.title;
                name.node.active = !!sl.name;
                summary.node.active = !!sl.summary && filled;
                if (sl.title) this._setText(title, v.title, sl.title, sl.titleFont, hex(this._cfg.titleTint));
                if (sl.name) this._setText(name, v.name, sl.name, sl.nameFont, hex(filled ? this._cfg.nameTint : this._cfg.emptyTint));
                if (sl.summary && filled) {
                    // 摘要（環境、缺口）不截字：先縮字到放得下（不低於最小字級），規格 §2.6.2
                    const font = fitSupportFontSize(v.summary.split('\n'), sl.summaryFont, sl.summary.width, cfg.minFontPx * this._unitsPerPx);
                    this._setText(summary, v.summary, sl.summary, font, hex(this._cfg.summaryTint), true);
                }
            }
        });
    }

    private _place(node: Node, r: SupportRect, centered = false): void {
        const tf = node.getComponent(UITransform);
        if (!tf) return;
        tf.setContentSize(r.width, r.height);
        if (centered) node.setPosition(r.x + r.width / 2, r.y + r.height / 2, 0);
        else if (node.getComponent(Label)) node.setPosition(r.x, r.y + r.height / 2, 0);
        else node.setPosition(r.x, r.y, 0);
        const sprite = node.getComponent(Sprite);
        if (sprite) tf.setContentSize(r.width, r.height);
    }

    /** keepWhole＝不截字（呼叫端已用 fitSupportFontSize 縮字）；否則逐行截字加省略號 */
    private _setText(label: Label, text: string, r: SupportRect, font: number, color: Color, keepWhole = false): void {
        const badge = label.node.name === 'Badge';
        label.fontSize = font;
        label.lineHeight = Math.ceil(font * 1.15);
        label.color = color;
        // 摘要可能有多行（軍師槽：環境、缺口）；縮字模式下整段保留，不加省略號
        label.string = keepWhole ? text : text.split('\n').map((line) => clipTextToWidth(line, font, r.width)).join('\n');
        label.horizontalAlign = badge ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
        this._place(label.node, r, badge);
    }

    private _drawSlotBg(g: Graphics, rect: SupportRect, v: SupportSlotView): void {
        const cfg = this._cfg;
        g.clear();
        const w = rect.width; const h = rect.height; const radius = Math.min(h * 0.16, 14 * this._unitsPerPx);
        const lw = Math.max(1.5, 2 * this._unitsPerPx);
        if (v.state === 'empty') {
            g.fillColor = hex(cfg.fill, Math.round(cfg.fillAlpha * 0.55));
            g.roundRect(0, 0, w, h, radius);
            g.fill();
            g.strokeColor = hex(cfg.ringEmpty);
            g.lineWidth = lw;
            this._dashedRoundRect(g, lw / 2, lw / 2, w - lw, h - lw, 10 * this._unitsPerPx, 6 * this._unitsPerPx);
            return;
        }
        g.fillColor = hex(cfg.fill, cfg.fillAlpha);
        g.roundRect(0, 0, w, h, radius);
        g.fill();
        g.lineWidth = lw;
        g.strokeColor = hex(v.state === 'disabled' ? cfg.ringDisabled : cfg.ringPlayer);
        g.roundRect(lw / 2, lw / 2, w - lw, h - lw, radius);
        g.stroke();
    }

    /** 虛線矩形：沿四邊畫短線段（不用貼圖，省圖集） */
    private _dashedRoundRect(g: Graphics, x: number, y: number, w: number, h: number, dash: number, gap: number): void {
        const edge = (x0: number, y0: number, x1: number, y1: number): void => {
            const len = Math.hypot(x1 - x0, y1 - y0);
            const dx = (x1 - x0) / len; const dy = (y1 - y0) / len;
            for (let d = 0; d < len; d += dash + gap) {
                const e = Math.min(d + dash, len);
                g.moveTo(x0 + dx * d, y0 + dy * d);
                g.lineTo(x0 + dx * e, y0 + dy * e);
            }
        };
        edge(x, y, x + w, y); edge(x + w, y, x + w, y + h); edge(x + w, y + h, x, y + h); edge(x, y + h, x, y);
        g.stroke();
    }

    /** 冷卻環：進度弧（沒有主動技不畫）；就緒時整圈亮金並輕微呼吸（與奧義 SP 環語言一致、尺寸較小） */
    private _drawRing(slot: SlotUi, avatar: SupportRect, v: SupportSlotView): void {
        const g = slot.ring;
        g.clear();
        Tween.stopAllByTarget(slot.ringOpacity);
        slot.ringOpacity.opacity = 255;
        if (v.cooldownProgress === null) return;
        const cx = avatar.x + avatar.width / 2; const cy = avatar.y + avatar.height / 2;
        const r = avatar.width / 2 + Math.max(1.5, 2 * this._unitsPerPx);
        g.lineWidth = Math.max(2, 3 * this._unitsPerPx);
        g.strokeColor = hex('#5A4A2A', 220);
        g.circle(cx, cy, r);
        g.stroke();
        if (v.ready) {
            g.strokeColor = hex(READY_RING_COLOR);
            g.circle(cx, cy, r);
            g.stroke();
            tween(slot.ringOpacity).repeatForever(tween().to(0.8, { opacity: 150 }).to(0.8, { opacity: 255 })).start();
            return;
        }
        // 進度弧：已走過的冷卻比例（1＝剛施放，弧隨回合縮短）
        g.strokeColor = hex('#D4AF37');
        const start = Math.PI / 2;
        g.arc(cx, cy, r, start, start + Math.PI * 2 * v.cooldownProgress, true);
        g.stroke();
    }

    private _loadAvatar(slot: SlotUi, generalId: string): void {
        if (slot.avatarId === generalId && slot.avatar.spriteFrame) return;
        slot.avatarId = generalId;
        const seq = ++slot.avatarSeq;
        void loadGeneralAvatar(generalId).then((frame) => {
            if (seq !== slot.avatarSeq || !frame || !slot.avatar.isValid) return;
            slot.avatar.spriteFrame = frame;
        }).catch(() => undefined);
    }

    // ── 互動 ──────────────────────────────────────────────────────────────

    private _onSlotTap(role: SupportRole): void {
        if (this._openRole === role) { this.closeCard(); return; }
        this.openCard(role);
    }

    private _startOutsideListen(): void {
        if (this._outsideListening) return;
        this._outsideListening = true;
        input.on(Input.EventType.TOUCH_START, this._onOutside, this);
        input.on(Input.EventType.MOUSE_DOWN, this._onOutside, this);
    }

    private _stopOutsideListen(): void {
        if (!this._outsideListening) return;
        this._outsideListening = false;
        input.off(Input.EventType.TOUCH_START, this._onOutside, this);
        input.off(Input.EventType.MOUSE_DOWN, this._onOutside, this);
    }

    /** 點彈卡外部關閉（不吞事件，點棋盤仍會穿透）；點到槽由槽自己切換 */
    private _onOutside(event: { getUILocation?: () => { x: number; y: number } }): void {
        const loc = event.getUILocation?.();
        if (!loc || !this._card?.root.activeInHierarchy) return;
        // getUILocation 是畫布（設計解析度）座標，節點世界框要先扣掉畫布原點才同一空間（X、Y 都要扣）
        const canvas = this.node.parent;
        const ctf = canvas?.getComponent(UITransform);
        const ox = canvas && ctf ? canvas.worldPosition.x - ctf.width * ctf.anchorX : 0;
        const oy = canvas && ctf ? canvas.worldPosition.y - ctf.height * ctf.anchorY : 0;
        const inside = (n: Node): boolean => {
            const box = n.getComponent(UITransform)?.getBoundingBoxToWorld();
            if (!box) return false;
            const bx = box.x - ox, by = box.y - oy;
            return loc.x >= bx && loc.x <= bx + box.width && loc.y >= by && loc.y <= by + box.height;
        };
        if (inside(this._card.root)) return;
        if (this._slots.some((s) => s.root.activeInHierarchy && inside(s.root))) return;
        this.closeCard();
    }

    // ── 彈卡 ──────────────────────────────────────────────────────────────

    private _ensureCard(): CardUi {
        if (this._card?.root.isValid) return this._card;
        const root = new Node(CARD_NODE);
        root.layer = this.node.layer;
        this.node.addChild(root);
        root.addComponent(UITransform).setAnchorPoint(0, 0);
        const bg = root.addComponent(Graphics);
        const pNode = new Node('Portrait');
        pNode.layer = root.layer;
        root.addChild(pNode);
        pNode.addComponent(UITransform).setAnchorPoint(0, 0);
        const portrait = pNode.addComponent(Sprite);
        portrait.sizeMode = Sprite.SizeMode.CUSTOM;
        const name = makeLabel(root, 'CardName', true);
        const title = makeLabel(root, 'CardTitle', true);
        const body = makeLabel(root, 'CardBody');
        body.enableWrapText = true;
        body.verticalAlign = Label.VerticalAlign.TOP;
        body.node.getComponent(UITransform)!.setAnchorPoint(0, 1);
        const close = new Node('CardClose');
        close.layer = root.layer;
        root.addChild(close);
        close.addComponent(UITransform);
        const closeLabel = makeLabel(close, 'Glyph', true);
        closeLabel.string = '✕';
        closeLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        closeLabel.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        close.on(Node.EventType.TOUCH_END, () => this.closeCard(), this);
        const activate = new Node('CardActivate');
        activate.layer = root.layer;
        root.addChild(activate);
        activate.addComponent(UITransform);
        activate.addComponent(Graphics);
        const activateLabel = makeLabel(activate, 'Caption', true);
        activateLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        activateLabel.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        activate.on(Node.EventType.TOUCH_END, () => {
            // 冷卻中的灰階鈕不發動（控制器也會擋，這裡先不打擾）
            const v = this._openRole ? this._views[SUPPORT_ROLES.indexOf(this._openRole)] : null;
            if (this._openRole && v && supportCardShowsActivate(v)) this.onActivate?.(this._openRole);
        }, this);
        this._card = { root, bg, portrait, name, title, body, close, activate, activateLabel, seq: 0 };
        return this._card;
    }

    private _renderCard(): void {
        const layout = this._layout;
        if (!layout || !this._openRole) return;
        const idx = SUPPORT_ROLES.indexOf(this._openRole);
        const v = this._views[idx];
        if (!v || !supportSlotOpensCard(v) || !v.general) { this.closeCard(); return; }
        const card = this._ensureCard();
        const u = this._unitsPerPx;
        const vs = view.getVisibleSize();
        const showAct = supportCardShowsActivate(v) || supportCardShowsCooling(v);
        const size = supportCardSize(this._cfg, services().i18n.currentLocale, showAct);
        const fit = Math.min(1, (vs.height * size.maxHeightRatio) / (size.height * u), vs.width / (size.width * u));
        const s = u * fit;
        const rowLeftWorld = this.node.worldPosition.x - this._canvasOriginX();
        const rect = supportCardRect(layout.slots[idx], layout.rowHeight, rowLeftWorld, vs.width, size.width * s, size.height * s, 8 * u);
        card.root.active = true;
        card.root.setSiblingIndex(this.node.children.length - 1);
        card.root.setPosition(rect.x, rect.y, 0);
        card.root.getComponent(UITransform)!.setContentSize(rect.width, rect.height);
        // 底板
        const g = card.bg; g.clear();
        const radius = 12 * s;
        g.fillColor = hex('#0D0A08', 238);
        g.roundRect(0, 0, rect.width, rect.height, radius); g.fill();
        g.lineWidth = Math.max(1.5, 2 * s);
        g.strokeColor = hex(this._cfg.ringPlayer);
        g.roundRect(g.lineWidth / 2, g.lineWidth / 2, rect.width - g.lineWidth, rect.height - g.lineWidth, radius); g.stroke();
        // 肖像（頭像）
        const pad = 12 * s; const pSize = 84 * s;
        card.portrait.node.setPosition(pad, rect.height - pad - pSize, 0);
        card.portrait.node.getComponent(UITransform)!.setContentSize(pSize, pSize);
        card.portrait.grayscale = v.state === 'disabled';
        const seq = ++card.seq;
        void loadGeneralAvatar(v.general.id).then((frame) => {
            if (seq !== card.seq || !frame || !card.portrait.isValid) return;
            card.portrait.spriteFrame = frame;
        }).catch(() => undefined);
        // 姓名＋職稱（星級以稀有度字樣代表）
        const textX = pad + pSize + pad;
        const textW = rect.width - textX - pad - 28 * s;
        const nameFont = 26 * s; const titleFont = 18 * s; const bodyFont = 17 * s;
        this._cardText(card.name, v.name, textX, rect.height - pad - nameFont * 0.7, textW, nameFont, hex(this._cfg.nameTint));
        const rarity = v.general.rarity ? ` · ${v.general.rarity}` : '';
        this._cardText(card.title, `${v.title}${rarity}`, textX, rect.height - pad - nameFont * 1.5 - titleFont * 0.6, textW, titleFont, hex(this._cfg.titleTint));
        // 內文
        const t = (key: string, ...args: string[]) => services().i18n.t(key, ...args);
        const lines = supportCardLines(t, v);
        const bodyTop = rect.height - pad - pSize - pad * 0.8;
        const bodyW = rect.width - pad * 2;
        // 發動／冷卻鈕佔右下角；英日文較長，內文底緣要抬到鈕頂之上並略縮字級，免得最後一行（アクティブスキル）被蓋住。
        // 卡片同時加寬加高（supportCardSize），仍放不下就整段縮字，不裁掉後段。只限 ja／en，zh-TW 版面維持原樣。
        const actH = Math.max(34 * s, 44 * u);
        const bodyFontUse = size.longText ? bodyFont * 0.9 : bodyFont;
        const bodyBottom = size.longText ? pad + actH + pad * 0.5 : pad;
        card.body.fontSize = bodyFontUse;
        card.body.lineHeight = Math.ceil(bodyFontUse * 1.35);
        card.body.color = hex('#E8DCC0');
        card.body.string = lines.join('\n');
        card.body.overflow = size.longText ? Label.Overflow.SHRINK : Label.Overflow.CLAMP;
        card.body.node.getComponent(UITransform)!.setContentSize(bodyW, Math.max(10, bodyTop - bodyBottom));
        card.body.node.setPosition(pad, bodyTop, 0);
        // 關閉鈕（右上）
        const cs = 26 * s;
        // 熱區至少 48 螢幕 px（PROG-2-11210）；字形仍照 cs 繪製；熱區貼齊卡片右上角、不伸出卡外
        const closeHit = battleHitSize(cs * 1.6, u);
        card.close.getComponent(UITransform)!.setContentSize(closeHit, closeHit);
        const closeAt = cornerHitCenter(rect.width, rect.height, closeHit);
        card.close.setPosition(closeAt.x, closeAt.y, 0);
        const glyph = card.close.getChildByName('Glyph')!.getComponent(Label)!;
        glyph.fontSize = cs; glyph.lineHeight = cs; glyph.color = hex('#F2E6C8');
        glyph.node.getComponent(UITransform)!.setContentSize(cs * 1.6, cs * 1.6);
        // 發動鈕：就緒時亮綠可按；冷卻中灰階禁用並顯示剩餘回合（規格 §8.1.1、待決 A-3 建議）；沒有主動技或失能不顯示。
        // 觸控下限 44 螢幕 px（換算成設計單位 44*u），寬約為卡寬 0.4 以上
        const ready = supportCardShowsActivate(v);
        const cooling = supportCardShowsCooling(v);
        card.activate.active = ready || cooling;
        if (ready || cooling) {
            const bh = actH;
            const bw = Math.max(96 * s, rect.width * 0.4, 44 * u);
            card.activate.getComponent(UITransform)!.setContentSize(bw, bh);
            card.activate.setPosition(rect.width - pad - bw / 2, pad + bh / 2, 0);
            const ag = card.activate.getComponent(Graphics)!; ag.clear();
            ag.fillColor = hex(ready ? '#2F7352' : '#3A3A3A'); ag.roundRect(-bw / 2, -bh / 2, bw, bh, 8 * s); ag.fill();
            ag.lineWidth = Math.max(1.5, 2 * s); ag.strokeColor = hex(ready ? '#D4AF37' : '#6A6A6A'); ag.roundRect(-bw / 2, -bh / 2, bw, bh, 8 * s); ag.stroke();
            card.activateLabel.string = ready ? t('battle.support.card.activate') : t('battle.support.cooldownRemain', String(v.cooldownRemaining ?? 0));
            const aFont = Math.min(18 * s, bh * 0.5);
            card.activateLabel.fontSize = aFont; card.activateLabel.lineHeight = Math.ceil(aFont * 1.2);
            card.activateLabel.color = hex(ready ? '#F4F7E8' : '#9A9A9A');
            card.activateLabel.node.getComponent(UITransform)!.setContentSize(bw, bh);
            // 只放大點擊熱區到 48 螢幕 px（底板仍照 bw×bh 繪製，PROG-2-11210）
            card.activate.getComponent(UITransform)!.setContentSize(battleHitSize(bw, u), battleHitSize(bh, u));
        }
    }

    private _cardText(label: Label, text: string, x: number, yCenter: number, w: number, font: number, color: Color): void {
        label.fontSize = font; label.lineHeight = Math.ceil(font * 1.15); label.color = color;
        label.string = clipTextToWidth(text, font, w);
        label.node.getComponent(UITransform)!.setContentSize(w, font * 1.3);
        label.node.setPosition(x, yCenter, 0);
    }
}

