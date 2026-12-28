// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）；直屏虎符詳情
/**
 * TallyDetailPortraitPage — the single portrait detail page shared by every tally and spirit card entry.
 * The lore stays behind its own button; ✕ (top right) closes the lore first, then the page.
 */
import { BlockInputEvents, Color, Label, Node, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import type { SpiritCard } from '../../core/models/SpiritCard';
import type { TallyCardData } from '../../shared/TallyCardContract';
import type { SpiritCardDetailLookup } from '../core/SpiritCardDetailTexts';
import { mirrorArtCandidates } from '../core/UIBloodlineMirrorArt';
import { paintPortraitBackdrop, paintPortraitBox, portraitSafeInsets, showContainedArt } from '../core/PortraitPageKit';
import { dressPremiumPlate } from '../core/PremiumPageSkin';
import {
    DETAIL_LINE_HEIGHT, DETAIL_MIN_FONT, DETAIL_TEXT_INSET, layoutTallyDetail, spiritDetailContent, tallyDetailContent,
    type DetailBox, type DetailHeadings, type DetailLore, type TallyDetailContent,
} from '../core/TallyDetailPortraitModel';

const WHITE = new Color(255, 255, 255, 255);
const GOLD = new Color(255, 232, 166, 255);
const SOFT = new Color(206, 220, 250, 255);
const ART_FALLBACK = 'ui/tiger-tally/card-art/troops/spriteFrame';

export interface DetailPageOptions {
    /** Art resource paths, best first. */
    art: readonly string[];
    /** Extra lines shown over the art; may resolve after the page is up. */
    note?: Promise<string>;
    /** Rarity medal at the bottom right of the art. */
    medal?: string;
}

export function detailBox(parent: Node, name: string, cell: DetailBox): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(cell.width, cell.height);
    node.setPosition(cell.x, cell.y, 0);
    parent.addChild(node);
    return node;
}

function text(parent: Node, value: string, cell: DetailBox, size: number, color: Color = WHITE, left = false): Label {
    const label = detailBox(parent, 'Text', cell).addComponent(Label);
    label.fontSize = Math.max(DETAIL_MIN_FONT, size);
    label.lineHeight = Math.max(DETAIL_LINE_HEIGHT, Math.ceil(label.fontSize * 1.2));
    label.color = color;
    label.isBold = true;
    label.horizontalAlign = left ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
    label.string = value;
    return label;
}

export function detailHeadings(): DetailHeadings {
    const t = (key: string, zhTW: string): string => services().i18n.tr(key, zhTW);
    return {
        traits: t('battle.unit_info.traits', '兵種特性'),
        abilities: t('battle.unit_info.special', '特殊能力'),
        summary: t('ui.tally.detail.summary', '摘要・來源'),
    };
}

export class TallyDetailPortraitPage {
    private readonly _root: Node;
    private _lore: Node | null = null;
    /** 整頁的借用範圍：立繪借用都掛在這裡，close() 一次還清 */
    private readonly _res: ResourceScope = services().resource.scope('TallyDetailPortrait');
    private _artHost: Node | null = null;
    private _artLease: Lease<SpriteFrame> | null = null;

    constructor(parent: Node, size: { width: number; height: number }, content: TallyDetailContent,
        options: DetailPageOptions, private readonly _onClosed: () => void) {
        const safe = portraitSafeInsets();
        const layout = layoutTallyDetail({
            width: size.width, height: size.height, safeTop: safe.top, safeBottom: safe.bottom,
            hasStats: content.stats.length > 0, hasButton: content.lore !== null, sections: content.sections,
        });
        this._root = detailBox(parent, 'TallyDetailPortrait', { x: 0, y: 0, width: size.width, height: size.height });
        this._root.addComponent(BlockInputEvents);
        paintPortraitBackdrop(this._root);

        const headWidth = size.width - 380;
        text(this._root, content.title, { x: 0, y: layout.titleY, width: headWidth, height: 120 }, 80, GOLD);
        text(this._root, content.sub, { x: 0, y: layout.subY, width: size.width - 80, height: 70 }, 44, SOFT);

        const artBox = detailBox(this._root, 'ArtBox', layout.art);
        paintPortraitBox(artBox);
        this._artHost = detailBox(artBox, 'Art', { x: 0, y: 0, width: layout.art.width - 24, height: layout.art.height - 24 });
        void this._loadArt(this._artHost, options.art);
        if (options.medal) {
            const medal = detailBox(artBox, 'Medal', { x: layout.art.width / 2 - 100, y: -layout.art.height / 2 + 90, width: 160, height: 120 });
            paintPortraitBox(medal);
            text(medal, options.medal, { x: 0, y: 0, width: 150, height: 90 }, 52, GOLD);
        }
        void options.note?.then((note) => this._showNote(artBox, layout.art, note));

        if (layout.stats) {
            const step = layout.stats.width / content.stats.length;
            const y = layout.stats.y;
            content.stats.forEach((stat, i) => {
                const chip = detailBox(this._root, `Stat${i}`, {
                    x: layout.stats!.x - layout.stats!.width / 2 + step * (i + 0.5), y, width: step - 12, height: layout.stats!.height,
                });
                paintPortraitBox(chip);
                text(chip, stat.icon, { x: 0, y: 34, width: step - 24, height: 60 }, 46, SOFT);
                text(chip, stat.value, { x: 0, y: -34, width: step - 24, height: 64 }, 52);
            });
        }

        content.sections.forEach((section, i) => {
            const cell = layout.sections[i];
            const node = detailBox(this._root, `Section${i}`, cell);
            paintPortraitBox(node);
            const width = cell.width - DETAIL_TEXT_INSET;
            text(node, section.title, { x: 0, y: cell.height / 2 - 42, width, height: 56 }, 44, GOLD, true);
            text(node, section.lines.join('\n'), { x: 0, y: -30, width, height: cell.height - 80 }, DETAIL_MIN_FONT, WHITE, true);
        });

        const lore = content.lore;
        if (lore && layout.button) {
            const button = detailBox(this._root, 'BtnLore', layout.button);
            text(button, services().i18n.tr('ui.tally.detail.lore_button', '典故'), { x: 0, y: 0, width: 300, height: 90 }, 52);
            button.on(Node.EventType.TOUCH_END, () => this._showLore(lore, size), this);
            void dressPremiumPlate(button, 'primary');
        }

        const close = detailBox(this._root, 'BtnBack', layout.close);
        text(close, '✕', { x: 0, y: 0, width: 132, height: 100 }, 64);
        close.on(Node.EventType.TOUCH_END, () => this._back(), this);
        void dressPremiumPlate(close, 'secondary');
    }

    get isOpen(): boolean { return this._root.isValid; }

    close(): void {
        this._releaseArt();
        if (!this._root.isValid) return;
        this._root.destroy();
        this._onClosed();
    }

    /** 先把立繪從畫面上拿掉，再還借用（範圍一關，之後才到的載入會自動歸還） */
    private _releaseArt(): void {
        if (this._artHost && this._artHost.isValid !== false) showContainedArt(this._artHost, null);
        this._artLease?.release();
        this._artLease = null;
        this._res.dispose();
    }

    private async _loadArt(host: Node, paths: readonly string[]): Promise<void> {
        let lease: Lease<SpriteFrame> | null = null;
        for (const path of paths) {
            lease = await this._res.load<SpriteFrame>(path, 'sprite', { preferTexture: true }).catch(() => null);
            if (lease) break;
        }
        lease ??= await this._res.load<SpriteFrame>(ART_FALLBACK, 'sprite').catch(() => null);
        // 晚到的圖：範圍已關或節點已銷毀，就把這次借的還掉，不寫入
        if (this._res.disposed || host.isValid === false) {
            lease?.release();
            return;
        }
        this._artLease?.release();
        this._artLease = lease;
        showContainedArt(host, lease?.asset ?? null);
    }

    private _back(): void {
        if (!this._lore) {
            this.close();
            return;
        }
        this._lore.destroy();
        this._lore = null;
    }

    private _showNote(artBox: Node, art: DetailBox, note: string): void {
        if (!note || !artBox.isValid) return;
        const lines = note.split('\n').length;
        const cell = {
            x: -art.width / 2 + 180, y: -art.height / 2 + 24 + lines * DETAIL_LINE_HEIGHT / 2,
            width: 330, height: lines * DETAIL_LINE_HEIGHT + 24,
        };
        const node = detailBox(artBox, 'Note', cell);
        paintPortraitBox(node);
        text(node, note, { x: 0, y: 0, width: cell.width - 24, height: cell.height - 8 }, DETAIL_MIN_FONT, WHITE, true);
    }

    /** Lore overlay sits under the ✕ so that one button leads back. */
    private _showLore(lore: DetailLore, size: { width: number; height: number }): void {
        if (this._lore) return;
        const panel = detailBox(this._root, 'Lore', { x: 0, y: 0, width: size.width, height: size.height });
        panel.addComponent(BlockInputEvents);
        paintPortraitBackdrop(panel);
        const width = size.width - 120;
        const top = size.height / 2 - portraitSafeInsets().top;
        text(panel, lore.title, { x: 0, y: top - 100, width: size.width - 380, height: 120 }, 64, GOLD);
        text(panel, lore.summary, { x: 0, y: top - 340, width, height: 200 }, 44, SOFT);
        const bodyHeight = Math.min(900, size.height / 2 + top - 510);
        text(panel, lore.body, { x: 0, y: top - 470 - bodyHeight / 2, width, height: bodyHeight }, 42);
        this._root.children.find((c) => c.name === 'BtnBack')?.setSiblingIndex(this._root.children.length - 1);
        this._lore = panel;
    }
}

/** Opens the tally detail; the data is the one the landscape drawer shows. */
export function openTallyDetailPortrait(parent: Node, size: { width: number; height: number }, data: TallyCardData,
    note: Promise<string> | undefined, onClosed: () => void): TallyDetailPortraitPage {
    return new TallyDetailPortraitPage(parent, size, tallyDetailContent(data, detailHeadings()),
        { art: data.artResource ? [data.artResource] : [], note }, onClosed);
}

/**
 * Opens the spirit card detail. The infuse button is not drawn: no click handler exists for it yet.
 */
export function openSpiritDetailPortrait(parent: Node, size: { width: number; height: number }, card: SpiritCard,
    tally: TallyCardData | null, lookup: SpiritCardDetailLookup, onClosed: () => void): TallyDetailPortraitPage {
    const noTally = services().i18n.tr('ui.spirit_card.no_tally', '此英靈尚未留下虎符');
    const content = spiritDetailContent(card, tally, detailHeadings(), noTally, lookup);
    return new TallyDetailPortraitPage(parent, size, content,
        { art: mirrorArtCandidates(card.uid), note: Promise.resolve(content.note), medal: content.medal }, onClosed);
}
