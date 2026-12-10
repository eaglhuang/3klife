import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { ULTIMATE_POPUP_OPEN } from '../../core/systems/UltimateRingView';
import { ULTIMATE_REASON_FONT_DESIGN, ultimateSpShortfallPct } from '../core/UltimateUsage';
import { bindLongPressPreview } from '../core/LongPressPreview';
// @spec-source → 見 docs/cross-reference-index.md
/**
 * UltimateSelectPopup — 奧義選擇小窗（現行使用中）
 *
 * Template：dialog-select
 */
import { _decorator, Button, Color, isValid, Label, Layout, Node, Tween, tween, UIOpacity, UITransform, Vec3, ScrollView, Widget } from 'cc';
import { EVENT_NAMES } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { UIPreviewBuilder } from '../core/UIPreviewBuilder';
import { UITemplateResolver } from '../core/UITemplateResolver';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { SolidBackground } from './SolidBackground';
import { styleBattleDialogButton } from './BattleDialogStyle';
import { readablePanelScale, touchLocalSize } from '../core/BattleReadableScale';

/** 小窗卡片寬（設計 px）；標題、關閉鈕、取消鈕、技能列都由這個寬度往內推，不各自寫死 */
const POPUP_CARD_WIDTH = 320;
/** 卡片內側左右留白 */
const POPUP_PADDING = 16;
/** 窄螢幕字級下限：最小字 16 設計字 × 此比例 ≈ 實際 11px 以上 */
const POPUP_READABLE_TARGET = 0.7;
/** 精力不足的原因寫在列內顯示的秒數 */
const ROW_REASON_SHOW_SEC = 2.5;
/** 技能列、關閉鈕、取消鈕的設計尺寸（1920 時維持原值） */
const POPUP_ROW_BASE_HEIGHT = 48;
const POPUP_ROW_GAP = 8;
const POPUP_CLOSE_BASE = 36;
const POPUP_CANCEL_BASE_HEIGHT = 48;
const POPUP_HEADER_BASE_HEIGHT = 56;
const POPUP_FOOTER_BASE_HEIGHT = 72;
/** 本小窗的觸控實高下限（CSS px，PROG-2-11098） */
export const ULTIMATE_POPUP_TOUCH_MIN_PX = 48;

const { ccclass } = _decorator;

/** 玩家尚未指派奧義時，ActionCommandComposite 塞入的佔位技能 ID（非真技能，不可施放） */
export const UNASSIGNED_ULTIMATE_SKILL_ID = 'unassigned-ultimate';

/** 奧義技能項目 */
export interface UltimateSkillItem {
    /** 技能 ID（對應 skills.json） */
    skillId: string;
    /** 奧義 ID（查精力成本用） */
    ultimateId?: string;
    /** 顯示名稱 */
    label: string;
    /** SP 消耗（通常 = maxSp） */
    costSp: number;
    /** 本場已施放過（E-9 每場限 1 次）→ 選單灰化不可點（PROG-2-1512） */
    used?: boolean;
    /** 殼戰法（效果未實作）：灰態、標「效果待補」、不可點（PROG-2-10436） */
    pending?: boolean;
    /** 即時查主將精力：不夠發動時回目前百分比，可發動回 null（PROG-2-11191） */
    vitalityBlockedPct?: () => number | null;
}

@ccclass('UltimateSelectPopup')
export class UltimateSelectPopup extends UIPreviewBuilder {

    private get _specLoader() { return services().specLoader; }
    private readonly _resolver    = new UITemplateResolver();
    private _binder: UITemplateBinder | null = null;
    private _isBuilt   = false;
    /** 建置只跑一次；show() 與 onLoad 都可能觸發，共用同一個 Promise 避免重複建置 */
    private _buildPromise: Promise<void> | null = null;
    private _skillItems: UltimateSkillItem[] = [];
    private _rootNode: Node | null = null;
    private _dialogCard: Node | null = null;
    private _closeNode: Node | null = null;
    private _cancelNode: Node | null = null;
    /** 窄螢幕的可讀性放大倍數（1920 時為 1） */
    private _readableK = 1;
    /** 小窗卡片定位後的位置（滑入終點），連點時用來復位 */
    private _cardRestPos: Vec3 | null = null;
    private _scrollPanel: Node | null = null;
    private _scrollView: ScrollView | null = null;
    /** show() 在 build 完成前若被呼叫，暫存技能列表，onReady 後自動重播 */
    private _pendingSkills: UltimateSkillItem[] | null = null;
    /** 玩家主將目前 SP（與 show 同步）；SP 不足的列灰化、顯示還差多少，點了只給提示不施放 */
    private _sp: { current: number; max: number } | null = null;
    private _rowReasonRestore: (() => void) | null = null;
    private _pendingSp: { current: number; max: number } | null = null;

    // ── 生命週期 ─────────────────────────────────────────────

    async onLoad(): Promise<void> {
        this.node.active = false;
        await this._build();
    }

    private _build(): Promise<void> {
        this._buildPromise ??= this._doBuild();
        return this._buildPromise;
    }

    private async _doBuild(): Promise<void> {
        if (this._isBuilt) return;
        try {
            const [template, skin, i18n, tokens] = await Promise.all([
                this._specLoader.loadTemplate('dialog-select'),
                this._specLoader.loadSkin('dialog-select-default'),
                this._specLoader.loadI18n(services().i18n.currentLocale),
                // 色票要一起載入：少了它，標題的金色 token 解析不到會退成透明黑，深色底上看不見（PROG-2-9380）
                this._specLoader.loadDesignTokens(),
            ]);
            const layout = await this._resolver.resolve(template, {
                title: 'UI_ULTIMATE_TITLE',
                width:  POPUP_CARD_WIDTH,
                height: 280,
            });
            await this.buildScreen(layout, skin, i18n, tokens);
            this._isBuilt = true;
        } catch (e) {
            UCUFLogger.warn(LogCategory.UI, '[UltimateSelectPopup] Template 載入失敗，使用白模', e);
            this._isBuilt = true;
        }
    }

    protected onBuildComplete(rootNode: Node): void {
        this._rootNode = rootNode;
    }

    protected onReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._dialogCard = binder.getNode('DialogCard');
        this._scrollPanel = binder.getNode('ScrollPanel');
        this._scrollView = binder.getScrollView('scrollView') ?? binder.getScrollView('ScrollView');

        // 關閉按鈕（面板 header 的 × 或 footer cancel）
        binder.getButton('closeBtn')?.node.on(Button.EventType.CLICK, this.hide, this);

        const primaryBtn = binder.getButton('btnPrimary');
        const secondaryBtn = binder.getButton('btnSecondary') ?? primaryBtn;
        if (primaryBtn && primaryBtn !== secondaryBtn) {
            primaryBtn.node.active = false;
        }
        // 按鈕列範本固定帶第三顆按鈕，這個選單用不到；不關掉會露出未替換的「${labelCancel}」字樣
        const tertiaryBtn = binder.getButton('btnTertiary');
        if (tertiaryBtn) tertiaryBtn.node.active = false;
        if (secondaryBtn) {
            secondaryBtn.node.on(Button.EventType.CLICK, this.hide, this);
        }
        this._applyBattleStyle(binder, secondaryBtn?.node ?? null);

        // 背景遮罩點擊 → 關閉
        binder.getNode('OverlayMask')?.on(Node.EventType.TOUCH_END, this.hide, this);

        // 若 show() 在 build 完成前被呼叫，在此重播
        if (this._pendingSkills !== null) {
            const skills = this._pendingSkills;
            const sp = this._pendingSp ?? undefined;
            this._pendingSkills = null;
            this._pendingSp = null;
            this.show(skills, sp);
        }

        UCUFLogger.info(LogCategory.UI, '[UltimateSelectPopup] onReady — binder 就緒');
    }

    /**
     * 統一成戰場深金風（PROG-2-10290）。
     * 範本的標題列是橫向排版，窄卡片放不下「標題＋空白＋關閉鈕」，兩者會疊在一起；這裡改成貼錨點：
     * 標題貼左、關閉鈕貼右並垂直置中。按鈕換成戰場統一的深漆銅邊外觀，取消鈕不再是又大又白的字。
     */
    private _applyBattleStyle(binder: UITemplateBinder, cancelNode: Node | null): void {
        const titleNode = binder.getNode('headerTitle');
        const closeNode = binder.getNode('closeBtn');
        this._closeNode = closeNode ?? null;
        this._cancelNode = cancelNode;
        const header = titleNode?.parent ?? null;
        if (header && titleNode && closeNode) {
            const headerLayout = header.getComponent(Layout);
            if (headerLayout) headerLayout.enabled = false;
            const spacer = header.getChildByName('HeaderSpacer');
            if (spacer) spacer.active = false;
            this._anchor(closeNode, { right: 10 });
            this._anchor(titleNode, { left: POPUP_PADDING, right: 10 + 36 + 8 });
            const closeStyle = styleBattleDialogButton(closeNode, { variant: 'secondary', fontSize: 22, glyph: '✕' });
            const closeLabel = closeStyle?.getLabel();
            if (closeLabel) closeLabel.string = '✕';
        }
        if (cancelNode) {
            const cardWidth = this._dialogCard?.getComponent(UITransform)?.width ?? POPUP_CARD_WIDTH;
            cancelNode.getComponent(UITransform)?.setContentSize(cardWidth - POPUP_PADDING * 2, 48);
            styleBattleDialogButton(cancelNode, { variant: 'secondary', fontSize: 22, captionKey: 'UI_CANCEL' });
        }
    }

    /** 貼父節點邊緣；垂直置中，尺寸跟著父節點走（直式或不同寬度都不用改數字）。 */
    private _anchor(node: Node, edges: { left?: number; right?: number }): void {
        const widget = node.getComponent(Widget) ?? node.addComponent(Widget);
        widget.isAlignLeft = edges.left !== undefined;
        widget.isAlignRight = edges.right !== undefined;
        widget.isAlignVerticalCenter = true;
        if (edges.left !== undefined) widget.left = edges.left;
        if (edges.right !== undefined) widget.right = edges.right;
        widget.verticalCenter = 0;
        widget.updateAlignment();
    }

    // ── 公開 API ─────────────────────────────────────────────

    /**
     * 填入技能列表並顯示小窗。
     * @param skills 可選奧義列表（由 ActionCommandPanel 從 GeneralUnit.skillId 組裝）
     * @param sp 主將目前 SP 與上限；不傳則不做 SP 判定（沿用舊行為）
     *
     * Unity 對照：UltimateSkillSelectPopup.Show(SkillData[] skills)
     */
    show(skills: UltimateSkillItem[], sp?: { current: number; max: number }): void {
        // build 尚未完成 → 暫存，onReady 後自動重播（消除 addComponent 後立即呼叫的競態）。
        // 此時「不能」把節點設成顯示：範本載入要等好幾幀，若先顯示，玩家（與 QA 腳本）會先看到
        // 只有標題與關閉鈕、沒有技能列的空面板，第一次開奧義就像沒有技能（issue #2238）。
        // 面板留在隱藏狀態，等 onReady 重播 show() 時技能列已建好才淡入。
        if (!this._binder) {
            if (this._isBuilt) {
                // 範本載入失敗（_build 的 catch 路徑）：不會再有 onReady，別讓玩家點了毫無反應
                services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('battle.ultimate.load_failed') });
                return;
            }
            this._pendingSkills = skills;
            this._pendingSp = sp ?? null;
            void this._build();               // 節點若是停用狀態不會自動 onLoad，這裡明確觸發（共用同一個 Promise）
            return;
        }

        this._skillItems = skills;
        this._sp = sp ?? null;
        this._applyReadableScale();
        this._buildSkillButtons(skills);
        this._resizePopup(skills.length);

        this.node.active = true;
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        opacity.opacity = 0;
        // 由下向上滑入＋淡入（補充 v3 Zone 7，PROG-2-1895）；連點時先停掉上一段滑動並回到定位
        const { durationSec, slidePx } = ULTIMATE_POPUP_OPEN;
        const card = this._dialogCard;
        if (card) {
            Tween.stopAllByTarget(card);
            if (this._cardRestPos) card.setPosition(this._cardRestPos);
        }
        if (card) {
            // 卡片固定在畫面正中：不貼著奧義鈕，才不會蓋住右下角的結束回合、計謀、單挑（PROG-2-9328）
            const target = new Vec3(0, 0, 0);
            this._cardRestPos = target;
            card.setPosition(target.x, target.y - slidePx, target.z);
            tween(card).to(durationSec, { position: target }, { easing: 'quadOut' }).start();
        }
        tween(opacity).to(durationSec, { opacity: 255 }).start();
    }

    hide(): void {
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        tween(opacity)
            .to(0.10, { opacity: 0 })
            .call(() => { this.node.active = false; })
            .start();
    }

    // ── 內部實作 ─────────────────────────────────────────────

    private _setSeeThrough(on: boolean): void {
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        Tween.stopAllByTarget(opacity);
        opacity.opacity = on ? 0 : 255;
    }

    /**
     * 動態建立每個技能按鈕。
     * 因為 dialog-select 的 scroll-panel 是靜態結構，我們直接在 ScrollContent 節點下建立子按鈕。
     *
     * Unity 對照：Instantiate(skillItemPrefab, contentParent) per skill
     */
    private _buildSkillButtons(skills: UltimateSkillItem[]): void {
        const contentNode = this._scrollView?.content ?? this._binder?.getNode('Content');
        if (!contentNode) {
            UCUFLogger.warn(LogCategory.UI, '[UltimateSelectPopup] ScrollContent 節點未找到，技能按鈕無法建立');
            return;
        }

        // 清除舊按鈕（先還原正在顯示原因的列，避免計時器指向即將銷毀的節點）
        this._cancelRowReason();
        contentNode.removeAllChildren();
        this._ensureVerticalLayout(contentNode);

        // 列寬由卡片寬度往內推（扣左右留白與捲軸），不寫死
        const cardWidth = this._dialogCard?.getComponent(UITransform)?.width ?? POPUP_CARD_WIDTH;
        const rowWidth = Math.max(160, cardWidth - POPUP_PADDING * 2 - 8);
        const rowHeight = this._rowHeight();
        // 主將 SP 未滿：可發動條件是 SP 滿（與 GeneralUnit.canUseSkill 同一判定），不夠的列灰化、顯示還差多少
        const spShortPct = this._sp ? ultimateSpShortfallPct(this._sp.current, this._sp.max) : 0;
        skills.forEach((skill) => {
            const isUnassigned = skill.skillId === UNASSIGNED_ULTIMATE_SKILL_ID;
            // 精力不夠（戰場閘門會擋下）優先於 SP：蓄滿 SP 也放不出來，要先講這個（PROG-2-11191）
            const vitalityPct = skill.used || skill.pending || isUnassigned ? null : skill.vitalityBlockedPct?.() ?? null;
            const lacksVitality = vitalityPct !== null;
            const lacksSp = !lacksVitality && !skill.used && !skill.pending && !isUnassigned && spShortPct > 0;
            const lacksResource = lacksVitality || lacksSp;
            const costWidth = lacksResource ? 84 : 44;
            const nameWidth = Math.max(60, rowWidth - 32 - costWidth - 12 * 2 - 8 * 2);
            const rowNode = new Node(`SkillBtn_${skill.skillId}`);
            rowNode.layer = contentNode.layer;
            rowNode.parent = contentNode;

            const rowTransform = rowNode.addComponent(UITransform);
            rowTransform.setContentSize(rowWidth, rowHeight);

            const background = rowNode.addComponent(SolidBackground);
            const grayedOut = !!skill.used || !!skill.pending || lacksResource;
            background.color = grayedOut ? new Color(36, 28, 22, 120) : new Color(36, 28, 22, 235);

            const button = rowNode.addComponent(Button);
            button.target = rowNode;
            // SP 或精力不足的列保持可點，點了才給白話提示（不施放）；已用、殼戰法、未配置仍照舊鎖住
            button.interactable = !skill.used && !skill.pending && !isUnassigned;

            const rowLayout = rowNode.addComponent(Layout);
            rowLayout.type = Layout.Type.HORIZONTAL;
            rowLayout.spacingX = 8;
            rowLayout.paddingLeft = 12;
            rowLayout.paddingRight = 12;
            rowLayout.paddingTop = 8;
            rowLayout.paddingBottom = 8;
            rowLayout.resizeMode = Layout.ResizeMode.NONE;

            const iconNode = this._createSkillLabel(rowNode, `Icon_${skill.skillId}`, 32, this._iconForSkill(skill.skillId), 18, new Color(255, 214, 90, 255));
            iconNode.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.CENTER;

            const pendingName = skill.pending ? `${skill.label}（${services().i18n.t('ui.tally.card.pending_effect')}）` : skill.label;
            const nameNode = this._createSkillLabel(rowNode, `Name_${skill.skillId}`, nameWidth, skill.used ? services().i18n.t('battle.ultimate.used', skill.label) : pendingName, 18,
                grayedOut ? new Color(128, 118, 100, 255) : new Color(242, 230, 200, 255));
            nameNode.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.LEFT;

            const costText = lacksVitality ? services().i18n.t('ui.ultimate.vitality_short')
                : lacksSp ? services().i18n.t('ui.ultimate.need_sp_short', String(spShortPct)) : `${skill.costSp}`;
            const costNode = this._createSkillLabel(rowNode, `Cost_${skill.skillId}`, costWidth, costText, lacksResource ? 14 : 16, lacksResource ? new Color(214, 120, 100, 255) : new Color(246, 222, 154, 255));
            costNode.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.RIGHT;
            // 精力不足的原因獨立成行（隱藏時不佔版面），覆蓋整列寬，不擠在招式名欄（PROG-2-11191）
            const reasonNode = lacksVitality ? this._createReasonLabel(rowNode, `RowReason_${skill.skillId}`, rowWidth - rowLayout.paddingLeft - rowLayout.paddingRight, rowHeight - 8) : null;

            // 長按預覽傷害（PROG-2-11160）：小窗暫時透明讓棋盤看得到，放開恢復、不施放
            const previewHeld = isUnassigned || skill.used || skill.pending ? () => false : bindLongPressPreview(this, rowNode,
                () => {
                    this._setSeeThrough(true);
                    services().event.emit(EVENT_NAMES.SkillPreviewRequested, { sourceType: 'ultimate', skillId: skill.skillId, ultimateId: skill.ultimateId });
                },
                () => {
                    this._setSeeThrough(false);
                    services().event.emit(EVENT_NAMES.SkillPreviewEnded, {});
                });

            rowNode.on(Button.EventType.CLICK, () => {
                if (previewHeld() || skill.used || skill.pending) return;
                if (isUnassigned) {
                    services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('ui.ultimate.unassigned_toast') });
                    return;
                }
                if (lacksVitality && reasonNode) {
                    // 原因寫在該列本身：toast 會被奧義小窗蓋住（PROG-2-11191）
                    this._flashRowReason(reasonNode, [iconNode, nameNode, costNode], services().i18n.t('ui.ultimate.vitality_need', String(vitalityPct)));
                    return;
                }
                if (lacksSp) {
                    services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('ui.ultimate.need_sp', String(spShortPct)) });
                    return;
                }
                services().event.emit(EVENT_NAMES.UltimateSkillSelected, { skillId: skill.skillId, ultimateId: skill.ultimateId });
                this.hide();
            }, this);
        });

        const contentTransform = contentNode.getComponent(UITransform);
        if (contentTransform) {
            const pitch = rowHeight + POPUP_ROW_GAP;
            const totalHeight = Math.max(pitch, skills.length * pitch + 16);
            contentTransform.setContentSize(contentTransform.width, totalHeight);
        }

        UCUFLogger.info(LogCategory.UI, `[UltimateSelectPopup] 建立 ${skills.length} 個技能按鈕`);
    }

    /**
     * 窄螢幕時整張小窗等比放大，技能列與關閉、取消鈕加高到觸控下限；1920x1080 時倍數為 1，尺寸與原值相同。
     */
    private _applyReadableScale(): void {
        const k = readablePanelScale(POPUP_READABLE_TARGET);
        this._readableK = k;
        if (this._dialogCard) this._dialogCard.setScale(k, k, 1);
        const closeTf = this._closeNode?.getComponent(UITransform);
        if (closeTf) {
            const size = touchLocalSize(k, POPUP_CLOSE_BASE, ULTIMATE_POPUP_TOUCH_MIN_PX);
            closeTf.setContentSize(size, size);
            // 標題讓出放大後的關閉鈕寬度
            const titleWidget = this._binder?.getNode('headerTitle')?.getComponent(Widget);
            if (titleWidget) { titleWidget.right = 10 + size + 8; titleWidget.updateAlignment(); }
        }
        const cancelTf = this._cancelNode?.getComponent(UITransform);
        if (cancelTf) cancelTf.setContentSize(cancelTf.width, touchLocalSize(k, POPUP_CANCEL_BASE_HEIGHT, ULTIMATE_POPUP_TOUCH_MIN_PX));
    }

    /** 技能列高度（局部座標）；窄螢幕時加高到觸控下限 */
    private _rowHeight(): number {
        return touchLocalSize(this._readableK, POPUP_ROW_BASE_HEIGHT, ULTIMATE_POPUP_TOUCH_MIN_PX);
    }

    private _ensureVerticalLayout(contentNode: Node): void {
        const layout = contentNode.getComponent(Layout) ?? contentNode.addComponent(Layout);
        layout.type = Layout.Type.VERTICAL;
        layout.spacingY = 8;
        layout.paddingTop = 8;
        layout.paddingBottom = 8;
        layout.paddingLeft = 10;
        layout.paddingRight = 10;
        layout.resizeMode = Layout.ResizeMode.CONTAINER;
    }

    /** 精力不足的原因獨立成行：列內其他元素隱藏、原因行顯示，2.5 秒後還原；重按會重計時，同時只顯示一列 */
    private _flashRowReason(reasonNode: Node, hiddenWhileShown: Node[], reason: string): void {
        this._cancelRowReason();
        reasonNode.getComponent(Label)!.string = reason;
        hiddenWhileShown.forEach((node) => { node.active = false; });
        reasonNode.active = true;
        const restore = (): void => {
            this._rowReasonRestore = null;
            if (isValid(reasonNode)) reasonNode.active = false;
            hiddenWhileShown.forEach((node) => { if (isValid(node)) node.active = true; });
        };
        this._rowReasonRestore = restore;
        this.scheduleOnce(restore, ROW_REASON_SHOW_SEC);
    }

    /** 立即還原正在顯示原因的列並取消計時 */
    private _cancelRowReason(): void {
        const restore = this._rowReasonRestore;
        if (!restore) return;
        this.unschedule(restore);
        restore();
    }

    /** 原因行：預設隱藏，寬高由列推算；換行、縮字讓長字串（ja／en）不溢出 */
    private _createReasonLabel(parent: Node, name: string, width: number, height: number): Node {
        const node = this._createSkillLabel(parent, name, width, '', ULTIMATE_REASON_FONT_DESIGN, new Color(214, 120, 100, 255));
        node.getComponent(UITransform)!.setContentSize(width, height);
        const label = node.getComponent(Label)!;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.enableWrapText = true;
        node.active = false;
        return node;
    }

    private _resizePopup(skillCount: number): void {
        const pitch = this._rowHeight() + POPUP_ROW_GAP;
        const listHeight = Math.min(280, Math.max(pitch, skillCount * pitch + 16));
        // 標題列與按鈕列跟著放大後的鈕長高；1920 時鈕未放大，維持 56／72
        const closeH = this._closeNode?.getComponent(UITransform)?.height ?? 0;
        const cancelH = this._cancelNode?.getComponent(UITransform)?.height ?? 0;
        const headerHeight = Math.max(POPUP_HEADER_BASE_HEIGHT, closeH + 8);
        const footerHeight = Math.max(POPUP_FOOTER_BASE_HEIGHT, cancelH + 8);
        if (headerHeight > POPUP_HEADER_BASE_HEIGHT) {
            const header = this._closeNode?.parent?.getComponent(UITransform);
            header?.setContentSize(header.width, headerHeight);
        }
        if (footerHeight > POPUP_FOOTER_BASE_HEIGHT) {
            const footer = this._cancelNode?.parent?.getComponent(UITransform);
            footer?.setContentSize(footer.width, footerHeight);
        }
        const cardHeight = headerHeight + listHeight + footerHeight;

        const scrollTransform = this._scrollPanel?.getComponent(UITransform);
        if (scrollTransform) {
            scrollTransform.setContentSize(scrollTransform.width, listHeight);
        }

        // 捲動區與可視框也要跟著縮：只縮外框時，裡面仍是 280 高，技能列會被推到標題上方（PROG-2-9380）
        const scrollNode = this._scrollView?.node ?? null;
        const scrollViewTransform = scrollNode?.getComponent(UITransform);
        if (scrollNode && scrollViewTransform) {
            scrollViewTransform.setContentSize(scrollViewTransform.width, listHeight);
            scrollNode.setPosition(scrollNode.position.x, 0, scrollNode.position.z);
            const viewNode = scrollNode.getChildByName('view');
            const viewTransform = viewNode?.getComponent(UITransform);
            if (viewNode && viewTransform) {
                viewTransform.setContentSize(viewTransform.width, listHeight);
                viewNode.setPosition(viewNode.position.x, listHeight * (viewTransform.anchorY - 0.5), viewNode.position.z);
            }
        }

        const dialogTransform = this._dialogCard?.getComponent(UITransform);
        if (dialogTransform) {
            dialogTransform.setContentSize(dialogTransform.width, cardHeight);
        }

        this._dialogCard?.getComponent(Layout)?.updateLayout();
    }

    private _createSkillLabel(
        parent: Node,
        name: string,
        width: number,
        text: string,
        fontSize: number,
        color: Color,
    ): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, 32);

        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = Math.max(fontSize + 4, 20);
        label.color = color;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        return node;
    }

    private _iconForSkill(skillId: string): string {
        if (skillId.includes('roar')) return '⚡';
        if (skillId.includes('slash')) return '🗡';
        if (skillId.includes('tactics')) return '📜';
        if (skillId.includes('rampage')) return '🔥';
        return '奧';
    }
}
