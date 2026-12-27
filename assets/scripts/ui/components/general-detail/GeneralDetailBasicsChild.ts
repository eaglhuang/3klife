// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；PROG-2-1429 依建檔紀錄補標出處
/**
 * GeneralDetailBasicsChild
 *
 * UCUF M4 ChildPanel — 基本資料 Tab（基本/Basics）。
 * 對應 fragment: gd-tab-basics.json
 * dataSource: 'config'
 */
import { Color, Label, Sprite, UITransform } from 'cc';
import type { Node } from 'cc';
import { SolidBackground } from '../SolidBackground';
import { describeLifespan, describeVitality } from '../../core/LifeVitalityPresenter';
import { describeLifecycle } from '../../core/GeneralLifecyclePresenter';
import { appendDeathLegacyHint } from '../../core/GachaPoolGuidePresenter';
import { ChildPanelBase } from '../../core/ChildPanelBase';
import type { UISkinResolver } from '../../core/UISkinResolver';
import type { UITemplateBinder } from '../../core/UITemplateBinder';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { agePhaseLabel } from '../../../core/models/GeneralGrowth';
import { peakCurveLabel, type PeakCurveSubject } from '../../../core/systems/PeakCurve';
import { isYouthGeneral, youthCanEnroll } from '../../../core/services/StarterYouthService';
import { formatGeneralDisplayName } from '../../../core/models/GeneralTitle';
import { mask, formatFaction, formatRole, formatStatus } from './GeneralDetailFormatters';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
import { services } from '../../../core/managers/ServiceLoader';
import { tr } from '../../world/anim/WorldMapI18n';
import { buildMentorLines, GENERAL_MENTOR_LINE_ENABLED, GENERAL_MENTOR_LINE_MAX } from './GeneralMentorLine';

export class GeneralDetailBasicsChild extends ChildPanelBase {
    override dataSource = 'config';
    private static readonly ROOT_PATH = 'TabBasicsContent';

    // ─── 快取 Label 引用 ──────────────────────────────────────────────────────
    private _lUid!:      Label;
    private _lName!:     Label;
    private _lTitle!:    Label;
    private _lTemplate!: Label;
    private _lFaction!:  Label;
    private _lGender!:   Label;
    private _lAge!:      Label;
    private _lRole!:     Label;
    private _lStatus!:   Label;
    private _lLifespan!: Label;
    private _lVitality!: Label;
    private _lSource!:   Label;
    private _mentorRow: Node | null = null;
    private _mentorNames: Array<Label | null> = [];
    private _mentorBadges: Array<Label | null> = [];
    private _lLifespanTitle: Label | null = null;
    private _lVitalityTitle: Label | null = null;
    private _lifespanFill: Node | null = null;
    private _vitalityFill: Node | null = null;
    /** 條的滿格寬度（取版面上 Fill 節點的原始寬度） */
    private _meterWidth = 220;

    _lastData: GeneralConfig | null = null;

    constructor(hostNode: Node, skinResolver: UISkinResolver, binder: UITemplateBinder) {
        super(hostNode, skinResolver, binder);
    }

    async onMount(_spec: Record<string, unknown>): Promise<void> {
        const h = this.hostNode;
        this._lUid      = this._label(h, 'IdentityRowOne/UidCard/UidValue');
        this._lName     = this._label(h, 'IdentityRowOne/NameCard/NameValue');
        this._lTitle    = this._label(h, 'IdentityRowTwo/TitleCard/TitleValue');
        this._lTemplate = this._label(h, 'IdentityRowTwo/TemplateCard/TemplateValue');
        this._lFaction  = this._label(h, 'IdentityRowThree/FactionCard/FactionValue');
        this._lGender   = this._label(h, 'IdentityRowThree/GenderCard/GenderValue');
        this._lAge      = this._label(h, 'StatusRowOne/AgeCard/AgeValue');
        this._lRole     = this._label(h, 'StatusRowOne/RoleCard/RoleValue');
        this._lStatus   = this._label(h, 'StatusRowTwo/StatusCard/StatusValue');
        this._lLifespan = this._label(h, 'StatusRowThree/LifespanCard/LifespanValue');
        this._lVitality = this._label(h, 'StatusRowTwo/VitalityCard/VitalityValue');
        this._lSource   = this._label(h, 'StatusRowThree/SourceCard/SourceValue');
        // 壽命 / 精力條（PROG-2-0074）：舊版面沒有這些節點時只顯示文字
        this._lLifespanTitle = this._optionalLabel(h, 'StatusRowThree/LifespanCard/LifespanLabel');
        this._lVitalityTitle = this._optionalLabel(h, 'StatusRowTwo/VitalityCard/VitalityLabel');
        this._lifespanFill = h.getChildByPath(`${GeneralDetailBasicsChild.ROOT_PATH}/StatusRowThree/LifespanCard/LifespanMeterFill`);
        this._vitalityFill = h.getChildByPath(`${GeneralDetailBasicsChild.ROOT_PATH}/StatusRowTwo/VitalityCard/VitalityMeterFill`);
        this._mentorRow = h.getChildByPath(`${GeneralDetailBasicsChild.ROOT_PATH}/StatusRowFour`);
        for (let i = 0; i < GENERAL_MENTOR_LINE_MAX; i++) {
            this._mentorNames.push(this._optionalLabel(h, `StatusRowFour/MentorCard/MentorName${i}`));
            this._mentorBadges.push(this._optionalLabel(h, `StatusRowFour/MentorCard/MentorBadge${i}`));
        }
        this._setOptional(this._optionalLabel(h, 'StatusRowFour/MentorCard/MentorLabel'), tr('ui.general.mentor.label', '師承'));
        const fillTransform = this._lifespanFill?.getComponent(UITransform);
        if (fillTransform && fillTransform.width > 0) this._meterWidth = fillTransform.width;
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    onDataUpdate(data: unknown): void {
        this._lastData = data as GeneralConfig;
        const cfg = this._lastData;
        this._set(this._lUid, cfg.id);
        this._set(this._lName, formatGeneralDisplayName(cfg.name, cfg.title));
        this._set(this._lTitle, mask(cfg.title, this.t('ui.general.basics.title_locked')));
        this._set(this._lTemplate, mask(cfg.templateId));
        this._set(this._lFaction, formatFaction(cfg.faction));
        this._set(this._lGender, mask(cfg.gender));
        const life = cfg.age !== undefined ? describeLifespan(cfg) : null;
        const phase = agePhaseLabel(cfg.age);
        const ageText = life ? life.ageText : this.t('ui.general.basics.unlocked');
        const curve = peakCurveLabel(cfg as unknown as PeakCurveSubject);
        const youthTag = isYouthGeneral(cfg) ? `　${this.t(youthCanEnroll(cfg) ? 'ui.general.basics.youth_tag_ready' : 'ui.general.basics.youth_tag_wait')}` : '';
        this._set(this._lAge, (phase && life ? `${ageText}　${phase}${curve ? `　${curve}` : ''}` : ageText) + youthTag);
        this._set(this._lRole, formatRole(cfg.role));
        this._set(this._lStatus, formatStatus(cfg.status));
        const lifecycle = cfg.age !== undefined ? describeLifecycle(cfg) : null;
        this._set(this._lLifespan, life && lifecycle ? `${life.lifespanText}　${lifecycle.remainingText}` : this.t('ui.general.basics.lifespan_locked'));
        this._setOptional(this._lLifespanTitle, life?.overLifespan ? tr('ui.general.basics.lifespan_over', '壽命 · 已超過天年') : tr('ui.general.basics.lifespan_title', '壽命'));
        this._applyMeter(this._lifespanFill, life ? life.ratio : 0, life ? life.color : null);

        const vit = cfg.vitality !== undefined && cfg.maxVitality !== undefined ? describeVitality(cfg) : null;
        this._set(this._lVitality, vit ? vit.text : this.t('ui.general.basics.unlocked'));
        this._setOptional(this._lVitalityTitle, vit ? vit.titleText : tr('ui.general.basics.vitality_title', '精力'));
        this._applyMeter(this._vitalityFill, vit ? vit.ratio : 0, vit ? vit.color : null);
        this._applyMentorLines(cfg);
        this._set(this._lSource, appendDeathLegacyHint(mask(cfg.source, this.t('ui.general.basics.source_unlisted')), cfg.status));
    }

    protected override _refreshLabels(): void {
        if (this._lastData) this.onDataUpdate(this._lastData);
    }

    validateDataFormat(data: unknown): string | null {
        if (!data || typeof data !== 'object') return 'data must be a GeneralConfig object';
        const cfg = data as Partial<GeneralConfig>;
        if (typeof cfg.id !== 'string') return 'config.id must be a string';
        return null;
    }

    // ─── 工具 ────────────────────────────────────────────────────────────────

    private _label(root: Node, name: string): Label {
        const fullPath = `${GeneralDetailBasicsChild.ROOT_PATH}/${name}`;
        const node = root.getChildByPath(fullPath);
        if (!node) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BasicsChild] 缺少必要節點 ${fullPath}`);
            throw new Error(`[BasicsChild] 缺少必要節點 ${fullPath}`);
        }
        const lbl = node.getComponent(Label);
        if (!lbl) {
            UCUFLogger.error(LogCategory.LIFECYCLE, `[BasicsChild] 節點 ${fullPath} 缺少 Label 元件`);
            throw new Error(`[BasicsChild] 節點 ${fullPath} 缺少 Label 元件`);
        }
        return lbl;
    }

    /** 師承：沒有資料就整列隱藏；最多 2 筆；徽記色金／銀／灰。 */
    private _applyMentorLines(cfg: GeneralConfig): void {
        if (!this._mentorRow) return;
        const lines = buildMentorLines({
            generalId: cfg.id,
            enabled: GENERAL_MENTOR_LINE_ENABLED,
            generalName: (id) => services().session.roster.find((g) => g.id === id)?.name,
            tr,
        });
        this._mentorRow.active = lines.length > 0;
        for (let i = 0; i < GENERAL_MENTOR_LINE_MAX; i++) {
            const name = this._mentorNames[i];
            const badge = this._mentorBadges[i];
            const line = lines[i];
            if (name) { name.string = line ? line.mentorName : ''; name.node.active = !!line; }
            if (badge) {
                badge.string = line ? line.badgeText : '';
                badge.node.active = !!line;
                if (line) { const c = new Color(); Color.fromHEX(c, line.badgeColor); badge.color = c; }
            }
        }
    }

    private _set(label: Label | null, text: string): void {
        if (label) label.string = text;
    }

    private _optionalLabel(root: Node, name: string): Label | null {
        return root.getChildByPath(`${GeneralDetailBasicsChild.ROOT_PATH}/${name}`)?.getComponent(Label) ?? null;
    }

    private _setOptional(label: Label | null, text: string): void {
        if (label) label.string = text;
    }

    /** 依比例調整條的寬度並換色；沒有資料時隱藏 */
    private _applyMeter(fill: Node | null, ratio: number, hex: string | null): void {
        if (!fill) return;
        fill.active = hex !== null && ratio > 0;
        if (!hex) return;
        const transform = fill.getComponent(UITransform);
        if (transform) {
            // 版面以 left widget 對齊；改寬度後自己把左緣釘回原位（Widget 不會每次重新對齊）
            const leftEdge = fill.position.x - transform.width * transform.anchorX;
            transform.width = Math.round(this._meterWidth * ratio);
            fill.setPosition(leftEdge + transform.width * transform.anchorX, fill.position.y, fill.position.z);
        }
        const color = new Color();
        Color.fromHEX(color, hex);
        const solid = fill.getComponent(SolidBackground);
        if (solid) solid.color = color;
        else {
            const sprite = fill.getComponent(Sprite);
            if (sprite) sprite.color = color;
        }
    }
}
