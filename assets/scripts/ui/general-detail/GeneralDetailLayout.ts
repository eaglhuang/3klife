// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情新畫面（PROG-2-12426）
/**
 * GeneralDetailLayout — 武將詳情的排版。純邏輯，不依賴 cc。
 *
 * 座標用設計單位：橫式以 1920×886、直式以 780×1688 為準，再由 scale 放大縮小。原點在左上角、y 往下。
 * 橫式立繪在左、內容在右；直式立繪在上、內容在下。螢幕比設計高時只拉高內容格。
 *
 * Unity 對照：RectTransform 的排版表。
 */
import { estimateTextWidth } from '../core/PremiumKitLogic';
import type { PickerRect } from '../core/GeneralPickerLayout';

export interface GeneralDetailLayout {
    portrait: boolean;
    scale: number;
    w: number;
    h: number;
    bar: PickerRect;
    back: PickerRect;
    title: PickerRect;
    sub: PickerRect;
    /** 背景圖看得到的範圍 */
    art: PickerRect;
    /** 立繪的正方形，會超出畫面下緣，由內容區或螢幕邊蓋掉 */
    figure: PickerRect;
    nth: PickerRect;
    /** 稀有度、將階兩個小牌 */
    tags: [PickerRect, PickerRect];
    /** 將階下面：忠誠偏低的小籤 */
    loyaltyTag: PickerRect;
    prev: PickerRect;
    next: PickerRect;
    /** 直式內容區的底板 */
    sheet: PickerRect | null;
    tabs: PickerRect[];
    /** 有分頁列時的內容格 */
    panel: PickerRect;
    /** 升星、星階兩頁沒有分頁列，內容格高一點 */
    tall: PickerRect;
    more: PickerRect;
    main: PickerRect;
    /** 只有一顆按鈕時用整列 */
    wide: PickerRect;
}

export const GENERAL_DETAIL_TAB_COUNT = 5;
/** 每頁放幾格：戰法、奧義各 2，生活技能與關係各 4 */
export const MOVES_PER_PAGE = 2;
export const CARDS_PER_PAGE = 4;

function row(x: number, w: number, count: number, y: number, h: number, gap: number): PickerRect[] {
    const each = (w - gap * (count - 1)) / count;
    return Array.from({ length: count }, (_, i) => ({ x: x + i * (each + gap), y, w: each, h }));
}

export function generalDetailLayout(screenW: number, screenH: number): GeneralDetailLayout {
    const portrait = screenH > screenW;
    const scale = portrait ? Math.min(screenW / 780, screenH / 1688) : Math.min(screenW / 1920, screenH / 886);
    const w = screenW / scale;
    const h = screenH / scale;
    if (portrait) {
        const x = 20;
        const inner = w - 40;
        const footY = h - 132;
        const bottom = footY - 18;
        return {
            portrait, scale, w, h,
            bar: { x: 0, y: 0, w, h: 110 },
            back: { x: w - 196, y: 12, w: 176, h: 96 },
            title: { x: 24, y: 14, w: w - 236, h: 48 },
            sub: { x: 24, y: 62, w: w - 236, h: 34 },
            art: { x: 0, y: 110, w, h: 454 },
            figure: { x: w / 2 - 480, y: 124, w: 960, h: 960 },
            nth: { x: 20, y: 130, w: 176, h: 50 },
            tags: [{ x: w - 290, y: 130, w: 270, h: 50 }, { x: w - 290, y: 190, w: 270, h: 50 }],
            loyaltyTag: { x: w - 290, y: 280, w: 200, h: 50 },
            prev: { x: 20, y: 300, w: 92, h: 92 },
            next: { x: w - 112, y: 300, w: 92, h: 92 },
            sheet: { x: 0, y: 564, w, h: h - 564 },
            tabs: row(x, inner, GENERAL_DETAIL_TAB_COUNT, 588, 92, 8),
            panel: { x, y: 694, w: inner, h: bottom - 694 },
            tall: { x, y: 588, w: inner, h: bottom - 588 },
            more: { x, y: footY, w: 192, h: 106 },
            main: { x: x + 210, y: footY, w: inner - 210, h: 106 },
            wide: { x, y: footY, w: inner, h: 106 },
        };
    }
    const x = 730;
    const inner = w - x - 28;
    const footY = h - 128;
    const bottom = footY - 20;
    return {
        portrait, scale, w, h,
        bar: { x: 0, y: 0, w, h: 118 },
        back: { x: 28, y: 8, w: 180, h: 100 },
        title: { x: 236, y: 12, w: w - 264, h: 58 },
        sub: { x: 236, y: 70, w: w - 264, h: 38 },
        art: { x: 0, y: 118, w, h: h - 118 },
        figure: { x: -150, y: 128, w: 1010, h: 1010 },
        nth: { x: 28, y: 142, w: 190, h: 50 },
        tags: [{ x: 28, y: 204, w: 270, h: 50 }, { x: 28, y: 266, w: 270, h: 50 }],
        loyaltyTag: { x: 28, y: 342, w: 200, h: 50 },
        prev: { x: 28, y: 420, w: 100, h: 100 },
        next: { x: 600, y: 420, w: 100, h: 100 },
        sheet: null,
        tabs: row(x, inner, GENERAL_DETAIL_TAB_COUNT + 1, 139, 105, 12),
        panel: { x, y: 260, w: inner, h: bottom - 260 },
        tall: { x, y: 142, w: inner, h: bottom - 142 },
        more: { x, y: footY, w: 240, h: 104 },
        main: { x: x + 260, y: footY, w: inner - 260, h: 104 },
        wide: { x, y: footY, w: inner, h: 104 },
    };
}

/** 內容格扣掉左右留白 */
const inside = (L: GeneralDetailLayout): { x: number; w: number } => {
    const side = L.portrait ? 28 : 36;
    return { x: L.panel.x + side, w: L.panel.w - side * 2 };
};
/** 橫式兩欄、直式一欄，由左到右再往下排 */
function grid(L: GeneralDetailLayout, y: number, h: number, gap: number): PickerRect[] {
    const { x, w } = inside(L);
    const cols = L.portrait ? 1 : 2;
    const each = (w - 16 * (cols - 1)) / cols;
    return Array.from({ length: CARDS_PER_PAGE }, (_, i) => ({ x: x + (i % cols) * (each + 16), y: y + Math.floor(i / cols) * (h + gap), w: each, h }));
}

export interface StatsRects { stats: PickerRect[]; troops: PickerRect }
/** 能力：六項（武力、統率、智力、政治、魅力、運氣）；兩欄三列；最後一行是兵種適性 */
export function statsRects(L: GeneralDetailLayout): StatsRects {
    const { x, w } = inside(L);
    const y = L.panel.y;
    const col = (w - 46) / 2;
    if (L.portrait) {
        return {
            stats: Array.from({ length: 6 }, (_, i) => ({ x: x + (i % 2) * (col + 46), y: y + 36 + Math.floor(i / 2) * 130, w: col, h: 110 })),
            troops: { x, y: y + 36 + 3 * 130 + 20, w, h: 80 },
        };
    }
    return {
        // 橫拿一格 108 高，約 45 css px，手指點得到
        stats: Array.from({ length: 6 }, (_, i) => ({ x: x + (i % 2) * (col + 46), y: y + 20 + Math.floor(i / 2) * 120, w: col, h: 108 })),
        troops: { x, y: y + 386, w, h: 80 },
    };
}

export interface StoryRects { rumorHead: PickerRect; rumor: PickerRect; bitsHead: PickerRect; progress: PickerRect; bits: PickerRect[]; bio: PickerRect }
/** 故事：傳聞、六格小故事、生平（點開看全文） */
export function storyRects(L: GeneralDetailLayout): StoryRects {
    const { x, w } = inside(L);
    const y = L.panel.y;
    const P = L.portrait;
    const col = P ? w : (w - 46) / 2;
    const right = P ? x : x + col + 46;
    const bitsY = P ? y + 280 : y + 18;
    return {
        rumorHead: { x, y: y + 18, w: col, h: 52 },
        rumor: { x, y: y + 76, w: col, h: P ? 190 : 230 },
        bitsHead: { x: right, y: bitsY, w: col * 0.5, h: 52 },
        progress: { x: right + col * 0.5, y: bitsY, w: col * 0.5, h: 52 },
        bits: Array.from({ length: 6 }, (_, i) => ({ x: right, y: bitsY + 60 + i * 58, w: col, h: 58 })),
        bio: { x, y: P ? y + 708 : y + 314, w: col, h: P ? 106 : 148 },
    };
}

/** 舊內容等比放進分頁：寬度撐滿，太高就上下捲 */
export function embedRect(L: GeneralDetailLayout): PickerRect {
    return { x: L.panel.x + 10, y: L.panel.y + 10, w: L.panel.w - 20, h: L.panel.h - 20 };
}

export interface StarUpRects { stars: PickerRect; cards: PickerRect; bar: PickerRect; line: PickerRect; head: PickerRect; steps: PickerRect[]; use: PickerRect }
export function starUpRects(L: GeneralDetailLayout): StarUpRects {
    const { x, w } = inside(L);
    const y = L.tall.y;
    const P = L.portrait;
    const at = (dy: number, h: number): PickerRect => ({ x, y: y + dy, w, h });
    return {
        stars: { x, y: y + (P ? 34 : 24), w: P ? 410 : 330, h: P ? 72 : 62 },
        cards: { x: x + w - 260, y: y + (P ? 34 : 24), w: 260, h: P ? 72 : 62 },
        bar: at(P ? 130 : 100, 26),
        line: at(P ? 170 : 134, P ? 96 : 60),
        head: at(P ? 300 : 216, 52),
        steps: row(x, w, 4, y + (P ? 372 : 276), P ? 156 : 164, 14),
        use: at(P ? 600 : 468, P ? 118 : 104),
    };
}

/** 適性頁版面：兵種／地形／天氣各一區、一列三欄；高度要塞進資料頁的內容區（見 aptitudeHeight） */
export const APT = { cols: 3, head: 36, headGap: 6, row: 42, pitch: 48, blockGap: 10, colGap: 10 } as const;

/** 適性頁需要的總高（px）；最壞情況（兵種 7、地形 5、天氣 6）也要比資料頁內容區矮 */
export function aptitudeHeight(counts: { troops: number; terrain: number; weather: number }): number {
    const lines = (n: number) => Math.max(1, Math.ceil(n / APT.cols));
    const block = (n: number) => APT.head + APT.headGap + lines(n) * APT.pitch + APT.blockGap;
    return block(counts.troops) + block(counts.terrain) + block(counts.weather) + 2 * APT.pitch;
}

/** 一段話剪成放得下的長度，剪掉的收成「…」；全形字算一個字寬，半形算 0.6 */
export function clipText(text: string, width: number, size: number, lines: number): string {
    const room = (Math.floor(width / size) - 1) * lines;
    let used = 0;
    for (let i = 0; i < text.length; i++) {
        used += text.charCodeAt(i) < 0x2000 ? 0.6 : 1;
        if (used > room) return `${text.slice(0, i)}…`;
    }
    return text;
}

/** old 只有直屏有；橫屏底下的「更多」就會開舊的完整詳情 */
export interface InfoRects { subs: PickerRect[]; body: PickerRect; old: PickerRect | null }
/**
 * 資料頁的四個子分頁（血統、適性、生涯、身分）與內容區。
 * 直屏（傳 lifePanel 進來）子分頁在上排，底下有「舊版頁」鈕；橫屏子分頁直排在左邊，內容不用捲動。
 */
export function infoRects(L: GeneralDetailLayout): InfoRects {
    const { x, w } = inside(L);
    const y = L.panel.y;
    if (!L.portrait) {
        const side = 170;
        const left = L.panel.x + 20;
        return {
            subs: [0, 1, 2, 3].map((i) => ({ x: left, y: y + 16 + i * 114, w: side, h: 105 })),
            body: { x: left + side + 28, y: y + 16, w: L.panel.w - side - 78, h: L.panel.h - 32 },
            old: null,
        };
    }
    const subs = row(x, w, 4, y + 22, 72, 10);
    const old: PickerRect = { x, y: y + L.panel.h - 112, w, h: 88 };
    return { subs, body: { x, y: y + 118, w, h: old.y - 16 - (y + 118) }, old };
}

/** 直拿生涯頁：戰績與勝率同一行、勝率條、五項數字、三列（本季、里程碑、退役評價），最下面排行榜鈕 */
export function careerRects(body: PickerRect): { line: PickerRect; rate: PickerRect; bar: PickerRect; stats: PickerRect[]; tail: PickerRect[]; board: PickerRect } {
    const { x, y, w, h } = body;
    const each = (n: number, top: number): PickerRect[] => Array.from({ length: n }, (_, i) => ({ x, y: y + top + i * 50, w, h: 46 }));
    return {
        line: { x, y, w: w * 0.62, h: 44 }, rate: { x: x + w * 0.62, y, w: w * 0.38, h: 44 }, bar: { x, y: y + 52, w, h: 24 },
        stats: each(5, 88), tail: each(3, 346), board: { x, y: y + h - 94, w, h: 94 },
    };
}

export interface StageRects { head: PickerRect; steps: PickerRect[]; needHead: PickerRect; needs: PickerRect[]; note: PickerRect }
export function stageRects(L: GeneralDetailLayout): StageRects {
    const { x, w } = inside(L);
    const y = L.tall.y;
    const P = L.portrait;
    const at = (dy: number, h: number): PickerRect => ({ x, y: y + dy, w, h });
    return {
        head: at(P ? 20 : 18, 56),
        steps: row(x, w, 5, y + (P ? 88 : 86), P ? 124 : 132, 12),
        needHead: at(P ? 290 : 258, 56),
        needs: [0, 1, 2].map((i) => at((P ? 358 : 322) + i * 58, 58)),
        note: at(P ? 560 : 520, 52),
    };
}

/** 技能分頁上方「戰法／生活技能」兩顆 */
export function skillSwitchRects(L: GeneralDetailLayout): PickerRect[] {
    const { x, w } = inside(L);
    return row(x, w, 2, L.panel.y + (L.portrait ? 22 : 18), L.portrait ? 88 : 96, 14);
}

export interface MoveColumn { head: PickerRect; pager: PickerRect; cells: PickerRect[] }
export function moveColumns(L: GeneralDetailLayout): { tactics: MoveColumn; ultimates: MoveColumn } {
    const { x, w } = inside(L);
    const cellH = L.portrait ? 112 : 116;
    const column = (cx: number, cw: number, y: number): MoveColumn => ({
        head: { x: cx, y, w: cw - 220, h: 52 },
        pager: { x: cx + cw - 210, y: y - (L.portrait ? 20 : 4), w: 210, h: L.portrait ? 84 : 58 },
        cells: [0, 1].map((i) => ({ x: cx, y: y + (L.portrait ? 64 : 60) + i * (cellH + 14), w: cw, h: cellH })),
    });
    if (L.portrait) return { tactics: column(x, w, L.panel.y + 130), ultimates: column(x, w, L.panel.y + 452) };
    const each = (w - 28) / 2;
    return { tactics: column(x, each, L.panel.y + 124), ultimates: column(x + each + 28, each, L.panel.y + 124) };
}

export function lifeRects(L: GeneralDetailLayout): { cells: PickerRect[]; note: PickerRect; pager: PickerRect } {
    const { x, w } = inside(L);
    const P = L.portrait;
    const cells = grid(L, L.panel.y + (P ? 126 : 126), P ? 142 : 112, 12);
    const last = cells[CARDS_PER_PAGE - 1];
    const y = last.y + last.h + 12;
    return { cells, note: { x, y, w: w - 230, h: 80 }, pager: { x: x + w - 210, y: y + (P ? 0 : 10), w: 210, h: P ? 84 : 58 } };
}

export interface BondRects { head: PickerRect; value: PickerRect; bar: PickerRect; hint: PickerRect; others: PickerRect; pager: PickerRect; all: PickerRect; cells: PickerRect[]; empty: PickerRect }
export function bondRects(L: GeneralDetailLayout): BondRects {
    const { x, w } = inside(L);
    const y = L.panel.y;
    const P = L.portrait;
    const others = P ? 216 : 160;
    // 橫拿：「看全部關係」要 44 css 高，放在右上角，左邊讓出來
    const top = P ? w : w - 290;
    const cells = grid(L, y + others + (P ? 64 : 60), P ? 130 : 116, 12);
    return {
        head: { x, y: y + 18, w: top * 0.45, h: 54 },
        value: { x: x + top * 0.45, y: y + 18, w: top * 0.55, h: 54 },
        bar: { x, y: y + 80, w: top, h: 26 },
        hint: { x, y: y + 112, w: w - 290, h: 42 },
        all: { x: x + w - 270, y: y + (P ? 110 : 14), w: 270, h: P ? 86 : 105 },
        others: { x, y: y + others, w: w - 230, h: 52 },
        pager: { x: x + w - 210, y: y + others - (P ? 20 : 4), w: 210, h: P ? 84 : 58 },
        cells,
        empty: { x, y: cells[0].y, w, h: 220 },
    };
}

export interface PopupRects {
    box: PickerRect; title: PickerRect; left: PickerRect; right: PickerRect; relation: PickerRect; body: PickerRect; close: PickerRect; go: PickerRect; wide: PickerRect;
    /** 關係小視窗三鈕並排（關掉／看他的關係／人生檔案） */
    closeTrio: PickerRect; goTrio: PickerRect; lifeTrio: PickerRect;
    /** 關係小視窗沒有「看他的關係」時：關掉、人生檔案各占一半 */
    closeHalf: PickerRect; lifeHalf: PickerRect;
}
/** 中間的小視窗：標題、兩個頭像夾關係名（看招式時沒有）、說明、按鈕；long 是看生平長文 */
export function popupRects(L: GeneralDetailLayout, faces: boolean, long = false): PopupRects {
    const P = L.portrait;
    const w = P ? L.w - 56 : 880;
    const h = faces ? (P ? 600 : 586) : long ? (P ? 1080 : 780) : 460;
    const x = (L.w - w) / 2;
    const y = (L.h - h) / 2;
    const face = P ? 168 : 152;
    const side = P ? 32 : 48;
    const ix = x + side;
    const iw = w - side * 2;
    const bodyY = y + (faces ? 124 + face : 106);
    const footY = y + h - 152;
    const closeW = iw * 0.4;
    const gap = 16;
    const trio = (iw - gap * 2) / 3;
    const half = (iw - gap) / 2;
    return {
        closeTrio: { x: ix, y: footY, w: trio, h: 112 },
        goTrio: { x: ix + trio + gap, y: footY, w: trio, h: 112 },
        lifeTrio: { x: ix + (trio + gap) * 2, y: footY, w: trio, h: 112 },
        closeHalf: { x: ix, y: footY, w: half, h: 112 },
        lifeHalf: { x: ix + half + gap, y: footY, w: half, h: 112 },
        box: { x, y, w, h },
        title: { x: ix, y: y + 34, w: iw, h: 60 },
        left: { x: x + w / 2 - 110 - face, y: y + 106, w: face, h: face },
        right: { x: x + w / 2 + 110, y: y + 106, w: face, h: face },
        relation: { x: x + w / 2 - 106, y: y + 106, w: 212, h: face },
        body: { x: ix, y: bodyY, w: iw, h: footY - bodyY - 12 },
        close: { x: ix, y: footY, w: closeW, h: 112 },
        go: { x: ix + closeW + 20, y: footY, w: iw - closeW - 20, h: 112 },
        wide: { x: ix, y: footY, w: iw, h: 112 },
    };
}

export interface TallRects {
    figure: { x: number; y: number; h: number }; shade: PickerRect;
    banner: PickerRect; title: PickerRect; back: PickerRect;
    prev: PickerRect; next: PickerRect; nth: PickerRect; gift: PickerRect; more: PickerRect; stage: PickerRect; life: PickerRect;
    /** 右側：戰法圓章／關係頭像，每格下面掛名牌 */
    rail: PickerRect[]; caps: PickerRect[]; faces: PickerRect[]; faceCaps: PickerRect[];
    scroll: PickerRect; scrollHead: PickerRect; arts: PickerRect[]; artNames: PickerRect[]; artPager: PickerRect;
    all: PickerRect; you: PickerRect; flags: PickerRect[]; flagPager: PickerRect;
    tabs: PickerRect[]; lifePanel: PickerRect;
}
/** 右側一次放幾枚戰法、卷軸一次放幾枚奧義、右側幾個頭像、下方幾面旗 */
export const RAIL_PER_PAGE = 4;
export const ARTS_PER_PAGE = 5;
export const RAIL_FACES = 3;
export const FLAGS_PER_PAGE = 3;

/** 直屏技能、關係兩頁：照 824×1784 的線稿換算；上半部貼頂、下半部貼底 */
export function tallRects(L: GeneralDetailLayout): TallRects {
    const u = 780 / 824;
    const ox = (L.w - 780) / 2;
    const extra = L.h - 1784 * u;
    const at = (x: number, y: number, w: number, h: number): PickerRect => ({ x: ox + x * u, y: y * u, w: w * u, h: h * u });
    const low = (x: number, y: number, w: number, h: number): PickerRect => ({ ...at(x, y, w, h), y: y * u + extra });
    const each = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
    return {
        figure: { x: L.w / 2, y: 90, h: L.h - 200 },
        shade: { x: 0, y: L.h - 620, w: L.w, h: 620 },
        banner: at(28, 30, 112, 316), title: at(150, 46, 56, 124), back: at(682, 20, 122, 122),
        prev: at(20, 374, 90, 90), next: at(116, 374, 90, 90), nth: at(20, 466, 186, 36),
        // 兩顆都要在下方內容格（lifePanel）上緣之前收完，才不會壓到標題
        gift: at(30, 508, 98, 98), more: at(30, 612, 98, 98), stage: low(20, 980, 130, 130), life: low(16, 1116, 134, 134),
        rail: each(RAIL_PER_PAGE, (i) => at(648, 206 + i * 192, 132, 132)),
        caps: each(RAIL_PER_PAGE, (i) => at(618, 334 + i * 192, 192, 46)),
        faces: each(RAIL_FACES, (i) => at(642, 204 + i * 244, 128, 128)),
        faceCaps: each(RAIL_FACES, (i) => at(618, 338 + i * 244, 180, 78)),
        scroll: low(14, 1300, 796, 300), scrollHead: low(322, 1270, 180, 56),
        arts: each(ARTS_PER_PAGE, (i) => low(48 + i * 152, 1352, 120, 120)),
        artNames: each(ARTS_PER_PAGE, (i) => low(40 + i * 152, 1490, 136, 70)),
        artPager: low(208, 1186, 408, 80),
        all: low(20, 1270, 160, 160), you: low(18, 1446, 172, 168),
        flags: each(FLAGS_PER_PAGE, (i) => low(208 + i * 204, 1262, 176, 354)),
        flagPager: low(300, 1170, 320, 80),
        tabs: each(GENERAL_DETAIL_TAB_COUNT, (i) => low(12 + i * 163, 1636, 148, 140)),
        lifePanel: { x: 20, y: L.h - 1010, w: L.w - 40, h: 850 },
    };
}

/** 直屏能力頁（大畫面）：照定稿的 412×892 座標換算。多出的高度給鑄金框與立繪，框以下整塊下移。 */
export interface HeroRects {
    tally: PickerRect; cards: PickerRect; cardsBar: PickerRect; back: PickerRect;
    frame: PickerRect; stage: PickerRect; clip: PickerRect; art: PickerRect; shade: PickerRect; sparks: PickerRect[];
    plate: PickerRect; plateText: PickerRect; loyaltyTag: PickerRect;
    stars: PickerRect[]; rarity: PickerRect; rank: PickerRect; name: PickerRect; line: PickerRect;
    powerLabel: PickerRect; power: PickerRect; grade: PickerRect;
    side: PickerRect[]; prev: PickerRect; next: PickerRect;
    aptitudes: PickerRect[]; stats: PickerRect[]; gear: PickerRect; main: PickerRect; star: PickerRect;
    /** 五維下方「超過戰場上限」說明行；只在 capped 時使用 */
    capNote: PickerRect;
}
/** 定稿寬 412 → 設計寬 780 */
export const HERO_UNIT = 780 / 412;

/** 能力頁人物取景（定稿座標），全武將共用：放大倍率、人物中心 x、原圖頂端 y；原圖照比例，超出格子的裁掉 */
export const HERO_FIGURE = { zoom: 1.26, centerX: 196, top: 84 };

/** capped：五維有人超過戰場上限，多一行說明，底部三顆鈕往下讓 */
export function heroRects(L: GeneralDetailLayout, capped = false): HeroRects {
    const u = HERO_UNIT;
    const ox = (L.w - 780) / 2;
    const extra = L.h - 892 * u;
    const at = (x: number, y: number, w: number, h: number): PickerRect => ({ x: ox + x * u, y: y * u, w: w * u, h: h * u });
    /** 跟著框底走 */
    const low = (x: number, y: number, w: number, h: number): PickerRect => ({ ...at(x, y, w, h), y: y * u + extra });
    const tall = (r: PickerRect): PickerRect => ({ ...r, h: r.h + extra });
    const drop = capped ? 20 : 0;
    const { zoom, centerX, top } = HERO_FIGURE;
    const art = at(centerX - 200 * zoom, top, 400 * zoom, 556 * zoom);
    return {
        tally: at(4, 64, 56, 56), cards: at(62, 66, 200, 32), cardsBar: at(62, 102, 184, 11), back: at(344, 66, 52, 52),
        frame: tall(at(10, 150, 392, 520)), stage: tall(at(13, 153, 386, 514)), clip: tall(at(0, 70, 412, 593)),
        art: { ...art, h: art.h + extra * 0.7 }, shade: low(13, 453, 386, 214),
        sparks: [at(42, 222, 24, 24), at(331, 291, 18, 18), at(312, 186, 30, 30), at(74, 414, 18, 18), low(348, 454, 21, 21)],
        plate: at(66, 140, 116, 40), plateText: at(72, 141, 104, 28),
        loyaltyTag: low(28, 480, 84, 28),
        stars: Array.from({ length: 5 }, (_, i) => low(27 + i * 30, 546, 30, 30)),
        rarity: low(186, 544, 110, 16), rank: low(186, 560, 150, 16), name: low(28, 576, 160, 66), line: low(30, 645, 158, 20),
        powerLabel: low(208, 606, 120, 18), power: low(190, 624, 140, 42), grade: low(326, 608, 80, 80),
        // 右緣收在框內（406→398）；最多六顆（資料、技能、關係、故事、送禮、更多），每顆隔 6，最下一顆離「下一位」鈕還有空
        side: Array.from({ length: 6 }, (_, i) => at(354, 170 + i * 50, 44, 44)),
        prev: at(14, 420, 44, 44), next: at(354, 478, 44, 44),
        aptitudes: Array.from({ length: 4 }, (_, i) => low(28 + i * 46, 516, 44, 24)),
        stats: Array.from({ length: 5 }, (_, i) => low(10 + i * 79.2, 686, 75.2, 80)),
        capNote: low(10, 767, 392, 20),
        gear: low(20, 772 + drop, 56, 56), main: low(88, 768 + drop, 236, 64), star: low(336, 772 + drop, 56, 56),
    };
}

/**
 * 血統頁的垂直節奏（PROG-2-12783）：事實列、五基因、英靈卡槽要一起放進資料區（直版約 598 高）。
 * 測試會用 lineageContentHeight 確認內容不超出資料區。
 */
export const LINEAGE_PACE = {
    factH: 40,
    factStep: 46,
    headH: 40,
    headGap: 6,
    genesGap: 12,
    spiritGap: 8,
    spiritRowH: 40,
    spiritRowGap: 4,
    buttonH: 48,
} as const;

/** 橫屏資料頁（內容區約 909×447）：字與列高照手機橫拿 1 單位約 0.42 css 算：字 34 約 14 css、鈕高 105 剛好 44 css */
export const WIDE_INFO = { gap: 44, label: 34, value: 38, small: 34, headH: 40, buttonH: 105, geneStep: 46, aptStep: 50, preferH: 54 } as const;

/** 橫屏血統頁：左四列事實、右五基因與英靈卡槽，最下面一排英靈卡鈕 */
export function wideLineageRects(body: PickerRect, facts: number, genes: number): { facts: PickerRect[]; genesHead: PickerRect; genes: PickerRect[]; spirit: PickerRect; buttons: PickerRect } {
    const W = WIDE_INFO;
    const col = (body.w - W.gap) / 2;
    const right = body.x + col + W.gap;
    const buttons = { x: body.x, y: body.y + body.h - W.buttonH, w: body.w, h: W.buttonH };
    const room = buttons.y - 10 - body.y;
    const each = room / facts;
    const step = Math.min(W.geneStep, (room - W.headH - 46) / genes);
    return {
        facts: Array.from({ length: facts }, (_, i) => ({ x: body.x, y: body.y + i * each, w: col, h: each - 6 })),
        genesHead: { x: right, y: body.y, w: col, h: W.headH },
        genes: Array.from({ length: genes }, (_, i) => ({ x: right, y: body.y + W.headH + i * step, w: col, h: step - 2 })),
        spirit: { x: right, y: body.y + room - 46, w: col, h: 46 },
        buttons,
    };
}

/** 橫屏選英靈卡：兩欄三列，底下一排翻頁、取消、確認 */
export function widePickerRects(body: PickerRect, rows: number): { rows: PickerRect[]; foot: PickerRect[] } {
    const h = WIDE_INFO.buttonH;
    const col = (body.w - 10) / 2;
    const footY = body.y + body.h - h;
    const widths = [150, 200, 150, 190, body.w - 690 - 40];
    let x = body.x;
    return {
        rows: Array.from({ length: rows }, (_, i) => ({ x: body.x + (i % 2) * (col + 10), y: body.y + Math.floor(i / 2) * (h + 8), w: col, h })),
        foot: widths.map((w) => { const r = { x, y: footY, w, h }; x += w + 10; return r; }),
    };
}

/** 英靈卡槽畫面上顯示的鈕（順序即排列順序）。「詳情」先不顯示：舊血統頁沒有目的地。 */
export const SPIRIT_VISIBLE_ACTIONS: readonly string[] = ['insert', 'replace', 'unequip', 'setMain'];

/** 血統頁內容總高（最下一顆按鈕的底邊，與 GeneralDetailScreen._renderLineage 的座標同一套） */
export function lineageContentHeight(factCount: number, geneCount: number): number {
    const P = LINEAGE_PACE;
    const genesHeadY = factCount * P.factStep + P.genesGap;
    const firstGeneY = genesHeadY + P.headH + P.headGap;
    const spiritY = firstGeneY + geneCount * P.factStep + P.spiritGap;
    return spiritY + P.spiritRowH + P.spiritRowGap + P.buttonH;
}

export interface HeroStatText { inline: boolean; label: PickerRect; value: PickerRect }
/**
 * 五維欄的單字標籤與數字框：放得下就同一行，否則標籤放圖示下方、數字另一行。
 * 五格一起決定，才不會有的同行、有的上下；用實際最寬的數字（可能是「500*」）判斷。
 */
export function heroStatTexts(cells: readonly PickerRect[], labels: readonly string[], values: readonly string[]): HeroStatText[] {
    const u = HERO_UNIT;
    const labelWidths = labels.map((text) => estimateTextWidth(text, 32) + 4);
    const widest = Math.max(estimateTextWidth('100', 48), ...cells.map((_, i) => estimateTextWidth(values[i] ?? '', 48)));
    const inline = cells.every((r, i) => (labelWidths[i] ?? 0) + widest <= r.w);
    return cells.map((r, i) => {
        const labelW = labelWidths[i] ?? 0;
        const valueW = estimateTextWidth(values[i] ?? '', 48);
        const left = r.x + (r.w - labelW - valueW) / 2;
        return inline
            ? { inline, label: { x: left, y: r.y + 37 * u, w: labelW, h: 30 * u }, value: { x: left + labelW, y: r.y + 37 * u, w: valueW, h: 30 * u } }
            : { inline, label: { x: r.x, y: r.y + 27 * u, w: r.w, h: 18 * u }, value: { x: r.x, y: r.y + 45 * u, w: r.w, h: 25 * u } };
    });
}
