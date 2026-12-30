import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2)
/**
 * UnitInfoComposite — 從左側滑入的兵種詳細資訊面板（CompositePanel 版）
 *
 * UCUF Wave 2 — 將 UnitInfoPanel（UIPreviewBuilder）遷移至 CompositePanel 架構。
 *
 * 職責：
 *   1. 點擊虎符卡片後顯示（fadeIn/fadeOut 進場退場）
 *   2. 填入兵種數值、特性標籤、特殊能力、兵種描述
 *   3. BtnClose 或外部呼叫 hide() 關閉面板
 *
 * 遷移重點：
 *   - buildScreen() → mount('unit-info-panel-screen')
 *   - onReady(binder) → _onAfterBuildReady(binder)
 *   - 保留 show(data) / hide() / isVisible 公開 API 相同
 *   - 數值、特性、能力、說明合成一段會換行的內文（PROG-2-9390）
 *
 * Unity 對照：CharacterInfoPanel，帶 SlideIn 動畫的 UGUI Panel
 */
import { _decorator, Button, Color, Label, Layout, Node, Sprite, SpriteFrame, ScrollView, UITransform, Widget, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { localizeTallyCard } from '../../battle/shared/TallyCardLabel';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { TallyCardData } from './TigerTallyComposite';
import { styleBattleDialogButton } from './BattleDialogStyle';
import { readablePanelScale, touchLocalSize } from '../core/BattleReadableScale';
import { setNeedDeployHintInfoCovered } from './NeedDeployHintComposite';

const { ccclass } = _decorator;

/** 窄螢幕字級下限：內文 20 設計字 × 此比例 ≈ 實際 11px 以上 */
const UNITINFO_READABLE_TARGET = 0.6;
/** 關閉鈕設計尺寸（1920 時維持原值） */
const UNITINFO_CLOSE_BASE = 44;
/** 放大時面板頂端的設計座標下限：約在頂部資訊列（兵力／糧草）下緣之下 */
const UNITINFO_READABLE_TOP = 190;
const WHITE = new Color(255, 255, 255, 255);
/** 兵種單字的顏色：與面板標題同一系的淡金色 */

/** 面板內文四周留白（與版面檔一致） */
const UNITINFO_BODY_PADDING = 12;
/** 標題列高度（與版面檔一致）與標題列下方的間隙 */
const UNITINFO_HEADER_HEIGHT = 76;
const UNITINFO_HEADER_GAP = 4;
/** 面板最高佔設計高度的比例：內文再長也不蓋到棋盤下半的可出陣格，超過改捲動 */
const UNITINFO_MAX_HEIGHT_RATIO = 0.36;
const UNITINFO_MIN_BODY_HEIGHT = 80;
/** 讓路給部署剋制提示時，捲動區可縮到的最小高度（約兩行字） */
const UNITINFO_LIMITED_BODY_HEIGHT = 56;

/** 同一張卡的判斷鍵：再按同一張卡要關面板 */
function unitInfoKey(data: TallyCardData): string {
    return `${data.unitType}|${data.unitName}`;
}

/**
 * 兵種資訊面板的內文：數值兩行、特性、特殊能力、說明，全部放在同一段會自動換行的文字裡。
 * 以前每個數值各佔一列小字，面板要很高才放得下，會蓋到棋盤（PROG-2-9390）。
 */
export function buildUnitInfoBody(data: TallyCardData, t?: (key: string, ...args: unknown[]) => string): string {
    // 沒給翻譯函式（單元測試）時用繁中預設字；實際面板一律走 i18n 四語系
    const tr = (key: string, fallback: string, ...args: unknown[]): string => (t ? t(key, ...args) : fallback);
    const lines: string[] = [
        tr('battle.unitinfo.stats1', `攻擊 ${data.atk}　防禦 ${data.def}　生命 ${data.hp}`, data.atk, data.def, data.hp),
        tr('battle.unitinfo.stats2', `速度 ${data.spd}　糧草 ${data.cost}`, data.spd, data.cost),
    ];
    const sep = tr('battle.log.list_sep', '、');
    const traits = data.traitDetails?.map(detail => detail.label) ?? data.traits ?? [];
    if (traits.length > 0) lines.push(tr('battle.unitinfo.traits', `特性：${traits.join(sep)}`, traits.join(sep)));
    const abilities = data.abilityDetails?.map(detail => detail.detail ? tr('battle.unitinfo.ability_line', `${detail.name}：${detail.detail}`, detail.name, detail.detail) : detail.name)
        ?? data.abilities ?? [];
    for (const ability of abilities) lines.push(`・${ability}`);
    if (data.desc) lines.push(data.desc);
    const sourceLine = [data.source?.origin, data.source?.sourceType].filter(Boolean).join(' / ');
    if (sourceLine) lines.push(tr('battle.unitinfo.source', `出處：${sourceLine}`, sourceLine));
    if (data.source?.obtainHint) lines.push(tr('battle.unitinfo.obtain', `取得：${data.source.obtainHint}`, data.source.obtainHint));
    const loreParts = [data.lore?.title, data.lore?.summary].filter(Boolean);
    if (loreParts.length > 0) {
        const loreJoin = tr('battle.unitinfo.lore_join', '｜');
        lines.push(tr('battle.unitinfo.lore', `典故：${loreParts.join(loreJoin)}`, loreParts.join(loreJoin)));
    }
    return lines.join('\n');
}

@ccclass('UnitInfoComposite')
export class UnitInfoComposite extends CompositePanel {

    // ── 內容節點引用（由 _onAfterBuildReady 填入） ────────────────
    private _unitName:  Label | null = null;
    private _unitSub:   Label | null = null;
    private _typeIcon:  Sprite | null = null;
    private _bodyText:  Label | null = null;
    private _scrollView: ScrollView | null = null;
    private _contentNode: Node | null = null;
    private _rootNode: Node | null = null;
    private _closeNode: Node | null = null;
    private _lastData: TallyCardData | null = null;
    private _unsubLocale: (() => void) | null = null;
    private _shownKey: string | null = null;
    /** 目前面板的可讀性放大倍數（1920 時為 1） */
    private _readableK = 1;
    /** 版面檔原本的頂端偏移（第一次套用前記下，1920 時還原用） */
    private _baseTopOffset: number | null = null;
    /** 底緣下限（世界座標 y）；null＝只受高度比例限制 */
    private _bottomLimit: number | null = null;

    private _isMounted = false;
    private _visible = false;

    // ── 生命週期 ─────────────────────────────────────────────

    protected onDestroy(): void {
        if (this._visible) setNeedDeployHintInfoCovered(false);
        this._unsubLocale?.();
        this._unsubLocale = null;
        this.unmount();
        this._isMounted = false;
    }

    // ── 公開 API ──────────────────────────────────────────────

    /**
     * 掛載並顯示面板。
     * 初次呼叫時掛載 screen；後續呼叫僅更新資料。
     */
    public async show(data: TallyCardData): Promise<void> {
        if (!this._isMounted) {
            await this.mount('unit-info-panel-screen');
            this._isMounted = true;
        }

        this.node.active = true;
        this._applyReadableScale();
        this._populate(data);
        this._shownKey = unitInfoKey(data);
        this._visible = true;
        setNeedDeployHintInfoCovered(true);
        this.playEnterTransition(this.node, { enter: 'fadeIn', duration: 0.2 });
    }

    /**
     * 關閉面板（退場動畫後 active = false）。
     */
    public hide(): void {
        if (!this._visible) return;
        this._visible = false;
        this._shownKey = null;
        setNeedDeployHintInfoCovered(false);
        this.playExitTransition(this.node, { exit: 'fadeOut', duration: 0.18 }, () => {
            this.node.active = false;
        });
    }

    /** 面板是否目前可見 */
    public get isVisible(): boolean { return this._visible; }

    /** 面板目前是否正在顯示這張卡 */
    public isShowing(data: TallyCardData): boolean {
        return this._visible && this._shownKey === unitInfoKey(data);
    }

    /** 面板目前的左右緣與頂緣（世界座標）；沒開時回 null */
    public getWorldSpan(): { left: number; right: number; top: number } | null {
        const root = this._rootNode;
        const tf = root?.getComponent(UITransform);
        if (!this._visible || !root || !tf) return null;
        // 根節點錨點在左上角
        const left = root.worldPosition.x;
        return { left, right: left + tf.width * root.worldScale.x, top: root.worldPosition.y };
    }

    /** 限制面板底緣（PROG-2-11190）：內文放不下就改捲動；null＝還原。值沒變不重排 */
    public setBottomLimit(worldY: number | null): void {
        const same = worldY === null || this._bottomLimit === null
            ? worldY === this._bottomLimit
            : Math.abs(worldY - this._bottomLimit) < 1;
        if (same) return;
        this._bottomLimit = worldY;
        if (this._visible && this._lastData) this._populate(this._lastData);
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._unitName    = binder.getLabel('UnitName');
        this._unitSub     = binder.getLabel('UnitSub');
        this._typeIcon    = binder.getSprite('TypeIcon');
        this._bodyText    = binder.getLabel('BodyText');
        this._scrollView  = binder.getScrollView('ScrollView');
        this._contentNode = binder.getNode('ContentNode');
        // 內文從頂端往下排、寬度固定、高度跟著字數長：換行不會溢出面板，太長就捲動
        const contentTf = this._contentNode?.getComponent(UITransform);
        const bodyTf = this._bodyText?.node.getComponent(UITransform);
        if (this._bodyText && contentTf && bodyTf) {
            bodyTf.setAnchorPoint(0.5, 1);
            bodyTf.setContentSize(Math.max(1, contentTf.width - UNITINFO_BODY_PADDING * 2), bodyTf.height);
            this._bodyText.node.setPosition(0, -UNITINFO_BODY_PADDING, 0);
            this._bodyText.overflow = Label.Overflow.RESIZE_HEIGHT;
            this._bodyText.enableWrapText = true;
        }

        this._rootNode = binder.getNode('unitInfoPanelRoot') ?? binder.getNode('UnitInfoPanelRoot');
        // 面板以左上角為錨點放大：貼著 widget 的左上位置，放大後不會往左右外擴蓋到別的區域
        this._rootNode?.getComponent(UITransform)?.setAnchorPoint(0, 1);
        this._rootNode?.getComponent(Widget)?.updateAlignment();
        // 關閉鈕換成戰場統一的深漆銅邊按鈕（原本是整顆紅底的圓叉，和其他戰場按鈕不搭）
        const closeNode = binder.getNode('BtnClose');
        this._closeNode = closeNode ?? null;
        const closeStyle = styleBattleDialogButton(closeNode, { variant: 'secondary', fontSize: 24, glyph: '✕' });
        const closeLabel = closeStyle?.getLabel();
        if (closeLabel) closeLabel.string = '✕';
        closeNode?.on(Button.EventType.CLICK, this.hide, this);
        // 內文含數值標籤，切語系要跟著重寫
        this._unsubLocale?.();
        this._unsubLocale = services().i18n.onLocaleChanged(() => { if (this._visible && this._lastData) this._populate(this._lastData); });

        UCUFLogger.info(LogCategory.UI, `[UnitInfoComposite] 綁定完成 — name:${!!this._unitName} body:${!!this._bodyText}`);
    }

    // ── 私有：資料填充 ────────────────────────────────────────

    private _populate(raw: TallyCardData): void {
        const data = localizeTallyCard(raw, battleTr);
        if (this._unitName)  this._unitName.string  = data.unitName;
        if (this._unitSub)   this._unitSub.string   = data.unitSub;
        this._applyTypeIcon(data);
        if (!this._bodyText) return;
        this._lastData = raw;
        this._bodyText.string = buildUnitInfoBody(data, (key, ...args) => services().i18n.t(key, ...args));
        this._bodyText.updateRenderData(true);
        const contentTf = this._contentNode?.getComponent(UITransform);
        if (contentTf) {
            const bodyHeight = this._bodyText.node.getComponent(UITransform)?.height ?? 0;
            const wanted = bodyHeight + UNITINFO_BODY_PADDING * 2;
            // 面板高度跟著內文長：放得下就整段露出（不再被固定高度裁掉最後一行），太長才捲動
            const viewportHeight = this._fitPanelHeight(wanted);
            contentTf.setContentSize(contentTf.width, Math.max(viewportHeight, wanted));
        }
        // 換卡後回到內文開頭。直接把內文頂端對回可視區頂端，不靠捲動元件算（它在同一格改完高度後會算錯）
        this._scrollView?.stopAutoScroll();
        const viewTf = this._scrollView?.node.getComponent(UITransform);
        if (viewTf && this._contentNode) {
            const pos = this._contentNode.position;
            this._contentNode.setPosition(pos.x, viewTf.height * (1 - viewTf.anchorY), pos.z);
        }
    }

    /**
     * 依內文高度調整面板與捲動區高度，回傳捲動可視區高度。
     * 上限走設計高度的比例（不寫死像素，日後改直式或手機橫式仍可用）。
     */
    private _fitPanelHeight(wantedBodyHeight: number): number {
        // 高度上限換算成局部座標：實際高度 = 局部高度 × 放大倍數，仍不超過設計高度的比例
        const designHeight = view.getDesignResolutionSize().height || 1080;
        const maxLocal = (designHeight * UNITINFO_MAX_HEIGHT_RATIO) / this._readableK;
        let maxBody = Math.max(UNITINFO_MIN_BODY_HEIGHT, maxLocal - UNITINFO_HEADER_HEIGHT - UNITINFO_HEADER_GAP);
        let minBody = UNITINFO_MIN_BODY_HEIGHT;
        const root = this._rootNode;
        if (root && this._bottomLimit !== null) {
            const room = (root.worldPosition.y - this._bottomLimit) / (root.worldScale.y || 1);
            const limited = Math.max(UNITINFO_LIMITED_BODY_HEIGHT, room - UNITINFO_HEADER_HEIGHT - UNITINFO_HEADER_GAP);
            maxBody = Math.min(maxBody, limited);
            minBody = Math.min(minBody, maxBody);
        }
        const viewport = Math.round(Math.max(minBody, Math.min(maxBody, wantedBodyHeight)));
        const scrollNode = this._scrollView?.node;
        const scrollTf = scrollNode?.getComponent(UITransform);
        if (scrollNode && scrollTf) {
            scrollTf.setContentSize(scrollTf.width, viewport);
            scrollNode.getComponent(Widget)?.updateAlignment();
            const viewNode = scrollNode.getChildByName('view');
            const viewTf = viewNode?.getComponent(UITransform);
            if (viewNode && viewTf) {
                viewTf.setContentSize(viewTf.width, viewport);
                viewNode.getComponent(Widget)?.updateAlignment();
            }
        }
        const rootTf = this._rootNode?.getComponent(UITransform);
        if (this._rootNode && rootTf) {
            rootTf.setContentSize(rootTf.width, UNITINFO_HEADER_HEIGHT + UNITINFO_HEADER_GAP + viewport);
            this._rootNode.getComponent(Widget)?.updateAlignment();
        }
        return viewport;
    }

    /**
     * 窄螢幕（812x375）時整個面板等比放大，字與關閉鈕才夠大；1920x1080 時倍數為 1，外觀不變。
     * 關閉鈕同步加大到觸控下限（實際 40px）。
     */
    private _applyReadableScale(): void {
        const k = readablePanelScale(UNITINFO_READABLE_TARGET);
        this._readableK = k;
        const rootWidget = this._rootNode?.getComponent(Widget) ?? null;
        if (rootWidget) {
            // 放大後往下挪到頂部資訊列之下，不蓋住兵力／糧草列（1920 時維持原位）
            this._baseTopOffset ??= rootWidget.top;
            rootWidget.top = k > 1 ? Math.max(this._baseTopOffset, UNITINFO_READABLE_TOP) : this._baseTopOffset;
        }
        if (this._rootNode) {
            this._rootNode.setScale(k, k, 1);
            rootWidget?.updateAlignment();
        }
        const closeTf = this._closeNode?.getComponent(UITransform);
        if (closeTf) {
            const size = touchLocalSize(k, UNITINFO_CLOSE_BASE);
            closeTf.setContentSize(size, size);
            // 關閉鈕尺寸改了，標題列要重排，否則鈕會留在舊位置被推到畫面外
            this._closeNode?.parent?.getComponent(Layout)?.updateLayout();
        }
    }

    private _applyTypeIcon(data: TallyCardData): void {
        if (!this._typeIcon) return;
        TroopTypeBadge.mount(this._typeIcon.node).setType(data.unitType);
    }

    /** 圓底上的兵種單字；空字串就藏起來 */
    private _uniquePaths(paths: Array<string | null | undefined>): string[] {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const path of paths) {
            const normalized = path?.trim();
            if (!normalized || seen.has(normalized)) continue;
            seen.add(normalized);
            result.push(normalized);
        }
        return result;
    }

    private _normalizeKey(value: string): string {
        return value
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
    }
}
