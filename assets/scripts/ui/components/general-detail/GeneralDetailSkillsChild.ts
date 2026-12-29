// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；PROG-2-1429 依建檔紀錄補標出處
/**
 * GeneralDetailSkillsChild
 *
 * UCUF M4 ChildPanel — 戰技 Tab（Skills）。
 * 對應 fragment: gd-tab-skills.json
 * dataSource: 'config'
 */
import { unnamedTacticName } from '../../../core/systems/TacticFallbackName';
import { Label, Button } from 'cc';
import type { Node } from 'cc';
import { ChildPanelBase } from '../../core/ChildPanelBase';
import type { UISkinResolver } from '../../core/UISkinResolver';
import type { UITemplateBinder } from '../../core/UITemplateBinder';
import type { GeneralConfig, GeneralTacticSlotConfig, GeneralUltimateSlotConfig } from '../../../core/models/GeneralUnit';
import { ultimateProgressOfGeneral } from '../../../core/systems/UltimateProgress';
import { ultimateActionView } from '../../core/UltimateActionView';
import { announceUltimateAwakenFailure, announceUltimateAwakenNotLoaded } from '../../core/UltimateAwakenHint';
import { starUpMaterialOf } from '../../../core/systems/StarUpMaterial';
import {
    formatBulletList,
    formatSkillSource,
    formatTacticCategory,
    fmtTr,
    skillDisplayNameOf,
} from './GeneralDetailFormatters';
import { services } from '../../../core/managers/ServiceLoader';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
import { tacticLoadoutCapacity } from '../../../core/systems/TacticLoadout';
import { buildTacticsTabView, type TacticDefinitionView } from '../../../core/systems/TacticsTabView';
import { getTacticTpCost } from '../../../core/systems/SortieDeploy';
import type {
    CanonicalTacticDefinition,
    CanonicalUltimateDefinition,
} from '../../../shared/SkillRuntimeContract';
import { loadTacticDefinitionMap, loadUltimateDefinitionMap } from './SkillDefinitionCache';

export class GeneralDetailSkillsChild extends ChildPanelBase {
    override dataSource = 'config';
    private static readonly ROOT_PATH = 'TabSkillsContent';

    private _lPrimary!:   Label;
    private _lLearned!:   Label;
    private _lInspired!:  Label;
    private _lLocked!:    Label;
    private _lNote!:      Label;
    private _noteNode!:   Node | null;
    private _lUltimateAction!: Label;
    private _lUltimateAwaken!: Label;
    private _lUltimateRaise!:  Label;
    private _awakenBtn: Button | null = null;
    private _raiseBtn:  Button | null = null;
    private _tacticsById: Map<string, CanonicalTacticDefinition> = new Map();
    private _ultimatesById: Map<string, CanonicalUltimateDefinition> = new Map();

    _lastData: GeneralConfig | null = null;

    constructor(hostNode: Node, skinResolver: UISkinResolver, binder: UITemplateBinder) {
        super(hostNode, skinResolver, binder);
    }

    async onMount(_spec: Record<string, unknown>): Promise<void> {
        const h = this.hostNode;
        this._lPrimary  = this._label(h, 'PrimarySkillCard/PrimarySkillValue');
        this._lLearned  = this._label(h, 'LearnedSkillsCard/LearnedSkillsValue');
        this._lInspired = this._label(h, 'InspiredSkillsCard/InspiredSkillsValue');
        this._lLocked   = this._label(h, 'LockedSkillsCard/LockedSkillsValue');
        this._lNote     = this._label(h, 'SkillNoteCard/SkillNoteValue');
        this._noteNode  = this._requireNode(h, 'SkillNoteCard/SkillNoteValue');
        this._lUltimateAction = this._label(h, 'UltimateStageCard/UltimateActionValue');
        this._lUltimateAwaken = this._label(h, 'UltimateStageCard/UltimateAwakenButton/UltimateAwakenLabel');
        this._lUltimateRaise  = this._label(h, 'UltimateStageCard/UltimateRaiseButton/UltimateRaiseLabel');
        const awakenNode = this._requireNode(h, 'UltimateStageCard/UltimateAwakenButton');
        this._awakenBtn = awakenNode.getComponent(Button) ?? awakenNode.addComponent(Button);
        this._awakenBtn.node.on(Button.EventType.CLICK, this._onAwakenClick, this);
        const raiseNode = this._requireNode(h, 'UltimateStageCard/UltimateRaiseButton');
        this._raiseBtn = raiseNode.getComponent(Button) ?? raiseNode.addComponent(Button);
        try {
            const [tacticsById, ultimatesById] = await Promise.all([
                loadTacticDefinitionMap(),
                loadUltimateDefinitionMap(),
            ]);
            this._tacticsById = tacticsById;
            this._ultimatesById = ultimatesById;
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[SkillsChild] 載入 tactic/ultimate 定義失敗，回退舊欄位顯示', {
                error: error instanceof Error ? error.message : String(error),
            });
        }
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    onDataUpdate(data: unknown): void {
        this._lastData = data as GeneralConfig;
        const cfg = this._lastData;

        const primaryDisplay = this._buildPrimaryDisplay(cfg);
        const tacticLines = this._buildTacticLines(cfg);
        const unlockedUltLines = this._buildUnlockedUltimateLines(cfg);
        const lockedUltLines = this._buildLockedUltimateLines(cfg);
        const noteDisplay = this._buildNoteDisplay(cfg, tacticLines.length, unlockedUltLines.length, lockedUltLines.length);

        this._set(this._lPrimary,
            `${fmtTr('ui.general.skills.primary_head', '主戰技')}\n${primaryDisplay}`
        );
        this._set(this._lLearned,
            `${fmtTr('ui.general.skills.tactic_head', '天賦戰法')}\n${formatBulletList(tacticLines, fmtTr('ui.general.skills.tactic_empty', '• 尚未配置天賦戰法'))}`
        );
        this._set(this._lInspired,
            `${fmtTr('ui.general.skills.ult_head', '已定義奧義')}\n${formatBulletList(unlockedUltLines, fmtTr('ui.general.skills.ult_empty', '• 此武將目前無專屬奧義'))}`
        );
        this._set(this._lLocked,
            `${fmtTr('ui.general.skills.ult_lock_head', '奧義解鎖條件')}\n${formatBulletList(lockedUltLines, fmtTr('ui.general.skills.ult_lock_empty', '• 無待解鎖奧義槽'))}`
        );
        // 譜牒印記來源待裁決，子嗣分支暫不接，只顯示史實武將的範本卡需求
        const starUp = starUpMaterialOf({
            isHistorical: (cfg as { isHistorical?: boolean }).isHistorical === true,
            isDescendant: false,
            lineageSealRule: false,
        });
        const action = ultimateActionView(cfg.bloodlineUltimate, ultimateProgressOfGeneral(cfg), (key) => this.t(key), starUp);
        this._set(this._lUltimateAction, action.summary);
        this._set(this._lUltimateAwaken, action.awakenLabel);
        this._set(this._lUltimateRaise, action.raiseLabel);
        this._setInteractable(this._awakenBtn, action.awakenEnabled);
        this._setInteractable(this._raiseBtn, action.raiseEnabled);

        const demoSkillId = this._resolveDemoSkillId(cfg);
        if (demoSkillId) {
            // 暫不顯示「點擊預覽」提示：預覽目前只播音效與浮字（見 _bindSkillDemo 的 previewOnly）。
            // 待 7 個缺 prefab 的積木（fire_burst、impact_ring、trail_slash_w、impact_shock、fire_ringwave、
            // ring_addatk、glow_soft）完成（美術佇列，方案 A）後，再恢復特效與提示文字。
            this._set(this._lNote, noteDisplay);
            this._bindSkillDemo(cfg, demoSkillId);
        } else {
            this._set(this._lNote, noteDisplay);
            this._clearSkillDemoBinding();
        }
    }

    protected override _refreshLabels(): void {
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    validateDataFormat(data: unknown): string | null {
        if (!data || typeof data !== 'object') return 'data must be a GeneralConfig object';
        return null;
    }

    onUnmount(): void {
        this._clearSkillDemoBinding();
        this._awakenBtn?.node.off(Button.EventType.CLICK, this._onAwakenClick, this);
    }

    /** 點亮下一階（PROG-2-0720）：成功後用名冊上的最新資料重畫；失敗時維持目前畫面 */
    private async _onAwakenClick(): Promise<void> {
        const cfg = this._lastData;
        if (!cfg) {
            announceUltimateAwakenNotLoaded((key) => this.t(key), (line) => {
                services().event.emit('SHOW_TOAST', { message: line, duration: 3 });
            });
            return;
        }
        const result = await services().session.awakenBloodlineUltimate(cfg.id);
        if (result.ok === false) {
            UCUFLogger.info(LogCategory.LIFECYCLE, '[SkillsChild] 點亮奧義未成功', { reason: result.reason, generalId: cfg.id });
            announceUltimateAwakenFailure(result.reason, (key) => this.t(key), (line) => {
                services().event.emit('SHOW_TOAST', { message: line, duration: 3 });
            });
            this.onDataUpdate(cfg);
            return;
        }
        this.onDataUpdate(services().session.roster.find((g) => g.id === cfg.id) ?? cfg);
    }

    private _setInteractable(button: Button | null, enabled: boolean): void {
        if (button) button.interactable = enabled;
    }

    private _bindSkillDemo(cfg: GeneralConfig, demoSkillId: string): void {
        if (!this._noteNode) return;
        const btn = this._noteNode.getComponent(Button) ?? this._noteNode.addComponent(Button);
        this._clearSkillDemoBinding();
        btn.node.on(Button.EventType.CLICK, () => {
            UCUFLogger.info(LogCategory.LIFECYCLE, '[SkillsChild] Playing skill action from Skills tab', { demoSkillId, generalId: cfg.id });
            services().action.playSkill(demoSkillId, {
                casterUnitId: cfg.id,
                casterPos: { x: 0, y: 0, z: 0 },
                casterNode: this.hostNode,
                targetUnitIds: ['dummy-target'],
                targetPositions: [{ x: 500, y: 0, z: 0 }],
                previewOnly: true, // 只播音效與浮字，不取尚無 prefab 的特效積木
            });
        }, this);
    }

    private _clearSkillDemoBinding(): void {
        if (!this._noteNode || !this._noteNode.isValid) return;
        try {
            this._noteNode.targetOff(this);
        } catch (error) {
            UCUFLogger.warn(LogCategory.LIFECYCLE, '[SkillsChild] 忽略技能預覽事件解綁失敗', {
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    private _buildPrimaryDisplay(cfg: GeneralConfig): string {
        const primarySkillId = this._resolveDemoSkillId(cfg) ?? cfg.battlePrimarySkillId ?? cfg.skillId ?? null;
        if (!primarySkillId) return fmtTr('ui.general.skills.primary_unbound', '尚未綁定主戰技');
        return skillDisplayNameOf(primarySkillId) ?? primarySkillId;
    }

    private _buildTacticLines(cfg: GeneralConfig): string[] {
        if (Array.isArray(cfg.tacticSlots) && cfg.tacticSlots.length > 0) {
            return cfg.tacticSlots.map((slot, index) => this._formatTacticSlotLine(slot, index));
        }

        const view = buildTacticsTabView({
            mainTacticId: null,
            learned: cfg.learnedTactics ?? [],
            learnable: [],
            locked: [],
            lookup: (tacticId) => this._tacticDefinitionView(tacticId),
        });
        return view.learned.map((row) => (row.meta ? `${row.name}［${row.meta}］` : row.name));
    }

    /** 把戰法庫定義轉成技頁檢視所需欄位；TP 消耗沿用 SortieDeploy 的表，查無定義時顯示 id。 */
    private _tacticDefinitionView(tacticId: string): TacticDefinitionView | undefined {
        const tactic = this._tacticsById.get(tacticId);
        if (!tactic) return undefined;
        return {
            name: tactic.displayName,
            level: null,
            tpCost: getTacticTpCost(tacticId),
            type: formatTacticCategory(tactic.category),
            summary: '',
        };
    }

    private _buildUnlockedUltimateLines(cfg: GeneralConfig): string[] {
        if (!Array.isArray(cfg.ultimateSlots) || cfg.ultimateSlots.length === 0) {
            return cfg.inspiredTactics ?? [];
        }

        return cfg.ultimateSlots.map((slot) => this._formatUltimateLine(slot, false));
    }

    private _buildLockedUltimateLines(cfg: GeneralConfig): string[] {
        if (!Array.isArray(cfg.ultimateSlots) || cfg.ultimateSlots.length === 0) {
            return cfg.lockedTactics ?? [];
        }

        return cfg.ultimateSlots.map((slot) => this._formatUltimateLine(slot, true));
    }

    private _buildNoteDisplay(cfg: GeneralConfig, tacticCount: number, ultimateCount: number, lockedCount: number): string {
        const args = [
            String(cfg.name),
            String(tacticCount),
            String(tacticCount),
            String(tacticLoadoutCapacity(cfg.int ?? 0)),
            String(ultimateCount),
            String(lockedCount),
        ];
        if ((cfg.ultimateSlots?.length ?? 0) > 0) {
            return fmtTr('ui.general.skills.note_with_ult', '{0} 目前已配置 {1} 個天賦戰法（槽位 {2}/{3}，依智力），{4} 個奧義定義，{5} 個轉生解鎖節點。奧義依 1~5 轉逐步開放。', ...args);
        }
        return fmtTr('ui.general.skills.note_no_ult', '{0} 目前已配置 {1} 個天賦戰法（槽位 {2}/{3}，依智力），{4} 個奧義定義，{5} 個轉生解鎖節點。此武將目前仍走一般戰法成長線。', ...args);
    }

    private _formatTacticSlotLine(slot: GeneralTacticSlotConfig, index: number): string {
        const tactic = this._tacticsById.get(slot.tacticId);
        const displayName = tactic?.displayName ?? unnamedTacticName(slot.tacticId);
        const category = formatTacticCategory(tactic?.category ?? slot.category);
        const source = formatSkillSource(slot.source);
        return `${index + 1}. ${displayName}［${category} / ${source}］`;
    }

    private _formatUltimateLine(slot: GeneralUltimateSlotConfig, lockMode: boolean): string {
        const ultimate = this._ultimatesById.get(slot.ultimateId);
        const name = ultimate?.name ?? slot.ultimateId;
        const unlockReincarnation = ultimate?.unlockReincarnation ?? slot.unlockReincarnation ?? slot.slot;
        if (lockMode) {
            return fmtTr('ui.general.skills.ult_unlock_turn', '{0}：{1} 轉解鎖', String(name), String(unlockReincarnation));
        }
        const description = ultimate?.description ? ` — ${ultimate.description}` : '';
        return `${slot.slot}. ${name}${description}`;
    }

    private _resolveDemoSkillId(cfg: GeneralConfig): string | null {
        const direct = cfg.battlePrimarySkillId ?? cfg.skillId ?? null;
        if (direct) return direct;

        for (const slot of cfg.ultimateSlots ?? []) {
            const battleSkillId = this._ultimatesById.get(slot.ultimateId)?.battleSkillId ?? null;
            if (battleSkillId) return battleSkillId;
        }

        for (const slot of cfg.tacticSlots ?? []) {
            const battleSkillId = this._tacticsById.get(slot.tacticId)?.battleSkillId ?? null;
            if (battleSkillId) return battleSkillId;
        }

        return null;
    }

    private _label(root: Node, path: string): Label {
        const fullPath = `${GeneralDetailSkillsChild.ROOT_PATH}/${path}`;
        const label = root.getChildByPath(fullPath)?.getComponent(Label);
        if (!label) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[SkillsChild] 必要 Label 缺失 ${fullPath}`);
            throw new Error(`[SkillsChild] 必要 Label 缺失 ${fullPath}`);
        }
        return label;
    }

    private _requireNode(root: Node, path: string): Node {
        const fullPath = `${GeneralDetailSkillsChild.ROOT_PATH}/${path}`;
        const node = root.getChildByPath(fullPath);
        if (!node) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[SkillsChild] 缺少必要節點 ${fullPath}`);
            throw new Error(`[SkillsChild] 缺少必要節點 ${fullPath}`);
        }
        return node;
    }

    private _set(label: Label | null, text: string): void {
        if (label) label.string = text;
    }
}
