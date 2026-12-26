// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；PROG-2-1429 依建檔紀錄補標出處
import { setSpriteFillColor } from '../SolidBackground';
import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import { ChildPanelBase } from '../../core/ChildPanelBase';
import { ds3Label, ds3Node, ds3SetActive } from './Ds3NodeLookup';
import { DEFAULT_LIFE_SKILLS } from '../../../core/life/LifeSkills';
import { DS3_RARITY_PILL_BG, DS3_RARITY_PILL_TEXT } from '../../core/UIContrast';
import { UCUFLogger, LogCategory } from '../../../core/utils/UCUFLogger';
import type { GeneralDetailOverviewContentState } from '../GeneralDetailOverviewMapper';
import { TALLY_SUMMARY_CARD_TITLE, tallySummaryCardLines } from '../../../core/systems/GeneralTallySummary';
import { EVENT_NAMES } from '../../../core/config/Constants';
import { services } from '../../../core/managers/ServiceLoader';
import { Ds3LifeSkillCard } from './CharacterDs3LifeSkillCard';
import { brewlessRows, buildSkillRows } from '../../life/LifeSkillPresenter';
import { starRankRowView } from '../../core/StarRankRowView';
import {
    PERSONALITY_BADGE_RADIUS,
    estimateLabelTextWidth,
    personalityBadgeOffsetX,
    type BadgeTextAlign,
    type PersonalityBadgeView,
} from '../../core/UIPersonalityBadge';

const PERSONALITY_BADGE_NODE = 'PersonalityBadge';
/** 總覽頁垂直排版容器；生活技能卡插在「逸事故事」那一列之前（該列在 v3 隱藏，等於接在虎符戰記後） */
const OVERVIEW_STACK = 'CharacterDs3TabOverview_div_1';
const LIFE_SKILL_BEFORE = 'OverviewStoryExpand';
/** 星階列：整列、標題、五顆星（由左到右） */
const STAR_ROW = 'CharacterDs3TabOverview_div_41';
const STAR_ROW_TITLE = 'CharacterDs3TabOverview_div_43';
const STAR_NODES = [9, 10, 11, 12, 13].map((n) => `CharacterDs3TabOverview_span_${n}`);
const STAR_ON = new Color(255, 208, 92, 255);
const STAR_OFF = new Color(122, 104, 74, 255);

/** character_v3 將分頁身份欄節點（綁定表 ui-bind-maps/character-ds3-main.json 命名） */
const IDENTITY_LABELS: Partial<Record<keyof GeneralDetailOverviewContentState['identity'], string>> = {
    faction: 'OverviewFaction',
    role: 'OverviewRole',
    status: 'OverviewStatus',
    gender: 'OverviewGender',
    age: 'OverviewAge',
    vitality: 'OverviewVitality',
    fameValue: 'OverviewFameValue',
};

/** character_v3 統領軍勢三格，依 commandPanelRows 的 key 對應 */
const V3_COMMAND_LABELS: Partial<Record<GeneralDetailOverviewContentState['commandPanelRows'][number]['key'], string>> = {
    commandCapacity: 'OverviewCmd_commandCapacity',
    cityTroops: 'OverviewCmd_cityTroops',
    sortiePool: 'OverviewCmd_sortiePool',
    official: 'OverviewOfficial',
};

/** 統領軍勢五列的值節點，依 commandPanelRows 的 key 對應（PROG-2-1213 / TSK-06） */
const COMMAND_VALUE_NODE_PREFIX = 'CharacterDs3TabOverview_cmd_value_';

/** 人物小傳顯示高度；PROG-2-1858 加虎符戰記次卡後由 164 縮為 128，整欄才不超出畫面 */
const OVERVIEW_BIO_HEIGHT = 84;

export class CharacterDs3OverviewChild extends ChildPanelBase {
    override dataSource = 'overview';
    private static readonly ROOT_PATH = 'ContentSlot';

    public override async onMount(_spec: Record<string, unknown>): Promise<void> {
        UCUFLogger.info(LogCategory.LIFECYCLE, '[CharacterDs3OverviewChild] onMount', { rootPath: CharacterDs3OverviewChild.ROOT_PATH });
        if (!this.binder.getLabel('OverviewName')) {
            UCUFLogger.warn(LogCategory.LIFECYCLE,
                '[CharacterDs3OverviewChild] mount target missing — layout 未匯出 OverviewName，Overview 內容暫不渲染',
                { expected: 'OverviewName' });
        }
    }

    private _personalityTooltip = '';
    private _starRankDetail = '';
    private readonly _lifeSkillCard = new Ds3LifeSkillCard();

    public override onDataUpdate(data: unknown): void {
        if (!data || typeof data !== 'object') {
            return;
        }

        const state = data as GeneralDetailOverviewContentState;
        this._lastData = state;

        this._setLabelText('OverviewName', state.headerName);
        this._setLabelText('OverviewRoleBadge', state.headerMeta);
        this._applyPersonalityBadge(state.personalityBadge ?? null);
        this._setRarityPillText(state.rarityLabel);
        this._setLabelText('OverviewBio', state.biographyBody);
        this._clampBio();
        this._applyBioQuip(state);
        // 逸事故事條由立繪下方的頁籤展開，這一列在 v3 沒有功能，還會超出畫面
        ds3SetActive(this.binder, this.hostNode, 'OverviewStoryExpand', false);
        // 設計稿底部樣板列「TEMPLATE · ZF_01 · 燕人武聖」只藏父容器，保留字元以通過視覺就緒驗證
        ds3SetActive(this.binder, this.hostNode, 'CharacterDs3TabOverview_div_47', false);
        this._applyRarityPill(state.rarityTier);
        this._applyCommandPanel(state);
        this._applyTallySummary(state);
        this._applyStarRank(state);
        this._applyLifeSkills(state);

        UCUFLogger.info(LogCategory.LIFECYCLE, '[CharacterDs3OverviewChild] onDataUpdate applied', {
            name: state.headerName,
            rarity: state.rarityLabel,
            role: state.roleValue,
        });
    }

    public override validateDataFormat(data: unknown): string | null {
        if (!data || typeof data !== 'object') {
            return 'CharacterDs3OverviewChild expects GeneralDetailOverviewContentState';
        }
        const state = data as Partial<GeneralDetailOverviewContentState>;
        if (typeof state.headerName !== 'string') {
            return 'overview.headerName must be a string';
        }
        if (typeof state.rarityLabel !== 'string') {
            return 'overview.rarityLabel must be a string';
        }
        return null;
    }

    private _setRarityPillText(text: string): void {
        const label = ds3Label(this.binder, this.hostNode, 'OverviewRarityTier');
        if (label) label.string = text?.trim() ?? '';
    }

    private _applyRarityPill(tier: GeneralDetailOverviewContentState['rarityTier']): void {
        const pillNode = this.binder.getNode('OverviewRarityTier');
        const pillSprite = pillNode?.getComponent(Sprite) ?? null;
        // 底板節點（Sprite）自己沒有 Label，文字在子節點；binder 只找得到底板時要往下找，
        // 否則字色與文字都套不上（人物頁 UR 標籤深字壓在紅／綠底，PROG-2-2113）
        const pillLabel = ds3Label(this.binder, this.hostNode, 'OverviewRarityTier');

        if (pillSprite) {
            setSpriteFillColor(pillSprite, this._toColor(DS3_RARITY_PILL_BG[tier]));
        }

        if (pillLabel) {
            pillLabel.color = this._toColor(DS3_RARITY_PILL_TEXT[tier]);
        }
    }

    private _applyCommandPanel(state: GeneralDetailOverviewContentState): void {
        for (const row of state.commandPanelRows) {
            this._setLabelText(`${COMMAND_VALUE_NODE_PREFIX}${row.key}`, row.value);
            const v3Label = V3_COMMAND_LABELS[row.key];
            if (v3Label) this._setLabelText(v3Label, row.value);
        }
        for (const [key, nodeName] of Object.entries(IDENTITY_LABELS) as [keyof typeof IDENTITY_LABELS, string][]) {
            this._setLabelText(nodeName, state.identity?.[key] ?? '');
        }
    }

    /** 性格圓徽（HUM-02）：貼在職能標籤文字右側，點一下用 Toast 顯示提示文案 */
    private _applyPersonalityBadge(view: PersonalityBadgeView | null): void {
        const anchor = ds3Label(this.binder, this.hostNode, 'OverviewRoleBadge');
        if (!anchor) return;
        const host = anchor.node;
        const existing = host.getChildByName(PERSONALITY_BADGE_NODE);
        if (!view) {
            if (existing) existing.active = false;
            return;
        }
        const badge = existing ?? this._createPersonalityBadge(host, anchor);
        badge.active = true;
        const graphics = badge.getComponent(Graphics)!;
        graphics.clear();
        graphics.fillColor = new Color().fromHEX(view.color);
        graphics.circle(0, 0, PERSONALITY_BADGE_RADIUS);
        graphics.fill();
        badge.getComponentInChildren(Label)!.string = view.glyph;
        this._personalityTooltip = view.tooltip;
        const transform = host.getComponent(UITransform)!;
        badge.setPosition(personalityBadgeOffsetX(
            estimateLabelTextWidth(anchor.string, anchor.fontSize, 0), // 實測：cacheMode NONE 的字型字距不生效
            transform.width,
            transform.anchorX,
            anchor.horizontalAlign as number as BadgeTextAlign,
        ), 0);
    }

    private _createPersonalityBadge(host: Node, anchor: Label): Node {
        const size = PERSONALITY_BADGE_RADIUS * 2;
        const badge = new Node(PERSONALITY_BADGE_NODE);
        badge.layer = host.layer;
        badge.addComponent(UITransform).setContentSize(size, size);
        badge.addComponent(Graphics);
        const glyphNode = new Node('Glyph');
        glyphNode.layer = host.layer;
        glyphNode.addComponent(UITransform).setContentSize(size, size);
        const glyph = glyphNode.addComponent(Label);
        glyph.font = anchor.font;
        glyph.useSystemFont = anchor.useSystemFont;
        glyph.fontSize = 16;
        glyph.lineHeight = size;
        glyph.color = Color.WHITE;
        glyph.cacheMode = Label.CacheMode.NONE;
        glyph.horizontalAlign = Label.HorizontalAlign.CENTER;
        glyph.verticalAlign = Label.VerticalAlign.CENTER;
        badge.addChild(glyphNode);
        host.addChild(badge);
        badge.on(Node.EventType.TOUCH_END, () => {
            services().event.emit(EVENT_NAMES.ShowToast, { text: this._personalityTooltip });
        });
        return badge;
    }

    /** 小傳長度因人而異，卡片高度固定，超過的部分裁掉，不可蓋到下方區塊 */
    private _clampBio(): void {
        const label = this.binder.getLabel('OverviewBio');
        const transform = label?.node.getComponent(UITransform);
        if (!label || !transform) return;
        label.overflow = Label.Overflow.CLAMP;
        label.verticalAlign = Label.VerticalAlign.TOP;
        transform.setContentSize(transform.width, OVERVIEW_BIO_HEIGHT);
    }

    /** 古文下方的白話吐槽：i18n 鍵優先，查不到用資料欄位；都沒有就隱藏（PROG-2-10146） */
    private _applyBioQuip(state: GeneralDetailOverviewContentState): void {
        const translated = state.biographyQuipKey ? this.t(state.biographyQuipKey) : '';
        const text = translated && translated !== state.biographyQuipKey ? translated : (state.biographyQuip ?? '');
        ds3SetActive(this.binder, this.hostNode, 'OverviewBioQuip', text !== '');
        const label = ds3Label(this.binder, this.hostNode, 'OverviewBioQuip');
        if (label && text !== '') label.string = text;
    }

    /** 虎符戰記次卡（general-tally-summary，PROG-2-1858）；沒有摘要資料時整卡隱藏 */
    private _applyTallySummary(state: GeneralDetailOverviewContentState): void {
        ds3SetActive(this.binder, this.hostNode, 'OverviewTallySummary', !!state.tallySummary);
        if (!state.tallySummary) return;
        const [line0, line1] = tallySummaryCardLines(state.tallySummary);
        // 次卡節點不在綁定表內，依節點名稱找（同兵頁虎符卡）
        const texts: [string, string][] = [['OverviewTallyTitle', TALLY_SUMMARY_CARD_TITLE], ['OverviewTallyLine0', line0], ['OverviewTallyLine1', line1]];
        for (const [name, text] of texts) {
            const label = ds3Label(this.binder, this.hostNode, name);
            if (label) label.string = text;
        }
    }

    /** 星階列：照名冊顯示真實星數與同名卡張數，點整列說明還差幾張；不放手動升星鈕（PROG-2-12415） */
    private _applyStarRank(state: GeneralDetailOverviewContentState): void {
        const id = state.lifeSkillSource?.generalId;
        const i18n = services().i18n;
        const tr = (key: string, zhTW: string, ...args: string[]) => i18n.tr(key, zhTW, ...args);
        const view = starRankRowView(id ? services().session.roster.find((g) => g.id === id) : undefined, tr);
        ds3SetActive(this.binder, this.hostNode, STAR_ROW, !!view);
        const row = ds3Node(this.binder, this.hostNode, STAR_ROW);
        if (!view || !row) return;
        const title = ds3Label(this.binder, this.hostNode, STAR_ROW_TITLE);
        if (title) title.string = tr('ui.general.star_rank.title', '星 階');
        const hint = ds3Label(this.binder, this.hostNode, 'OverviewStarHint');
        if (hint) hint.string = view.hint;
        STAR_NODES.forEach((name, index) => {
            const star = ds3Label(this.binder, this.hostNode, name);
            if (star) star.color = index < view.stars ? STAR_ON : STAR_OFF;
        });
        this._starRankDetail = view.detail;
        row.off(Node.EventType.TOUCH_END, this._onStarRankTap, this);
        row.on(Node.EventType.TOUCH_END, this._onStarRankTap, this);
    }

    private _onStarRankTap(): void {
        services().event.emit(EVENT_NAMES.ShowToast, { text: this._starRankDetail });
    }

    /** 生活技能卡（QLIFE-03，PROG-2-10343）：六項技能的等級與經驗條；Lv0 的不列，全空就整卡隱藏 */
    private _applyLifeSkills(state: GeneralDetailOverviewContentState): void {
        const src = state.lifeSkillSource;
        const stack = ds3Node(this.binder, this.hostNode, OVERVIEW_STACK);
        if (!src || !stack) return;
        const book = services().session.lifeSkills;
        const exps: Record<string, number> = {};
        for (const s of DEFAULT_LIFE_SKILLS.skills) exps[s.id] = book.exp(src.generalId, s.id, src.stats);
        const rows = brewlessRows(src.generalId, buildSkillRows(exps, DEFAULT_LIFE_SKILLS.skills.filter((s) => book.isHobby(src.generalId, s.id, src.stats)).map((s) => s.id)));
        this._lifeSkillCard.render(stack, rows, (k, ...a) => this.t(k, ...a), LIFE_SKILL_BEFORE, src.generalId);
    }

    private _setLabelText(nodeName: string, text: string): void {
        const label = this.binder.getLabel(nodeName);
        if (!label) {
            return;
        }
        // 換將時字元不可預期，不佔共用字元圖集（CHAR 滿了會缺字）
        if (label.cacheMode === Label.CacheMode.CHAR) {
            label.cacheMode = Label.CacheMode.NONE;
        }
        label.string = text?.trim() ?? '';
    }

    private _toColor(rgb: [number, number, number]): Color {
        return new Color(rgb[0], rgb[1], rgb[2], 255);
    }
}
