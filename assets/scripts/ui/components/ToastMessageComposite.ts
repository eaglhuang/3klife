// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2)；主戰場UI規格書.md §4.6（PROG-2-10331）
/**
 * ToastMessageComposite — 全域吐司提示系統（Composite 版）
 * Wave 2 migration from ToastMessage - temporary floating notifications
 */
import { _decorator, Canvas, Color, Graphics, Label, Node, UIOpacity, UITransform, Vec3, view, Widget } from 'cc';
import { BATTLE_BANNER_LAYOUT } from '../../core/data/BattleBannerLayoutData';
import { bannerCenterOffset } from '../../core/systems/BannerPlacement';
import { battleOverlayArbiter, dimRectsExcluding, toastLayerOf, type OverlayClaimEvent } from '../../core/systems/BattleOverlayPriority';
import { importantHoldSec, toastLevelOf, type ToastLevel } from '../../core/systems/ToastPlacement';
import { stepToastFx, TOAST_FX_OUT_MS, type ToastFx } from '../../core/systems/ToastMotion';
import { activeBattlePhoneFrame, isBattlePhoneOverlayOpen, phoneRectToCanvas, setBattleToastShowing, watchBattleHintTurn } from '../core/BattlePhoneFrame';
import { guideCardBottomPx, watchGuideCardBottom } from './NeedDeployHintComposite';
import { PHONE_NOTICE_FONT, PHONE_NOTICE_LINE, phoneToastTop } from '../../core/systems/BattlePhoneLayout';
import { BATTLE_HUD_REGIONS } from '../core/BattleCoachPlacement';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { battleToastHoldSeconds, dropStaleToasts, isToastStale, mergeHeldToasts, ToastQueue } from '../core/ToastQueue';

const { ccclass, property } = _decorator;

export interface ToastOptions {
    text: string;
    duration?: number;
    yOffset?: number;
    /** 提示等級：important＝戰場暗幕提示（不擋操作）；其餘一般提示條 */
    level?: ToastLevel;
    /** 指定層級（目前只認 strategistHint＝軍師提示）；沒給依 level 決定 */
    layer?: string;
    /** 被橫幅壓下後不因過期丟棄（PROG-2-11308） */
    surviveOverlay?: boolean;
}

export interface LegacyToastOptions {
    color?: Color;
    duration?: number;
    key?: string;
    blocking?: boolean;
    level?: ToastLevel;
    layer?: string;
    placement?: 'top' | 'center';
    /** 短暫狀態提示（PROG-2-10557）：立刻取代目前這句、不排隊、被橫幅壓下時直接丟掉不補播 */
    transient?: boolean;
    /** 被橫幅壓下後不因過期丟棄（PROG-2-11308） */
    surviveOverlay?: boolean;
}

/** 手機選單開著時，多久再看一次能不能播 */
const PANEL_RECHECK_MS = 400;

/** 排隊中的一句提示；message 供 ToastQueue 判斷重複 */
interface QueuedToast {
    message: string;
    duration: number;
    color?: Color;
    /** 排進佇列的時間（毫秒）；過期的提示不再補播（QA 11/25） */
    queuedAtMs?: number;
    level: ToastLevel;
    /** 優先序層級（battle-overlay-priority.json 的 id） */
    layer: string;
    /** 畫面正中央（棋盤與底排之間）；false 則放在標題列下方的空帶 */
    center?: boolean;
    /** 短暫狀態提示：不排隊、不補播（PROG-2-10557） */
    transient?: boolean;
}

@ccclass('ToastMessageComposite')
export class ToastMessageComposite extends CompositePanel {
    @property
    defaultDuration = 2.0;

    private _binder: UITemplateBinder | null = null;
    private _isMounted = false;
    private _messageLabel: Label | null = null;
    /** 提示淡入／停留／淡出的真實時間狀態（PROG-2-11308）：不吃戰場 x2 與暫停的 dt，停留秒數就是設定的秒數 */
    private _fx: ToastFx | null = null;
    /** 淡出走完時要做的事（播下一句或收起節點） */
    private _fxDone: (() => void) | null = null;
    /**
     * 連發時排隊依序播，後一句不蓋掉玩家還沒讀的前一句（PROG-2-9341）。
     * 戰場換回合常同時跳兩三句（殘局爆發、軍勢已用盡、敵軍來襲），原本只看得到最後一句。
     * 規則與大廳版 ToastMessage 共用 ToastQueue：前一句已顯示 1.5 秒且沒人排隊時才直接取代，保留點擊的即時回饋。
     * 排隊中的提示依層級優先序挑下一句（重要提示 ＞ 軍師提示 ＞ 一般提示條）。
     */
    private _queue = new ToastQueue<QueuedToast>();
    /**
     * 高層橫幅（勝敗、招式名、回合）播放期間暫停顯示（PROG-2-9416、PROG-2-10331）：提示框會與橫幅疊字。
     * 暫停期間新來的與被收起的先存著，橫幅收掉後依序播。用真實時間計時：本節點暫停時會被關掉，cc 排程會跟著停。
     */
    private _holdUntilMs = 0;
    private _held: QueuedToast[] = [];
    private _holdTimer: ReturnType<typeof setTimeout> | null = null;
    /** 正在顯示的提示屬於哪一層；高層橫幅開播時據此判斷要不要讓路 */
    private _currentLayer: string | null = null;
    private _unsubOverlay: (() => void) | null = null;
    private _unwatchHints: (() => void) | null = null;
    private _unsubRelease: (() => void) | null = null;
    /** 重要提示的暗幕：不擋操作（沒有 BlockInputEvents、沒有點擊監聽），第一次用到才建、之後重用 */
    private _dim: Node | null = null;
    private _dimGfx: Graphics | null = null;
    private _dimDrawnKey = '';

    /** 暫停顯示 seconds 秒；正在顯示的那句與排隊的先淡出收起，之後從頭播 */
    public holdFor(seconds: number): void {
        if (!(seconds > 0)) return;
        const now = Date.now();
        // 短暫狀態提示講的是當下，橫幅過後補播只會過時誤導，直接丟掉（PROG-2-10557）
        const unread = this._queue.drain().filter((t) => !t.transient);
        this._fx = null;
        this._fxDone = null;
        this._presenting = false;
        this._currentLayer = null;
        this._held = mergeHeldToasts(unread, this._held);
        this._armHold(now + seconds * 1000);
        if (unread.length > 0) this._fadeOutForHold();
    }

    /** 設定（或延長）暫停到什麼時候，並重排釋放計時 */
    private _armHold(untilMs: number): void {
        const now = Date.now();
        this._holdUntilMs = Math.max(this._holdUntilMs, untilMs);
        if (this._holdTimer) clearTimeout(this._holdTimer);
        this._holdTimer = null;
        // 全屏演出未收尾（結束時間無限）：不排計時器，等登記簿釋放時由 _releaseHeld 接手
        if (!Number.isFinite(this._holdUntilMs)) return;
        this._holdTimer = setTimeout(() => this._releaseHeld(), Math.max(0, this._holdUntilMs - now));
    }

    /** 被高層壓下去的提示快速淡出，不硬切（PROG-2-10331）；淡出途中若已恢復播放就不關節點 */
    private _fadeOutForHold(): void {
        const opacity = this.node.getComponent(UIOpacity);
        if (!opacity || !this.node.active) { this._hideDim(); return; }
        const fadeMs = battleOverlayArbiter().config.holdFadeSec * 1000;
        this._startFx({ phase: 'out', startMs: Date.now(), holdMs: 0, outMs: fadeMs, fromAlpha: opacity.opacity }, () => {
            if (!this._holdTimer) return;
            this._hideDim();
            this._sleep();
        });
    }

    /** 開始一段真實時間的淡入停留淡出（或淡出）；結束時呼叫 done */
    private _startFx(fx: ToastFx, done: () => void): void {
        this._fx = fx;
        this._fxDone = done;
    }

    /** 每幀依真實時鐘推進提示的透明度（節點啟用時才會被呼叫）；戰場 x2 與奧義暫停都不影響停留秒數 */
    protected update(): void {
        const fx = this._fx;
        const opacity = this.node.getComponent(UIOpacity);
        if (!fx || !opacity) return;
        const step = stepToastFx(fx, Date.now());
        opacity.opacity = Math.round(step.alpha);
        if (!step.done) { this._fx = step.fx; return; }
        const done = this._fxDone;
        this._fx = null;
        this._fxDone = null;
        done?.();
    }

    private _releaseHeld(): void {
        this._holdTimer = null;
        if (!this.node || !this.node.isValid) return;
        const now = Date.now();
        const arbiter = battleOverlayArbiter();
        const held = dropStaleToasts(this._held, now);
        // 釋放當下又有高層在播（例如招式名橫幅接著回合橫幅）：續等，不在兩條橫幅之間閃出來
        const until = held.length === 0 ? 0 : Math.min(...held.map((t) => this._blockedUntil(t.layer, now)));
        if (until > now) {
            this._held = held;
            this._holdUntilMs = 0;
            this._armHold(until);
            return;
        }
        this._holdUntilMs = 0;
        this._held = [];
        // 同時存著多句時，層級高的先播（同層先進先出）
        const ordered = [...held].sort((a, b) => arbiter.rankOf(b.layer) - arbiter.rankOf(a.layer));
        for (const toast of ordered) void this.show(toast.message, toast.duration, { color: toast.color, level: toast.level, layer: toast.layer });
    }

    /** 有更高層的橫幅開播：正在顯示的提示讓路（淡出後存著，橫幅播完再播） */
    private _onOverlayClaim(e: OverlayClaimEvent): void {
        const arbiter = battleOverlayArbiter();
        if (!this._presenting || !this._currentLayer) return;
        if (arbiter.rankOf(e.layer) <= arbiter.rankOf(this._currentLayer)) return;
        this.holdFor(Math.max(0, e.endMs - Date.now()) / 1000 + arbiter.config.settleMs / 1000);
    }

    protected onDestroy(): void {
        this._unwatchCard?.();
        this._unwatchHints?.();
        this._unwatchHints = null;
        setBattleToastShowing(false);
        this._unsubOverlay?.();
        this._unsubOverlay = null;
        this._unsubRelease?.();
        this._unsubRelease = null;
        if (this._holdTimer) {
            clearTimeout(this._holdTimer);
            this._holdTimer = null;
        }
        this._held = [];
        this._fx = null;
        this._fxDone = null;
        this.unmount();
        this._isMounted = false;
    }

    public async show(options: ToastOptions): Promise<void>;
    public async show(message: string, duration?: number, options?: LegacyToastOptions): Promise<void>;
    public async show(
        optionsOrMessage: ToastOptions | string,
        duration = this.defaultDuration,
        legacyOptions?: LegacyToastOptions,
    ): Promise<void> {
        const options: ToastOptions = typeof optionsOrMessage === 'string'
            ? {
                text: optionsOrMessage,
                duration: legacyOptions?.duration ?? duration,
                level: legacyOptions?.level,
                layer: legacyOptions?.layer,
                placement: legacyOptions?.placement,
                transient: legacyOptions?.transient,
                surviveOverlay: legacyOptions?.surviveOverlay,
            }
            : optionsOrMessage;
        const level = toastLevelOf(options.level);
        const toast: QueuedToast = {
            message: options.text,
            duration: options.duration ?? this.defaultDuration,
            color: typeof optionsOrMessage === 'string' ? legacyOptions?.color : undefined,
            // 缺 queuedAtMs 的提示不會被 dropStaleToasts 丟掉（surviveOverlay，PROG-2-11308）
            queuedAtMs: options.surviveOverlay ? undefined : Date.now(),
            level,
            layer: toastLayerOf(level, options.layer),
            center: options.placement === 'center',
            transient: options.transient,
        };
        this._ensureOverlaySubscription();

        // 高層橫幅還在（回合橫幅、招式名橫幅、勝敗橫幅）：先存著，播完再播（PROG-2-9416、PROG-2-10331）
        const blockedUntil = this._blockedUntil(toast.layer, Date.now());
        if (toast.transient && (this._holdTimer || blockedUntil > Date.now())) return;
        if (this._holdTimer || blockedUntil > Date.now()) {
            this._held = mergeHeldToasts(this._held, [toast]);
            if (!this._holdTimer) this._armHold(blockedUntil);
            return;
        }

        // 上一句的淡出被外力中斷（節點被關掉）時不會走到播下一句，這裡清掉殘留的排隊，免得之後的提示全卡住
        if (!this._fx && !this._presenting) this._queue.clear();
        // 短暫狀態提示不排在別句後面：清掉排隊並立刻取代目前這句（PROG-2-10557）
        if (toast.transient) this._queue.clear();
        if (this._queue.offer(toast, Date.now() / 1000)) await this._present(toast);
    }

    /** 高層橫幅，或手機選單還開著：提示先等，選單關掉再播（放太久的照原規則丟掉） */
    private _blockedUntil(layer: string, now: number): number {
        const until = battleOverlayArbiter().blockedUntilMs(layer, now);
        return activeBattlePhoneFrame() && isBattlePhoneOverlayOpen() ? Math.max(until, now + PANEL_RECHECK_MS) : until;
    }

    private _sleep(): void {
        this.node.active = false;
        setBattleToastShowing(false);
    }

    private _ensureOverlaySubscription(): void {
        if (!this._unwatchHints) this._unwatchHints = watchBattleHintTurn(() => {
            if (this._presenting && activeBattlePhoneFrame() && isBattlePhoneOverlayOpen()) this.holdFor(PANEL_RECHECK_MS / 1000);
        });
        if (!this._unsubOverlay) this._unsubOverlay = battleOverlayArbiter().subscribe((e) => this._onOverlayClaim(e));
        // 登記簿有層級釋放（例如全屏演出收尾）：被壓下的提示重新判斷，能播就播
        if (!this._unsubRelease) this._unsubRelease = battleOverlayArbiter().subscribeRelease(() => this._releaseHeld());
    }

    /** 正在等版面掛載或正在播的期間為 true */
    private _presenting = false;

    private async _present(toast: QueuedToast): Promise<void> {
        this._presenting = true;
        this._currentLayer = toast.layer;
        if (!this._isMounted) {
            await this.mount('toast-message-screen');
            this._isMounted = true;
            // 等版面掛載的期間剛好開始橫幅：這句改去排隊，橫幅收掉後再播（PROG-2-9416）
            const blockedUntil = this._blockedUntil(toast.layer, Date.now());
            if (this._holdTimer || blockedUntil > Date.now()) {
                this._held = mergeHeldToasts([toast], this._held);
                this._presenting = false;
                this._currentLayer = null;
                if (!this._holdTimer) this._armHold(blockedUntil);
                return;
            }
        }

        if (this._messageLabel) {
            this._messageLabel.string = toast.message;
            if (toast.color) this._messageLabel.color = toast.color;
        }

        this.node.active = true;
        setBattleToastShowing(true);
        const important = toast.level === 'important';
        this._placeToastRoot(toast.center, important);
        if (important) this._showDim();
        else this._hideDim();
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);

        opacity.opacity = 0;

        // 重要提示至少停留 importantMinHoldSec，不受排隊縮短；一般提示後面有人排隊時縮短停留（PROG-2-9343）
        const hold = important ? importantHoldSec(toast.duration) : battleToastHoldSeconds(toast.duration, this._queue.pendingCount);
        this._startFx({ phase: 'in', startMs: Date.now(), holdMs: Math.max(0.5, hold - 0.3) * 1000, outMs: TOAST_FX_OUT_MS, fromAlpha: 0 }, () => {
            const next = this._nextFreshToast();
            if (next) {
                void this._present(next);
                return;
            }
            this._presenting = false;
            this._currentLayer = null;
            this._hideDim();
            this._sleep();
        });
    }

    /** 取下一句還沒過期的提示（層級高的先播）；排太久的直接丟掉 */
    private _nextFreshToast(): QueuedToast | null {
        const now = Date.now();
        const arbiter = battleOverlayArbiter();
        const pick = (pending: readonly QueuedToast[]) => arbiter.pickNextIndex(pending, (t) => t.layer);
        let next = this._queue.next(now / 1000, pick);
        while (next && next.queuedAtMs !== undefined && isToastStale(next.queuedAtMs, now)) next = this._queue.next(now / 1000, pick);
        return next;
    }

    private _unwatchCard: (() => void) | null = null;

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._messageLabel = binder.getLabel('Message');
        // 戰場提示條改依錨點＋比例規則放（BattleBannerLayoutData）：關掉 Widget，避免被父節點尺寸帶偏
        const widget = this.node.getChildByName('ToastRoot')?.getComponent(Widget);
        if (widget) widget.enabled = false;
        this._placeToastRoot();
        this._unwatchCard?.();
        this._unwatchCard = watchGuideCardBottom(() => { if (this.node.isValid && activeBattlePhoneFrame()) this._placeToastRoot(); });
    }

    /** 所在 Canvas 的尺寸與世界中心；父節點 Toast 只有 400x60 且被別處搬動，不能當基準 */
    private _canvasMetrics(): { width: number; height: number; origin: Vec3 } {
        let canvasNode: Node | null = this.node;
        while (canvasNode && !canvasNode.getComponent(Canvas)) canvasNode = canvasNode.parent;
        const cu = canvasNode?.getComponent(UITransform);
        const size = cu ? cu.contentSize : view.getVisibleSize();
        return { width: size.width, height: size.height, origin: canvasNode ? canvasNode.worldPosition : new Vec3() };
    }

    /** 手機：整條改成提示格的寬、字 14px 起換行往下長（整條等比縮小會讓字只剩幾 px）；回傳條高 */
    private _sizePhoneToast(root: Node, width: number, minHeight: number, unitsPerPx: number): number {
        const label = this._messageLabel;
        const tf = label?.node.getComponent(UITransform);
        const rootTf = root.getComponent(UITransform);
        if (!label || !tf || !rootTf) return minHeight;
        label.fontSize = Math.round(PHONE_NOTICE_FONT * unitsPerPx);
        label.lineHeight = Math.round(PHONE_NOTICE_LINE * unitsPerPx);
        label.overflow = Label.Overflow.RESIZE_HEIGHT;
        label.enableWrapText = true;
        tf.width = width - 16 * unitsPerPx;
        (label as unknown as { updateRenderData?: (force: boolean) => void }).updateRenderData?.(true);
        const height = Math.max(minHeight, tf.height + 8 * unitsPerPx);
        rootTf.setContentSize(width, height);
        return height;
    }

    /** 依規則把 ToastRoot 放到標題列之下的空帶；重要提示再往上貼齊軍勢列下緣；center 時放畫布正中央（棋盤與底排之間）。 */
    private _placeToastRoot(center = false, important = false): void {
        const root = this.node.getChildByName('ToastRoot');
        if (!root) return;
        const { width, height, origin } = this._canvasMetrics();
        const phone = activeBattlePhoneFrame();
        if (phone) {
            // 手機：一律放在血條下方，不擋戰場中央；太寬就等比縮到格子內
            const t = phone.layout.toast;
            const r = phoneRectToCanvas(phone, { ...t, y: phoneToastTop(t, guideCardBottomPx()) });
            const h = this._sizePhoneToast(root, r.w, r.h, phone.unitsPerPx);
            root.setScale(1, 1, 1);
            // 多行時往下長，上緣固定在提示格上緣
            root.setWorldPosition(origin.x + r.x, origin.y + r.y + (r.h - h) / 2, 0);
            return;
        }
        root.setScale(1, 1, 1);
        if (center) {
            root.setWorldPosition(origin.x, origin.y, 0);
            return;
        }
        const ui = root.getComponent(UITransform);
        const o = bannerCenterOffset(important ? BATTLE_BANNER_LAYOUT.importantToast : BATTLE_BANNER_LAYOUT.toast, width, height, ui?.height ?? 0);
        root.setWorldPosition(origin.x + o.x, origin.y + o.y, 0);
    }

    /**
     * 重要提示的暗幕：整個畫面壓暗，但標題列、資源列、敵情等 HUD 保留區留空不壓暗（資料在 battle-overlay-priority.json）。
     * 不擋操作：沒有 BlockInputEvents、沒有點擊監聽，點擊直接穿透到戰場；隨本節點的 UIOpacity 一起淡入淡出。
     */
    private _showDim(): void {
        if (!this._dim || !this._dim.isValid) {
            const dim = new Node('ImportantDim');
            dim.layer = this.node.layer;
            dim.addComponent(UITransform);
            this._dimGfx = dim.addComponent(Graphics);
            dim.parent = this.node;
            this._dim = dim;
            this._dimDrawnKey = '';
        }
        const dim = this._dim;
        const { width, height, origin } = this._canvasMetrics();
        dim.active = true;
        dim.setSiblingIndex(0);
        dim.getComponent(UITransform)?.setContentSize(width, height);
        dim.setWorldPosition(origin.x, origin.y, 0);
        if (!this._dimGfx) return;
        const cfg = battleOverlayArbiter().config.importantDim;
        // 保留區與教學框避讓 HUD 同源：直接量實際 HUD 節點（BATTLE_HUD_REGIONS）的邊界，轉成畫布比例，
        // 直式／平板／橫式都跟著版面走；量不到任何 HUD 節點時才退回資料檔的橫式比例。
        let clear = this._measureHudRatios(width, height, origin);
        if (clear.length === 0) clear = cfg.clearReserved.map((name) => BATTLE_BANNER_LAYOUT.reserved[name]).filter((r) => !!r);
        const key = `${Math.round(width)}x${Math.round(height)}|${clear.map((r) => `${r.x.toFixed(3)},${r.y.toFixed(3)},${r.width.toFixed(3)},${r.height.toFixed(3)}`).join(';')}`;
        if (key === this._dimDrawnKey) return;
        this._dimDrawnKey = key;
        const g = this._dimGfx;
        g.clear();
        g.fillColor = new Color(0, 0, 0, cfg.alpha);
        for (const r of dimRectsExcluding(clear)) g.rect((r.x - 0.5) * width, (0.5 - r.y - r.height) * height, r.width * width, r.height * height);
        g.fill();
    }

    /** 量出畫面上目前可見的 HUD 區域，換成相對畫布的比例矩形（y 由上往下）。 */
    private _measureHudRatios(width: number, height: number, origin: Vec3): Array<{ x: number; y: number; width: number; height: number }> {
        let canvasNode: Node | null = this.node;
        while (canvasNode && !canvasNode.getComponent(Canvas)) canvasNode = canvasNode.parent;
        if (!canvasNode || width <= 0 || height <= 0) return [];
        const out: Array<{ x: number; y: number; width: number; height: number }> = [];
        const left = origin.x - width / 2;
        const top = origin.y + height / 2;
        const visit = (n: Node): void => {
            if (!n.activeInHierarchy || n === this.node || n === this._dim) return;
            const tf = n.getComponent(UITransform);
            // 透明容器不算 HUD 區域（子節點仍走訪）；避免暗幕避開整片棋盤留下亮框
            const isTransparentContainer = n.name === 'DeployRoot' || n.name === 'DeployPanelRoot';
            if (tf && BATTLE_HUD_REGIONS.has(n.name) && !isTransparentContainer) {
                const b = tf.getBoundingBoxToWorld();
                // 手機直式時 HUD 版面比畫布寬，量出的框會超出畫布：夾回 0～1 再用
                const x0 = Math.max(0, (b.x - left) / width), x1 = Math.min(1, (b.x + b.width - left) / width);
                const y0 = Math.max(0, (top - (b.y + b.height)) / height), y1 = Math.min(1, (top - b.y) / height);
                const r = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
                const full = r.width >= 0.98 && r.height >= 0.98;
                if (!full && r.width > 0 && r.height > 0) out.push(r);
            }
            for (const c of n.children) visit(c);
        };
        visit(canvasNode);
        return out;
    }

    private _hideDim(): void {
        if (this._dim && this._dim.isValid) this._dim.active = false;
    }
}
