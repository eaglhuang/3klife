// @spec-source → 學府橫拿「提示商店」與「清談手牌」版面（派工 1226-e；示意圖 橫拿商店手牌-1226）
/**
 * AcademyWideOverlayLayout — 修業頁橫拿的兩個覆蓋面板（純 TS，不依賴 cc）。
 *
 * 邏輯高 375、返回類的鈕在左下。能按的鈕與牌套共用白瓷材質（MaterialPlate porcelain），只看的資訊用半透明淡色底。
 * 商店沒有主鈕；手牌的主鈕「出牌」在右下。
 * 資料與動作字串沿用直拿版（shopbuy:<i>、shop:<節點>、card:<i>、debate、skip、decline、leave），只管排版。
 */
import { uxTextWidth, type UxButton, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type SessionShopInput, type SessionTextLookup } from './AcademySessionPageModel';
import { sessionClip } from './AcademySessionLayout';
import { academyFitLine, academyWideFrame } from './AcademyWidePageLayout';
import { BUTTON, CONFIRM_RED, CONFIRM_TINT, MAIN_GLAZE, PILL, SKIN, flat, glyph, type GlyphName } from './AcademyMobileSkin';
import { rectOf, type AcademyMobileScreen, type MobileArt, type MobileRegion } from './AcademyMobileLayout';
import { WIDE_INFO, WIDE_WHITE, wideLine, wideParagraph } from './AcademyWideSessionLayout';
import type { AcademyMobileData, AcademyStatKey } from './AcademyMobileTypes';

const TAP = 50;
const SMALL = 14;
const FONT = 16;
const GAP = 8;
const EDGE = 8;
const TOP = 4;
/** 商店左欄寬（標題、分頁、返回） */
const SHOP_LEFT_W = 208;
const BUY_W = 96;
/** 手牌一張的最大寬；固定按 5 張分，張數少時置中 */
const CARD_MAX_W = 150;
const CARD_SLOTS = 5;
/** 出牌要選的張數上限（手牌不足時全選，與引擎同） */
const DEBATE_PICK = 3;
const KINDS: Readonly<Record<string, { icon: GlyphName; key: string; name: string; color: string }>> = {
    SKY: { icon: 'sky', key: 'card_sky', name: '天時', color: '#c8922a' },
    EARTH: { icon: 'earth', key: 'card_earth', name: '地利', color: '#14806a' },
    PEOPLE: { icon: 'people', key: 'card_people', name: '人和', color: '#1f6f8e' },
};
/** 扣點跳動：amount 扣掉的點數，t 0～1 */
export interface AcademyShopSpend { amount: number; t: number }

type Paint = NonNullable<UxButton['paint']>;
const CARD_PAINT: Paint = { ...WIDE_WHITE, radius: 32 };

interface Canvas {
    out: UxItem[];
    regions: MobileRegion[];
    button(name: string, action: string, label: string, r: UxRect, o?: { paint?: Paint; material?: UxButton['material']; materialTint?: UxButton['materialTint']; disabled?: boolean; size?: number; sub?: string }): void;
}

function canvas(): Canvas {
    const out: UxItem[] = [];
    const regions: MobileRegion[] = [];
    return {
        out, regions,
        button(name, action, label, r, o = {}) {
            const size = academyFitLine(label, o.size ?? FONT, r.w - 12, SMALL);
            out.push({
                k: 'button', name, action, style: 'row', material: o.material ?? (r.w > 110 ? 'sub' : 'capsule'), paint: o.paint ?? WIDE_WHITE, offPaint: { ...BUTTON.off, radius: o.paint?.radius ?? PILL },
                label: sessionClip(label, size, r.w - 12), size, disabled: o.disabled,
                ...(o.materialTint ? { materialTint: o.materialTint } : {}),
                ...(o.sub ? { sub: sessionClip(o.sub, SMALL, r.w - 12), subSize: SMALL } : {}), ...r,
            });
            regions.push({ name, rect: r });
        },
    };
}

/** 選中的分頁、已選的牌：白瓷上加一條金線 */
function chosenBar(out: UxItem[], r: UxRect, y: number): void {
    out.push({ k: 'box', style: 'paper', paint: flat('#c8922a'), ...rectOf(r.x + r.w * 0.2, y, r.w * 0.6, 5) });
}

function shopItems(c: Canvas, shop: SessionShopInput, safe: UxRect, backLabel: string, spend?: AcademyShopSpend): void {
    const { out } = c;
    const lx = safe.x + EDGE;
    const rx = lx + SHOP_LEFT_W + GAP;
    const rw = safe.x + safe.w - EDGE - rx;
    const top = safe.y + TOP;
    const footY = safe.y + safe.h - TOP - TAP;

    // 左欄：標題、點數、季折扣；三顆分頁；左下返回
    const tabGap = 4;
    const tabsH = shop.tabs.length * (TAP + tabGap);
    const head = rectOf(lx, top, SHOP_LEFT_W, footY - GAP - tabsH - top);
    out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...head });
    wideLine(out, shop.title, 18, rectOf(head.x + 10, head.y + 6, head.w - 20, 24), SKIN.ink, 'left');
    // 扣點時點數字放大再縮回，旁邊紅字「-N」往上跳
    const bounce = spend ? Math.sin(Math.PI * Math.min(1, spend.t * 2)) : 0;
    const balanceW = spend ? head.w - 72 : head.w - 20;
    wideLine(out, shop.balance, FONT + Math.round(bounce * 6), rectOf(head.x + 10, head.y + 28, balanceW, 30), SKIN.goldDeep, 'left');
    if (spend) wideLine(out, `-${spend.amount}`, 20 + Math.round(bounce * 6), rectOf(head.x + head.w - 62, head.y + 30 - Math.round(spend.t * 14), 54, 32), '#c0362c', 'right');
    wideParagraph(out, shop.seasonLine, rectOf(head.x + 10, head.y + 60, head.w - 20, head.h - 64), SMALL);
    shop.tabs.forEach((t, i) => {
        const r = rectOf(lx, head.y + head.h + tabGap + i * (TAP + tabGap), SHOP_LEFT_W, TAP);
        c.button(`WideShopTab${i}`, t.action, t.label, r);
        if (t.on) chosenBar(out, r, r.y + r.h - 8);
    });
    c.button('WideShopBack', shop.close.action, `‹ ${backLabel}`, rectOf(lx, footY, 120, TAP));

    // 右欄：一頁 5 列要全放得下
    const rowGap = 3;
    const rowH = Math.min(62, (footY - 6 - top - rowGap * 4) / 5);
    if (shop.rows.length === 0 && shop.empty) {
        const r = rectOf(rx, top, rw, 80);
        out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...r });
        wideLine(out, shop.empty, FONT, rectOf(r.x + 12, r.y + 29, r.w - 24, 22));
    }
    shop.rows.forEach((row, i) => {
        const r = rectOf(rx, top + i * (rowH + rowGap), rw, rowH);
        out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...r });
        const buy = row.actionLabel !== '';
        const textW = r.w - 24 - (buy ? BUY_W + 8 : 0);
        const lineY = r.y + (rowH - 44) / 2;
        const nameW = Math.min(textW * 0.55, Math.ceil(uxTextWidth(row.name, FONT)) + 4);
        wideLine(out, row.name, FONT, rectOf(r.x + 12, lineY, nameW, 22), SKIN.ink, 'left');
        const priceX = r.x + 12 + nameW + 12;
        const price = [row.price, row.orig].filter(Boolean).join('　');
        wideLine(out, price, FONT, rectOf(priceX, lineY, r.x + 12 + textW - priceX, 22), SKIN.goldDeep, 'left');
        wideLine(out, [row.reason, row.note].filter(Boolean).join('　'), FONT, rectOf(r.x + 12, lineY + 22, textW, 22), SKIN.dim, 'left');
        if (buy) c.button(`WideShopBuy${i}`, `shopbuy:${i}`, row.actionLabel, rectOf(r.x + r.w - 6 - BUY_W, r.y + (rowH - TAP) / 2, BUY_W, TAP), { disabled: !row.actionEnabled });
    });

    // 右下：翻頁列（離開只有左下的返回）
    const pageW = 96;
    const nextX = rx + rw - pageW;
    c.button('WideShopPrev', shop.prev.action, shop.prev.label, rectOf(rx, footY, pageW, TAP), { disabled: !shop.prev.enabled });
    c.button('WideShopNext', shop.next.action, shop.next.label, rectOf(nextX, footY, pageW, TAP), { disabled: !shop.next.enabled });
    const info = rectOf(rx + pageW + GAP, footY + 12, nextX - GAP - (rx + pageW + GAP), 26);
    out.push({ k: 'box', style: 'badge', paint: flat(SKIN.panel), ...info });
    wideLine(out, shop.pageInfo, FONT, rectOf(info.x + 4, info.y + 3, info.w - 8, 20));
}

type Translate = (key: string, fallback: string, ...args: (string | number)[]) => string;

function handItems(c: Canvas, panel: NonNullable<AcademySessionExtra['panel']>, safe: UxRect, T: Translate): void {
    const { out } = c;
    const x = safe.x + EDGE;
    const w = safe.w - EDGE * 2;
    const footY = safe.y + safe.h - TOP - TAP;
    const head = rectOf(x, safe.y + TOP, w, 56);
    out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...head });
    wideParagraph(out, [panel.title, panel.body].filter(Boolean).join('\n'), rectOf(head.x + 14, head.y + 5, head.w - 28, head.h - 10), 18);

    // 手牌橫排
    const cards = panel.cards ?? [];
    const cardW = Math.min(CARD_MAX_W, (w - GAP * (CARD_SLOTS - 1)) / CARD_SLOTS);
    const rowW = cards.length * cardW + (cards.length - 1) * GAP;
    const cardY = head.y + head.h + GAP;
    const cardH = footY - GAP - cardY;
    cards.forEach((card, i) => {
        // 手牌文字是「名稱\n★ 辯力 N」兩行
        const [name, ...rest] = card.label.split('\n');
        const r = rectOf(x + (w - rowW) / 2 + i * (cardW + GAP), cardY, cardW, cardH);
        const picked = card.picked ?? card.label.startsWith('✔');
        // 牌面：上段牌名與辯力，下段類型圖示；整張是一顆鈕
        c.button(`WideCard${i}`, card.action, '', r, { paint: CARD_PAINT, material: 'panel', disabled: !card.enabled });
        const tint = card.enabled ? SKIN.ink : SKIN.offText;
        wideLine(out, name, 18, rectOf(r.x + 6, r.y + 22, r.w - 12, 26), tint);
        wideLine(out, rest.join(' '), FONT, rectOf(r.x + 6, r.y + 54, r.w - 12, 22), card.enabled ? SKIN.goldDeep : SKIN.offText);
        const kind = KINDS[card.kind ?? ''];
        if (kind) {
            const size = Math.min(64, r.h - 130);
            out.push(...glyph(kind.icon, rectOf(r.x + (r.w - size) / 2, r.y + 88, size, size), card.enabled ? kind.color : SKIN.offText, 0.08));
            wideLine(out, T(kind.key, kind.name), FONT, rectOf(r.x + 6, r.y + 94 + size, r.w - 12, 22), tint);
        }
        if (picked) chosenBar(out, r, r.y + 10);
    });

    // 左下暫離（略過清談要按它自己的鈕），右下起排面板鈕，第一顆是主鈕
    c.button('WideLeave', 'leave', `‹ ${T('wide_leave', '暫離')}`, rectOf(x, footY, 132, TAP), { sub: T('wide_leave_sub', '進度保留') });
    const picked = cards.filter((x0) => x0.picked ?? x0.label.startsWith('✔')).length;
    const need = Math.min(DEBATE_PICK, cards.length);
    let right = x + w;
    panel.buttons.forEach((b, i) => {
        const bw = i === 0 ? 200 : 120;
        right -= bw;
        c.button(`WidePanel${i}`, b.action, b.label, rectOf(right, footY, bw, TAP), {
            paint: b.confirming ? CONFIRM_RED : i === 0 ? MAIN_GLAZE : undefined, material: b.confirming ? 'sub' : i === 0 ? 'main' : undefined,
            materialTint: b.confirming ? CONFIRM_TINT : undefined, disabled: !b.enabled, size: i === 0 ? 18 : FONT,
            sub: b.action === 'debate' ? T('hand_picked', '已選 {0}/{1}', picked, need) : undefined,
        });
        right -= GAP;
    });
}

/**
 * 橫拿的商店／手牌整頁；目前沒有這兩種面板（或外出結果、選單蓋在上面）時回 null。
 * 手牌是否已選：控制器只在文字前加「✔ 」，沒有帶 picked 旗標時照文字判斷。
 * spend：剛扣點時的跳動狀態。
 */
export function academyWideOverlayScreen(
    width: number, height: number, insets: UxInsets, ex: AcademySessionExtra, mobile: AcademyMobileData,
    opts: { art: MobileArt; lookup: SessionTextLookup; spend?: AcademyShopSpend },
): AcademyMobileScreen | null {
    if (ex.outingResult) return null;
    const hand = !ex.shop && !ex.menu && (ex.panel?.cards?.length ?? 0) > 0 ? ex.panel : null;
    if (!ex.shop && !hand) return null;
    const f = academyWideFrame(width, height, insets);
    const T: Translate = (key, fallback, ...args) => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback, ...args);
    const c = canvas();

    // 底圖：同橫拿修業主畫面（所選課程的場景鋪薄霧）
    const stat = (ex.courses.find((x) => x.selected)?.stat ?? 'str') as AcademyStatKey;
    const scenes = opts.art.sceneOf(stat);
    c.out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    c.out.push({ k: 'image', path: scenes[0] ?? '', alts: scenes.slice(1), bright: 1, x: 0, y: 0, w: f.w, h: f.h });
    c.out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    if (ex.shop) shopItems(c, ex.shop, f.safe, T('back', '返回'), opts.spend);
    else if (hand) handItems(c, hand, f.safe, T);
    return { frame: f, items: c.out, fx: [], regions: c.regions };
}
