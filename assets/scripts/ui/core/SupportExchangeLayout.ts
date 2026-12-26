/**
 * SupportExchangeLayout — 教官兌換頁的版面（版面層，不依賴 cc）。數值在 ui-spec/layouts/support-exchange-main.json，單位 CSS px。
 * 座標：total、scroll 以內容區中心為原點；卡片以捲動內容的上緣中央為原點（y 往下為負）；卡內元件以卡片中心為原點。
 */
import spec from '../../../resources/ui-spec/layouts/support-exchange-main.json';

export interface ExchangeBox { x: number; y: number; w: number; h: number }

export interface SupportExchangeCardLayout {
    box: ExchangeBox;
    art: ExchangeBox;
    name: ExchangeBox;
    rarity: ExchangeBox;
    cost: ExchangeBox;
    button: ExchangeBox;
}

export interface SupportExchangePageLayout {
    total: ExchangeBox;
    scroll: ExchangeBox;
    contentHeight: number;
    columns: number;
    cards: SupportExchangeCardLayout[];
    font: { title: number; total: number; name: number; rarity: number; cost: number };
    cardMaterial: string;
}

/** width／height：內容區大小；landscape 由整個畫面決定（內容區在直版也可能偏寬） */
export function supportExchangeLayout(width: number, height: number, count: number, landscape: boolean): SupportExchangePageLayout {
    const m = spec.metrics;
    const columns = landscape ? m.columnsLandscape : m.columnsPortrait;
    const cardW = (width - m.gap * (columns - 1)) / columns;
    const cardH = m.cardPadding * 2 + m.artSize + m.nameHeight + m.rarityHeight + m.costHeight + m.buttonHeight + m.rowGap * 4;
    const scrollH = Math.max(0, height - m.totalHeight - m.gap);
    const rows = Math.ceil(count / columns);
    const inner = cardW - m.cardPadding * 2;
    const top = cardH / 2 - m.cardPadding;
    const art = { x: 0, y: top - m.artSize / 2, w: m.artSize, h: m.artSize };
    const name = { x: 0, y: art.y - m.artSize / 2 - m.rowGap - m.nameHeight / 2, w: inner, h: m.nameHeight };
    const rarity = { x: 0, y: name.y - m.nameHeight / 2 - m.rowGap - m.rarityHeight / 2, w: inner, h: m.rarityHeight };
    const cost = { x: 0, y: rarity.y - m.rarityHeight / 2 - m.rowGap - m.costHeight / 2, w: inner, h: m.costHeight };
    const button = { x: 0, y: -cardH / 2 + m.cardPadding + m.buttonHeight / 2, w: inner, h: m.buttonHeight };
    const cards: SupportExchangeCardLayout[] = [];
    for (let i = 0; i < count; i++) {
        const col = i % columns;
        const row = Math.floor(i / columns);
        cards.push({
            box: { x: -width / 2 + cardW / 2 + col * (cardW + m.gap), y: -(cardH / 2 + row * (cardH + m.gap)), w: cardW, h: cardH },
            art, name, rarity, cost, button,
        });
    }
    return {
        total: { x: width / 2 - Math.min(width, m.totalWidth) / 2, y: height / 2 - m.totalHeight / 2, w: Math.min(width, m.totalWidth), h: m.totalHeight },
        scroll: { x: 0, y: -height / 2 + scrollH / 2, w: width, h: scrollH },
        contentHeight: rows > 0 ? rows * cardH + (rows - 1) * m.gap : 0,
        columns,
        cards,
        font: m.font,
        cardMaterial: m.cardMaterial,
    };
}
