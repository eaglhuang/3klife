// @spec-source → 見 docs/cross-reference-index.md
/**
 * TigerTallyDetailComposite — 戰鬥場景右側虎符詳情抽屜（第一版）
 *
 * 職責：
 *   1. 點擊左側 tiger tally 卡後，於右側顯示完整的虎符內容摘要
 *   2. 顯示卡面預覽、稀有度、星數、糧耗、基礎數值、來源與典故摘要
 *   3. 呈現 trait / ability 的 detail-ready 內容，作為後續完整 item-card 的前置版本
 *
 * Unity 對照：Screen Space Overlay Canvas 右側抽屜式 Detail Panel
 */
import { relayoutIgnoringPlates } from '../core/PlateSafeLayout';
import { _decorator, Button, Color, Label, Layout, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { TallyCardData } from './TigerTallyComposite';
import { SPIRIT_TALLY_DETAIL_SCREEN_ID, spiritTallyDetailOfTally } from '../core/SpiritTallyDetailView';
import { linkedTallyNote } from '../core/LinkedTallyNote';
import { peekOrientation } from '../core/OrientationManager';
import { openTallyDetailPortrait, type TallyDetailPortraitPage } from './TallyDetailPortraitPage';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';

const { ccclass } = _decorator;

// 虎符詳情與英靈卡詳情共用 spirit-tally-detail-screen（TSK-12，PROG-2-1504）
const TALLY_CARD_ART_FALLBACK_PATH = 'sprites/battle/tally_card_art_placeholder/spriteFrame';
const WHITE = new Color(255, 255, 255, 255);
const _DETAIL_TITLE_COLOR = new Color(245, 228, 180, 255);
const DETAIL_BODY_COLOR = new Color(224, 216, 198, 255);
const _DETAIL_MUTED_COLOR = new Color(196, 182, 156, 255);
const DETAIL_TRAIT_COLOR = new Color(149, 212, 198, 255);
const DETAIL_ABILITY_COLOR = new Color(244, 203, 129, 255);

@ccclass('TigerTallyDetailComposite')
export class TigerTallyDetailComposite extends CompositePanel {
    private _binder: UITemplateBinder | null = null;
    private _typeIcon: Sprite | null = null;
    private _artImage: Sprite | null = null;
    private _traitCards: Node | null = null;
    private _abilityCards: Node | null = null;
    private _isMounted = false;
    private _visible = false;
    /** 虎符層級是非同步讀英靈卡；連點兩張虎符時，前一張晚到的結果不能蓋上來 */
    private _linkedLevelSeq = 0;
    private _portrait: TallyDetailPortraitPage | null = null;

    protected onDestroy(): void {
        this.unmount();
        this._isMounted = false;
    }

    public async show(data: TallyCardData): Promise<void> {
        // Portrait uses its own full page over the canvas; landscape keeps the side drawer.
        if (peekOrientation() === 'portrait' && this._showPortrait(data)) return;
        if (!this._isMounted) {
            await this.mount(SPIRIT_TALLY_DETAIL_SCREEN_ID);
            this._isMounted = true;
        }

        this._populate(data);
        this.node.active = true;
        this._visible = true;
        this.playEnterTransition(this.node, { enter: 'slideLeft', duration: 0.2 });
    }

    private _showPortrait(data: TallyCardData): boolean {
        const canvas = this.node.parent;
        const size = canvas?.getComponent(UITransform);
        if (!canvas || !size) return false;
        this._portrait?.close();
        this.node.active = false;
        this._visible = true;
        this._portrait = openTallyDetailPortrait(canvas, { width: size.width, height: size.height }, data,
            linkedTallyNote(data), () => {
                this._portrait = null;
                this._visible = false;
            });
        return true;
    }

    public hide(): void {
        if (this._portrait) {
            this._portrait.close();
            return;
        }
        if (!this._visible) return;
        this._visible = false;
        this.playExitTransition(this.node, { exit: 'slideRight', duration: 0.18 }, () => {
            this.node.active = false;
        });
    }

    public get isVisible(): boolean { return this._visible; }

    /** 行動演出藏起還原後：節點顯示依自身狀態重算（直向面板開著時本節點不顯示） */
    public settleAfterVeil(): void {
        this.node.active = this._visible && this._portrait == null;
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._typeIcon = binder.getSprite('TypeIcon');
        this._artImage = binder.getSprite('SpiritCardArt');
        this._traitCards = binder.getNode('TraitCards');
        this._abilityCards = binder.getNode('AbilityCards');

        binder.getNode('BtnCloseSpiritCardDetail')?.on(Button.EventType.CLICK, this.hide, this);
        this.node.active = false;
    }

    private _populate(data: TallyCardData): void {
        this._binder?.setTexts(spiritTallyDetailOfTally(data).texts);
        void this._applyLinkedTallyLevel(data);

        this._applyTypeIcon(data);
        void this._applyArt(data);
        this._fillTraitCards(data);
        this._fillAbilityCards(data);
    }

    /** 虎符層級（DUP-03）：來源名將英靈卡上血脈灌注累積的層級；讀不到就留空 */
    private async _applyLinkedTallyLevel(data: TallyCardData): Promise<void> {
        const seq = ++this._linkedLevelSeq;
        this._binder?.setTexts({ linkedTallyLabel: '' });
        const text = await linkedTallyNote(data);
        if (seq === this._linkedLevelSeq) this._binder?.setTexts({ linkedTallyLabel: text });
    }

    private _fillTraitCards(data: TallyCardData): void {
        if (!this._traitCards) return;
        this._traitCards.removeAllChildren();
        const rows = data.traitDetails?.length
            ? data.traitDetails.map((detail) => ({ title: detail.label, body: detail.detail ?? '' }))
            : data.traits.map((trait) => ({ title: trait, body: '' }));

        for (const [index, row] of rows.entries()) {
            this._appendDetailRow(this._traitCards, `Trait_${index}`, row.title, row.body, DETAIL_TRAIT_COLOR);
        }
        relayoutIgnoringPlates(this._traitCards.getComponent(Layout));
    }

    private _fillAbilityCards(data: TallyCardData): void {
        if (!this._abilityCards) return;
        this._abilityCards.removeAllChildren();
        const rows = data.abilityDetails?.length
            ? data.abilityDetails.map((detail) => ({ title: detail.name, body: detail.detail ?? '' }))
            : data.abilities.map((ability) => ({ title: ability, body: '' }));

        for (const [index, row] of rows.entries()) {
            this._appendDetailRow(this._abilityCards, `Ability_${index}`, row.title, row.body, DETAIL_ABILITY_COLOR);
        }
        relayoutIgnoringPlates(this._abilityCards.getComponent(Layout));
    }

    private _appendDetailRow(
        container: Node,
        nodeName: string,
        title: string,
        body: string,
        titleColor: Color,
    ): void {
        const parentTransform = container.getComponent(UITransform);
        const width = Math.max((parentTransform?.width ?? 320) - 8, 220);
        const rowHeight = body ? 42 : 22;

        const row = new Node(nodeName);
        row.parent = container;
        const rowTransform = row.addComponent(UITransform);
        rowTransform.setContentSize(width, rowHeight);

        const rowLayout = row.addComponent(Layout);
        rowLayout.type = Layout.Type.VERTICAL;
        rowLayout.spacingY = body ? 2 : 0;
        rowLayout.resizeMode = Layout.ResizeMode.CONTAINER;

        this._appendRowLabel(row, `${nodeName}_Title`, title, titleColor, 13, 18, true);
        if (body) {
            this._appendRowLabel(row, `${nodeName}_Body`, body, DETAIL_BODY_COLOR, 12, 17, false);
        }
        relayoutIgnoringPlates(rowLayout);
    }

    private _appendRowLabel(
        parent: Node,
        nodeName: string,
        text: string,
        color: Color,
        fontSize: number,
        lineHeight: number,
        isBold: boolean,
    ): void {
        const labelNode = new Node(nodeName);
        labelNode.parent = parent;
        const transform = labelNode.addComponent(UITransform);
        transform.setContentSize(Math.max((parent.getComponent(UITransform)?.width ?? 320) - 6, 210), lineHeight + 2);
        const label = labelNode.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = lineHeight;
        label.color = color;
        label.isBold = isBold;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.CLAMP;
    }

    private _applyTypeIcon(data: TallyCardData): void {
        if (!this._typeIcon) return;
        TroopTypeBadge.mount(this._typeIcon.node).setType(data.unitType);
    }

    private async _applyArt(data: TallyCardData): Promise<void> {
        if (!this._artImage) return;
        const spriteFrame = await this._loadSpriteFrameWithFallback(
            this._buildArtCandidates(data),
            TALLY_CARD_ART_FALLBACK_PATH,
            { preferTextureFallback: true },
        );
        if (!this.isValid) return;
        if (!spriteFrame) {
            this._artImage.node.active = false;
            return;
        }

        this._artImage.spriteFrame = spriteFrame;
        this._artImage.color = WHITE;
        this._artImage.node.active = true;
    }

    private _buildArtCandidates(data: TallyCardData): string[] {
        const normalizedType = this._normalizeKey(data.unitType);
        return this._uniquePaths([
            data.artResource,
            normalizedType ? `sprites/battle/tally_card_art_${normalizedType}_${data.rarity}` : null,
            normalizedType ? `sprites/battle/tally_card_art_${normalizedType}` : null,
        ]);
    }

    private async _loadSpriteFrameWithFallback(
        preferredPaths: string[],
        fallbackPath: string,
        preferredLoadOptions?: { preferTextureFallback?: boolean },
    ): Promise<SpriteFrame | null> {
        for (const path of preferredPaths) {
            const spriteFrame = await services().resource.loadSpriteFrame(path, preferredLoadOptions).catch(() => null);
            if (spriteFrame) {
                return spriteFrame;
            }
        }

        return services().resource.loadSpriteFrame(fallbackPath).catch(() => null);
    }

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
