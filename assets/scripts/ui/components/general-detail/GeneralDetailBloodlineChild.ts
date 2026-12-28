// @spec-source → 武將人物介面規格書.md (doc_ui_0012)、血統理論系統.md (doc_spec_0011)；PROG-2-1429 依建檔紀錄補標出處
/**
 * GeneralDetailBloodlineChild
 *
 * UCUF M4 ChildPanel — 血脈 Tab（Bloodline）。
 * 對應 fragment: gd-tab-bloodline.json
 * dataSource: 'config'
 *
 * 左區是傳承／道場兩分頁（LineagePagesView），此 ChildPanel 只負責備資料與右欄文字。
 */
import { Button, Label, UITransform } from 'cc';
import type { Node } from 'cc';
import { ChildPanelBase } from '../../core/ChildPanelBase';
import type { UISkinResolver } from '../../core/UISkinResolver';
import type { UITemplateBinder } from '../../core/UITemplateBinder';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { fmtTr, mask, formatGene } from './GeneralDetailFormatters';
import { hiddenFactorLine } from '../../core/HiddenFactorText';
import { FactorMaskPresenter } from '../../../core/systems/FactorMaskState';
import { openLineageCardGacha } from '../lineage/LineageCardDrawOpener';
import { dojoVisitStoreFromSession, lineageHouseViewModelFor, lineageTreeViewModelFor, paintLineagePages } from '../lineage/LineagePagesView';
import { LOCAL_FAKE_DOJO_IDS, localFakeDojoPort } from '../../../core/api/dojo/LocalFakeDojoTable';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
import { services } from '../../../core/managers/ServiceLoader';
import { factorDetailVisible } from '../../../core/systems/FamilyMilestone';
import { spiritSlotActions, type SpiritSlotAction } from '../../../core/systems/BloodlineRightPanelLayout';
import { bloodlineDisplayName } from '../../../core/utils/PlayerFacingText';
import { spiritSlotViewOf } from '../../../core/systems/SpiritSlotState';
import { spiritPickerPage, spiritPickerRows, SPIRIT_PICKER_PAGE_SIZE, type SpiritPickerRow } from '../../../core/systems/SpiritSlotFlow';
import {
    STORY_DOCK_VISIBLE_CELLS,
    nextStoryDockState,
    storyDockLayout,
    type StoryDockGesture,
    type StoryDockStateName,
} from '../../../core/systems/BloodlineStoryDockLayout';

/** 選卡面板最多顯示的候選卡列數（對應 gd-tab-bloodline.json 的 SpiritPickRow1..6） */
const SPIRIT_PICK_ROW_COUNT = SPIRIT_PICKER_PAGE_SIZE;

/** 玩家發現等級；服務尚未初始化時退回 1（只顯示藍粉因子） */
function currentDiscoveryLevel(): number {
    try {
        return services().session.discoveryLevel;
    } catch {
        return 1;
    }
}

export class GeneralDetailBloodlineChild extends ChildPanelBase {
    override dataSource = 'config';
    private static readonly ROOT_PATH = 'TabBloodlineContent';

    private _lEpRating!:  Label;
    private _lBloodline!: Label;
    private _lParents!:   Label;
    private _lGenes:      Label[] = [];
    /** 因子遮罩的上一次狀態（PROG-2-0513）；justRevealed 交給 View 播亮起動畫 */
    private _maskPresenter = new FactorMaskPresenter();
    private _justRevealed: number[] = [];
    /** 本次資料更新剛解鎖的因子槽位（0-based）；動畫由 View 讀取 */
    get justRevealedSlots(): readonly number[] { return this._justRevealed; }
    private _lAwakening!: Label;
    private _lHiddenFactor!: Label;
    private _lSpiritSlotValue!: Label;
    /** 傳承／道場兩分頁的宿主節點 */
    private _pagesHost: Node | null = null;
    /** 故事抽屜目前三態（GDUI-06）；預設收合 */
    private _storyDockState: StoryDockStateName = 'COLLAPSED';
    private _stageNode: Node | null = null;
    private _storyDockNode: Node | null = null;
    private _storyCells: Node[] = [];
    _lastData: GeneralConfig | null = null;

    constructor(hostNode: Node, skinResolver: UISkinResolver, binder: UITemplateBinder) {
        super(hostNode, skinResolver, binder);
    }

    async onMount(_spec: Record<string, unknown>): Promise<void> {
        const h = this.hostNode;

        this._lEpRating  = this._label(h, 'BloodlineStage/BloodlineRightPanel/BloodlineSummaryCard/EpRatingValue');
        this._lBloodline = this._label(h, 'BloodlineStage/BloodlineRightPanel/BloodlineSummaryCard/BloodlineValue');
        this._lParents   = this._label(h, 'BloodlineStage/BloodlineRightPanel/BloodlineSummaryCard/ParentsValue');
        this._lAwakening = this._label(h, 'BloodlineStage/BloodlineRightPanel/AwakeningCard/AwakeningValue');
        this._lHiddenFactor = this._label(h, 'BloodlineStage/BloodlineRightPanel/HiddenFactorCard/HiddenFactorValue');
        this._lSpiritSlotValue = this._label(h, 'BloodlineStage/BloodlineRightPanel/SpiritSlotCard/SpiritSlotCardValue');
        this._bindSpiritPicker();

        for (let i = 1; i <= 5; i++) {
            this._lGenes.push(this._label(h, `BloodlineStage/BloodlineRightPanel/GeneListCard/Gene${i}Value`));
        }

        this._stageNode = this._requireNode(h, 'BloodlineStage');
        this._storyDockNode = this._requireNode(h, 'StoryDock');
        for (let i = 1; i <= 6; i++) {
            this._storyCells.push(this._requireNode(h, `StoryDock/StoryCell${i}`));
        }
        this.applyStoryDockLayout();

        this._pagesHost = this._requireNode(h, 'BloodlineStage/BloodlineLeftField/LineagePagesHost');
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    onDataUpdate(data: unknown): void {
        this._lastData = data as GeneralConfig;
        const cfg = this._lastData;

        this._set(this._lEpRating,
            `${this.t('ui.general.bloodline.ep_rating')}${cfg.ep !== undefined ? `${cfg.ep}${cfg.epRating ? ` · ${cfg.epRating}` : ''}` : this.t('ui.general.bloodline.ep_locked')}`
        );
        this._set(this._lBloodline, `${this.t('ui.general.bloodline.id')}${cfg.bloodlineId ? bloodlineDisplayName(cfg.bloodlineId) : mask(cfg.bloodlineId)}`);
        this._set(this._lParents,   `${this.t('ui.general.bloodline.parents')}${mask(cfg.parentsSummary, this.t('ui.general.bloodline.parents_collapsed'))}`);

        const maskState = this._maskPresenter.update(cfg.id, cfg.genes ?? [], currentDiscoveryLevel());
        this._justRevealed = maskState.justRevealed;
        const showStars = factorDetailVisible(services().session.displayStage);
        for (let i = 0; i < 5; i++) {
            this._set(this._lGenes[i], formatGene(i + 1, cfg.genes?.[i], currentDiscoveryLevel(), showStars));
        }

        this._set(this._lAwakening, `${this.t('ui.general.bloodline.awakening')}${mask(cfg.awakeningTitle, this.t('ui.general.bloodline.awakening_locked'))}`);
        this._set(this._lHiddenFactor, hiddenFactorLine(cfg.genes, (key) => this.t(key)));
        this._applySpiritSlot(cfg.id);

        this._paintLineagePages(cfg);
    }

    /** 左區：傳承／道場兩分頁。 */
    private _paintLineagePages(cfg: GeneralConfig): void {
        if (!this._pagesHost) return;
        paintLineagePages(this._pagesHost, {
            treeVm: lineageTreeViewModelFor(cfg),
            houseVm: lineageHouseViewModelFor(cfg.id, cfg.name),
            translate: (key) => this.t(key),
            onDrawLineageCard: openLineageCardGacha,
            dojoPort: localFakeDojoPort(dojoVisitStoreFromSession()),
            dojoIds: LOCAL_FAKE_DOJO_IDS,
        });
    }

    protected override _refreshLabels(): void {
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    validateDataFormat(data: unknown): string | null {
        if (!data || typeof data !== 'object') return 'data must be a GeneralConfig object';
        return null;
    }

    /** 依手勢切換故事抽屜三態（拖拉把手的 cc 事件由 View 呼叫，GDUI-06） */
    stepStoryDock(gesture: StoryDockGesture): void {
        this._storyDockState = nextStoryDockState(this._storyDockState, gesture);
        this.applyStoryDockLayout();
    }

    get storyDockState(): StoryDockStateName { return this._storyDockState; }

    /** 依目前三態重排：抽屜高度與主血統區互相吃剩下的高度，並顯示對應格數（不 overlay） */
    applyStoryDockLayout(): void {
        const containerHeight = this.hostNode.getComponent(UITransform)?.height ?? 0;
        const layout = storyDockLayout(containerHeight, 0, this._storyDockState);
        const stageTf = this._stageNode?.getComponent(UITransform);
        if (stageTf) stageTf.height = layout.stageHeight;
        const dockTf = this._storyDockNode?.getComponent(UITransform);
        if (dockTf) dockTf.height = layout.dockHeight;
        const visible = STORY_DOCK_VISIBLE_CELLS[this._storyDockState];
        this._storyCells.forEach((cell, i) => { cell.active = i < visible; });
    }

    /**
     * 命槽五按鈕的可用性與裝配狀態（GDUI-05 接線，PROG-2-1277）。
     * 戰鬥鎖定暫傳 false：大廳命頁不會在戰鬥中開啟（PM 2026-10-27 裁定 a）。
     */
    private _applySpiritSlot(generalId: string): void {
        let records: Parameters<typeof spiritSlotViewOf>[0] = [];
        try {
            records = services().session.inventoryRecords;
        } catch {
            records = [];
        }
        const view = spiritSlotViewOf(records, generalId, false);
        const plan = spiritSlotActions(view.state);

        const valueText = view.state.occupied
            ? (view.state.isMain ? fmtTr('ui.general.ux.spirit_main', '已裝配（主卡）') : fmtTr('ui.general.ux.spirit_on', '已裝配'))
            : fmtTr('ui.general.ux.spirit_none', '未裝配');
        this._set(this._lSpiritSlotValue, valueText);

        const buttonNames: Record<SpiritSlotAction, string> = {
            insert: 'SlotInsertButton',
            replace: 'SlotReplaceButton',
            unequip: 'SlotUnequipButton',
            setMain: 'SlotSetMainButton',
            detail: 'SlotDetailButton',
        };
        for (const { action, enabled } of plan.actions) {
            const node = this.hostNode.getChildByPath(
                `${GeneralDetailBloodlineChild.ROOT_PATH}/BloodlineStage/BloodlineRightPanel/SpiritSlotCard/${buttonNames[action]}`,
            );
            const button = node?.getComponent(Button) ?? node?.addComponent(Button);
            if (button) button.interactable = enabled;
        }

        this._bindSpiritSlotClick('SlotUnequipButton', generalId, () => services().session.unequipSpiritCard(generalId, false));
        this._bindSpiritSlotClick('SlotSetMainButton', generalId, () => {
            const result = services().session.setPrimarySpiritCard(generalId, false);
            // 主卡提示（doc_spec_0632 §4，PROG-2-2085）：設定成功才提示獨享家族香火
            if (result.ok) services().event.emit('SHOW_TOAST', { message: this.t('UI_SPIRIT_MAIN_CARD_ACTIVE'), duration: 2 });
            return result;
        });
        this._bindSpiritSlotClick('SlotInsertButton', generalId, () => this._openSpiritPicker(generalId, 'insert'));
        this._bindSpiritSlotClick('SlotReplaceButton', generalId, () => this._openSpiritPicker(generalId, 'replace'));
        // 英靈卡詳情頁還沒做：按了要說一聲
        this._bindSpiritSlotClick('SlotDetailButton', generalId, () => services().event.emit('SHOW_TOAST', {
            message: services().i18n.tr('ui.hub.nurture.coming', '敬請期待'), duration: 2,
        }));
    }

    /** 綁定命槽按鈕點擊；動作成功與否都重畫命槽狀態（PROG-2-1284）。 */
    private _bindSpiritSlotClick(buttonName: string, generalId: string, act: () => unknown): void {
        const node = this.hostNode.getChildByPath(
            `${GeneralDetailBloodlineChild.ROOT_PATH}/BloodlineStage/BloodlineRightPanel/SpiritSlotCard/${buttonName}`,
        );
        if (!node) return;
        node.off(Button.EventType.CLICK);
        node.on(Button.EventType.CLICK, () => {
            act();
            this._applySpiritSlot(generalId);
        });
    }

    /** 選卡面板的目前狀態：要插入或替換哪位武將的命槽、列表與已選的卡（PROG-2-1286）。 */
    private _spiritPick: { generalId: string; mode: 'insert' | 'replace'; rows: SpiritPickerRow[]; page: number; selected: string | null } | null = null;

    /** 一次綁定選卡面板的列、分頁、取消與確認按鈕，之後只改顯示。 */
    private _bindSpiritPicker(): void {
        const base = `${GeneralDetailBloodlineChild.ROOT_PATH}/BloodlineStage/SpiritPicker`;
        for (let i = 0; i < SPIRIT_PICK_ROW_COUNT; i++) {
            const node = this.hostNode.getChildByPath(`${base}/SpiritPickRow${i + 1}`);
            if (!node) continue;
            node.off(Button.EventType.CLICK);
            node.on(Button.EventType.CLICK, () => this._selectSpiritPick(i));
        }
        const prev = this.hostNode.getChildByPath(`${base}/SpiritPickPager/SpiritPickPrevButton`);
        prev?.off(Button.EventType.CLICK);
        prev?.on(Button.EventType.CLICK, () => this._turnSpiritPickPage(-1));
        const next = this.hostNode.getChildByPath(`${base}/SpiritPickPager/SpiritPickNextButton`);
        next?.off(Button.EventType.CLICK);
        next?.on(Button.EventType.CLICK, () => this._turnSpiritPickPage(1));
        const cancel = this.hostNode.getChildByPath(`${base}/SpiritPickActions/SpiritPickCancelButton`);
        cancel?.off(Button.EventType.CLICK);
        cancel?.on(Button.EventType.CLICK, () => this._closeSpiritPicker());
        const confirm = this.hostNode.getChildByPath(`${base}/SpiritPickActions/SpiritPickConfirmButton`);
        confirm?.off(Button.EventType.CLICK);
        confirm?.on(Button.EventType.CLICK, () => this._commitSpiritPick());
    }

    private _openSpiritPicker(generalId: string, mode: 'insert' | 'replace'): void {
        let records: Parameters<typeof spiritPickerRows>[0] = [];
        try {
            records = services().session.inventoryRecords;
        } catch {
            records = [];
        }
        this._spiritPick = { generalId, mode, rows: spiritPickerRows(records), page: 0, selected: null };
        this._renderSpiritPicker();
    }

    /** 點的是目前頁的第幾列；已選的卡跨頁保留，翻頁不會清掉選取。 */
    private _selectSpiritPick(index: number): void {
        const pick = this._spiritPick;
        if (!pick) return;
        pick.selected = spiritPickerPage(pick.rows, pick.page).rows[index]?.spiritId ?? null;
        this._renderSpiritPicker();
    }

    private _turnSpiritPickPage(delta: number): void {
        const pick = this._spiritPick;
        if (!pick) return;
        pick.page = spiritPickerPage(pick.rows, pick.page + delta).page;
        this._renderSpiritPicker();
    }

    private _closeSpiritPicker(): void {
        this._spiritPick = null;
        this._renderSpiritPicker();
    }

    /** 確認：插入或替換寫入 GameSession，成功或拒絕都關閉面板並重畫命槽。 */
    private _commitSpiritPick(): void {
        const pick = this._spiritPick;
        if (!pick || !pick.selected) return;
        const session = services().session;
        if (pick.mode === 'insert') session.insertSpiritCard(pick.generalId, pick.selected, false);
        else session.replaceSpiritCard(pick.generalId, pick.selected, false);
        this._spiritPick = null;
        this._renderSpiritPicker();
        this._applySpiritSlot(pick.generalId);
    }

    private _renderSpiritPicker(): void {
        const base = `${GeneralDetailBloodlineChild.ROOT_PATH}/BloodlineStage/SpiritPicker`;
        const picker = this.hostNode.getChildByPath(base);
        const pick = this._spiritPick;
        if (picker) picker.active = pick !== null;
        if (!pick) return;

        this._set(this._label(this.hostNode, `BloodlineStage/SpiritPicker/SpiritPickTitle`), pick.mode === 'insert' ? fmtTr('ui.general.bloodline.pick_insert', '插入英靈卡') : fmtTr('ui.general.bloodline.pick_replace', '替換英靈卡'));
        const empty = this.hostNode.getChildByPath(`${base}/SpiritPickEmpty`);
        if (empty) empty.active = pick.rows.length === 0;
        const view = spiritPickerPage(pick.rows, pick.page);
        for (let i = 0; i < SPIRIT_PICK_ROW_COUNT; i++) {
            const row = view.rows[i];
            const node = this.hostNode.getChildByPath(`${base}/SpiritPickRow${i + 1}`);
            if (node) node.active = row !== undefined;
            const label = this.hostNode.getChildByPath(`${base}/SpiritPickRow${i + 1}/SpiritPickRow${i + 1}Label`)?.getComponent(Label) ?? null;
            if (row) this._set(label, row.spiritId === pick.selected ? `✓ ${row.label}` : row.label);
        }
        const pager = this.hostNode.getChildByPath(`${base}/SpiritPickPager`);
        if (pager) pager.active = view.pageCount > 1;
        this._set(this._label(this.hostNode, `BloodlineStage/SpiritPicker/SpiritPickPager/SpiritPickPageLabel`), `${view.page + 1} / ${view.pageCount}`);
        const prev = this.hostNode.getChildByPath(`${base}/SpiritPickPager/SpiritPickPrevButton`)?.getComponent(Button);
        if (prev) prev.interactable = view.page > 0;
        const next = this.hostNode.getChildByPath(`${base}/SpiritPickPager/SpiritPickNextButton`)?.getComponent(Button);
        if (next) next.interactable = view.page < view.pageCount - 1;
        const confirm = this.hostNode.getChildByPath(`${base}/SpiritPickActions/SpiritPickConfirmButton`)?.getComponent(Button);
        if (confirm) confirm.interactable = pick.selected !== null;
    }

    private _label(root: Node, path: string): Label {
        const fullPath = `${GeneralDetailBloodlineChild.ROOT_PATH}/${path}`;
        const label = root.getChildByPath(fullPath)?.getComponent(Label);
        if (!label) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BloodlineChild] 必要 Label 缺失 ${fullPath}`);
            throw new Error(`[BloodlineChild] 必要 Label 缺失 ${fullPath}`);
        }
        return label;
    }

    private _requireNode(root: Node, path: string): Node {
        const fullPath = `${GeneralDetailBloodlineChild.ROOT_PATH}/${path}`;
        const node = root.getChildByPath(fullPath);
        if (!node) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BloodlineChild] 缺少必要節點 ${fullPath}`);
            throw new Error(`[BloodlineChild] 缺少必要節點 ${fullPath}`);
        }
        return node;
    }

    private _set(label: Label | null, text: string): void {
        if (label) label.string = text;
    }
}
