// @spec-source → 戰場底排／兵種卡提示（PROG-2-10812，我方全滅的規劃階段常駐提示）
/**
 * NeedDeployHintComposite — 「尚未部署部隊，請先部署再結束回合」常駐提示
 *
 * 以 `need-deploy-hint-screen` 三層 spec 建構；setVisible(true) 顯示、setVisible(false) 收起。
 * 版面為錨點＋設計像素（靠近兵種卡列右側，不蓋頂列與軍勢列）；文字走 i18n，由程式在掛載後填入。
 * 不擋點擊，只提示；部署一隊後由 TurnFlowManager 收起。
 */
import { _decorator, Label, UITransform } from 'cc';
import { activeBattlePhoneFrame, canvasNodeOf, currentBattleHint, moveToPhoneRect, setBattleInfoWindowOpen, watchBattleHintTurn, watchBattlePhoneFrame } from '../core/BattlePhoneFrame';
import { needDeployHintTop, PHONE_NOTICE_FONT, PHONE_NOTICE_LINE } from '../../core/systems/BattlePhoneLayout';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { services } from '../../core/managers/ServiceLoader';

const { ccclass } = _decorator;

/** 提示文字的 i18n 鍵（新鍵，四語申請見 i18n-requests/deploy-drag-green-hint-1226.json）；未譯到時用中文後備字 */
export const NEED_DEPLOY_HINT_KEY = 'battle.deploy.hint.drag_to_green';
const NEED_DEPLOY_HINT_ZH_FALLBACK = '把兵卡拖到綠色格子';

/** 掛著的提示實例（供戰場快覽暫時收起，不靠節點名稱或父子關係找） */
const liveHints = new Set<NeedDeployHintComposite>();

watchBattleHintTurn(() => { for (const hint of Array.from(liveHints)) hint.applyActive(); });

/** 虎符快覽顯示時暫時收起所有常駐提示（快覽放開後由 setNeedDeployHintPeekSuppressed(false) 恢復） */
export function setNeedDeployHintPeekSuppressed(suppressed: boolean): void {
    for (const hint of Array.from(liveHints)) hint.setPeekSuppressed(suppressed);
}

/** 兵種資訊窗開著時為 true：提示會蓋住資訊窗標題，所以暫時收起（關窗後恢復） */
let infoWindowCovers = false;

/** 兵種資訊窗開關時呼叫；與快覽收起各自獨立，互不覆寫 */
export function setNeedDeployHintInfoCovered(covered: boolean): void {
    infoWindowCovers = covered;
    setBattleInfoWindowOpen(covered);
    for (const hint of Array.from(liveHints)) hint.applyActive();
}

/** 手機教學卡下緣（版面 px）；null＝教學卡沒開。提示要排在卡片下面，不能疊在教學字上 */
let guideCardBottom: number | null = null;
let guideBottom: number | null = null;
let timeLimitBottom: number | null = null;

export function setNeedDeployHintGuideBottom(bottom: number | null): void {
    guideBottom = bottom;
    applyCardBottom();
}

/** 時限展開框下緣；null＝沒展開。提示條同樣讓到它下面 */
export function setNeedDeployHintTimeLimitBottom(bottom: number | null): void {
    timeLimitBottom = bottom;
    applyCardBottom();
}

/** 教學卡是不是開著（時限展開框要等它收起） */
export function isGuideCardOpen(): boolean { return guideBottom !== null; }

function applyCardBottom(): void {
    const bottom = guideBottom === null ? timeLimitBottom : timeLimitBottom === null ? guideBottom : Math.max(guideBottom, timeLimitBottom);
    if (guideCardBottom === bottom) return;
    guideCardBottom = bottom;
    for (const hint of Array.from(liveHints)) hint.replaceOnPhone();
    for (const watcher of Array.from(cardWatchers)) watcher();
}

const cardWatchers = new Set<() => void>();
export function guideCardBottomPx(): number | null { return guideCardBottom; }
/** 教學卡下緣變動時通知（提示條跟著讓位）；回傳取消訂閱 */
export function watchGuideCardBottom(watcher: () => void): () => void {
    cardWatchers.add(watcher);
    return () => { cardWatchers.delete(watcher); };
}

@ccclass('NeedDeployHintComposite')
export class NeedDeployHintComposite extends CompositePanel {
    private _isMounted = false;
    private _mounting: Promise<void> | null = null;
    private _visible = false;
    private _peekSuppressed = false;

    protected onDestroy(): void {
        liveHints.delete(this);
        this._unwatchPhone?.();
        this._unwatchPhone = null;
        this.unmount();
        this._isMounted = false;
    }

    /** 快覽顯示中收起提示；狀態仍記在 _visible，放開快覽後依原本的可見需求恢復 */
    public setPeekSuppressed(suppressed: boolean): void {
        this._peekSuppressed = suppressed;
        this.applyActive();
    }

    /** 依「需要顯示」「快覽收起」「資訊窗遮住」「手機上輪到它」決定節點是否顯示 */
    public applyActive(): void {
        if (this.node.isValid) this.node.active = this._visible && this._mayShow();
    }

    private _mayShow(): boolean {
        if (this._peekSuppressed || infoWindowCovers) return false;
        return !activeBattlePhoneFrame() || currentBattleHint() === 'deploy';
    }

    public async setVisible(visible: boolean): Promise<void> {
        this._visible = visible;
        if (!visible) {
            if (this.node.isValid) this.node.active = false;
            return;
        }
        if (!this._isMounted) {
            this._mounting ??= this.mount('need-deploy-hint-screen').then(() => { this._isMounted = true; });
            await this._mounting;
            // 掛載等待期間可能已收到隱藏要求
            if (!this._visible) {
                this.node.active = false;
                return;
            }
            liveHints.add(this);
        }
        if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);
        this.node.active = this._mayShow();
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        const label = binder.getLabel('NeedDeployText');
        if (!label) return;
        label.string = services().i18n.tr(NEED_DEPLOY_HINT_KEY, NEED_DEPLOY_HINT_ZH_FALLBACK);
        this._label = label;
        this._unwatchPhone?.();
        this._unwatchPhone = watchBattlePhoneFrame(() => { this._applyPhone(label); this.applyActive(); });
        this._applyPhone(label);
    }

    private _unwatchPhone: (() => void) | null = null;
    private _label: Label | null = null;

    public replaceOnPhone(): void {
        if (this._label?.isValid) this._applyPhone(this._label);
    }

    /** 手機：字 14px、擺在戰場提示格的下一行（設計稿 18 級在手機上只剩 6px） */
    private _applyPhone(label: Label): void {
        const phone = activeBattlePhoneFrame();
        const root = label.node.parent;
        const canvas = canvasNodeOf(this.node);
        const textTf = label.node.getComponent(UITransform);
        const rootTf = root?.getComponent(UITransform);
        if (!phone || !root || !canvas || !textTf || !rootTf) return;
        const u = phone.unitsPerPx;
        const t = phone.layout.toast;
        const slot = { x: t.x, y: needDeployHintTop(t, guideCardBottom), w: t.w, h: PHONE_NOTICE_LINE + 8 };
        label.fontSize = Math.round(PHONE_NOTICE_FONT * u);
        label.lineHeight = Math.round(PHONE_NOTICE_LINE * u);
        textTf.setContentSize(slot.w * u, slot.h * u);
        rootTf.setContentSize(slot.w * u, slot.h * u);
        moveToPhoneRect(root, phone, slot, canvas);
    }
}
