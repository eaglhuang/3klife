// @spec-source → 手機戰場版面規格-1222（使用者 2026-12-22 核可示意圖）
/**
 * BattlePhoneLayout — 手機戰場版面（純函式，不依賴 cc）
 *
 * 單位是手機螢幕 px，左上角為原點；呼叫端用當下的縮放倍率換成設計單位。
 * 只在畫面短邊小於 600 px 時使用；平板與電腦維持原版面。
 *
 * Unity 對照：像把 RectTransform 的 anchor 與 offset 集中寫在一個函式裡，轉向時整份重算。
 */
export interface PhoneRect { x: number; y: number; w: number; h: number }
export interface PhoneInsets { left: number; right: number; top: number; bottom: number }

/** 常駐元件；可點的至少 48x48（主要按鈕：兵卡、計謀、出陣、奧義、結束回合至少 60x60）、間隔至少 8 */
export type PhoneHudId =
    | 'status' | 'speed' | 'auto' | 'menu'
    | 'tally0' | 'tally1' | 'tally2' | 'tally3'
    | 'officer' | 'tactics' | 'duel' | 'ultimate' | 'endTurn' | 'home';

export type PhoneMenuId = 'skip' | 'log' | 'setting' | 'help' | 'exit';

export interface BattlePhoneLayout {
    orientation: 'landscape' | 'portrait';
    buttons: Partial<Record<PhoneHudId, PhoneRect>>;
    /** 不用點：血條那格、鼓舞條、提示訊息 */
    bars: PhoneRect;
    spBar: PhoneRect;
    toast: PhoneRect;
    /** 直拿時戰場可用的範圍；橫拿為整個畫面 */
    board: PhoneRect;
    menuPanel: PhoneRect;
    menuItems: Record<PhoneMenuId, PhoneRect>;
    officerPanel: PhoneRect;
    officerFaces: PhoneRect[];
    officerCasts: PhoneRect[];
    officerClose: PhoneRect;
    tutorial: PhoneRect;
    tutorialNext: PhoneRect;
    tutorialFold: PhoneRect;
    /** 只有橫拿有：左上我方塊、上中回合塊、右上敵方塊，與裡面的主將頭像（直拿沒有） */
    topBlocks?: { own: PhoneRect; round: PhoneRect; foe: PhoneRect; ownFace: PhoneRect; foeFace: PhoneRect };
}

export const PHONE_SHORT_SIDE_MAX = 600;
/** 直拿戰場的總開關；關掉就回到「請把手機轉橫」，橫拿不受影響 */
export const PHONE_PORTRAIT_SWITCH = { enabled: true };
export const PHONE_MIN_TOUCH = 48;
export const PHONE_MIN_GAP = 8;
/** 戰鬥中一直要按的主要按鈕：兵卡、計謀、出陣、奧義、結束回合 */
export const PHONE_MAIN_TOUCH = 60;
/** 奧義鈕圓徑（直拿與橫拿相同）；圈外下方另有名牌，整顆格高 PHONE_ULT_BOX_H、下緣不動 */
export const PHONE_ULT_CIRCLE = 70;
/** 整格高 = 圓徑 + 名牌高 − 塞進圓下的量；格下緣 = 名牌下緣 */
export const PHONE_ULT_BOX_H = 98;
/** 名牌 90×30，上緣塞進圓下 PHONE_ULT_TUCK；招名在上行、SP 在下行，兩行都在名牌內 */
export const PHONE_ULT_PLATE_W = 90;
export const PHONE_ULT_PLATE_H = 30;
export const PHONE_ULT_TUCK = 2;
/** 名牌內兩行的位置（自名牌上緣往下）與行高 */
export const PHONE_ULT_NAME_ROW = { dy: 2, h: 14 };
export const PHONE_ULT_SP_ROW = { dy: 16, h: 14 };
/** 沒有瀏海時左右至少留的邊距 */
const SIDE_MIN = 12;
const OFFICER_COUNT = 4;
/** 部將列一格的寬與格距（橫拿）；最多主將＋4 位副將 */
export const PHONE_OFFICER_CELL = 52;
export const PHONE_OFFICER_CELL_GAP = 4;
const OFFICER_ROW_MAX = PHONE_OFFICER_CELL * 5 + PHONE_OFFICER_CELL_GAP * 4;

const rect = (x: number, y: number, w: number, h: number): PhoneRect => ({ x, y, w, h });

export function isPhoneBattleScreen(width: number, height: number): boolean {
    const short = Math.min(width, height);
    return short > 0 && short < PHONE_SHORT_SIDE_MAX;
}

function menuItemsOf(p: PhoneRect): Record<PhoneMenuId, PhoneRect> {
    const cell = (col: number, row: number): PhoneRect => rect(p.x + 12 + col * 92, p.y + 10 + row * 68, 84, 60);
    // 退出獨自放右下，與其他鈕隔一格，避免誤按
    return { skip: cell(0, 0), log: cell(1, 0), setting: cell(2, 0), help: cell(0, 1), exit: cell(2, 1) };
}

function tutorialOf(p: PhoneRect): Pick<BattlePhoneLayout, 'tutorial' | 'tutorialNext' | 'tutorialFold'> {
    const foldX = p.x + p.w - 8 - 48;
    return { tutorial: p, tutorialNext: rect(foldX - 8 - 84, p.y + (p.h - 48) / 2, 84, 48), tutorialFold: rect(foldX, p.y + (p.h - 48) / 2, 48, 48) };
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** 橫拿兵卡：左欄直排，寬 104 才有足夠寬度露出卡圖（同直拿的 banded 卡面） */
const LAND_TALLY_W = 104;
const LAND_TALLY_H = 62;
const LAND_TALLY_PITCH = 70;
const LAND_TALLY_TOP = 84;
const LAND_BLOCK_H = 60;
/** 橫拿教學卡最寬：再寬會碰到敵方主將站的位置 */
const LAND_TUTORIAL_MAX_W = 430;

function landscape(w: number, h: number, inset: PhoneInsets): BattlePhoneLayout {
    const l = Math.max(SIDE_MIN, inset.left);
    const r = w - Math.max(SIDE_MIN, inset.right);
    const t = inset.top;
    const b = h - Math.max(SIDE_MIN, inset.bottom + 3);
    // 右上：速、自、選單三顆沿用鈕在最右；敵方塊讓在它左邊，回合塊居中
    const speedX = r - 160;
    const foeRight = speedX - PHONE_MIN_GAP;
    const top = t + 6;
    const blockW = Math.min(262, Math.floor((foeRight - l - 150 - PHONE_MIN_GAP * 2) / 2));
    const own = rect(l, top, blockW, LAND_BLOCK_H);
    const foe = rect(foeRight - blockW, top, blockW, LAND_BLOCK_H);
    const center = (own.x + own.w + foe.x) / 2;
    const round = rect(center - 75, top, 150, LAND_BLOCK_H);
    const ownFace = rect(own.x + 4, top + 4, 52, 52);
    const foeFace = rect(foe.x + foe.w - 56, top + 4, 52, 52);
    const grid = t + LAND_TALLY_TOP + 3 * LAND_TALLY_PITCH + LAND_TALLY_H > b;
    const tally = (i: number): PhoneRect => (grid
        ? rect(l + Math.floor(i / 2) * 74, t + LAND_TALLY_TOP + (i % 2) * LAND_TALLY_PITCH, 66, LAND_TALLY_H)
        : rect(l, t + LAND_TALLY_TOP + i * LAND_TALLY_PITCH, LAND_TALLY_W, LAND_TALLY_H));
    const side = grid ? l + 148 : l + 116;
    // 右下：結束回合最大、固定右下角；計謀、出陣在它左邊；奧義再左；鼓舞條在最上
    const endTurn = rect(r - 140, b - 100, 140, 100);
    const duel = rect(r - 216, b - 68, 68, 68);
    const tactics = rect(r - 292, b - 68, 68, 68);
    // 圓在整顆格的上段；名牌在圈外下方，格下緣與計謀、出陣同在 b
    const ultimate = rect(r - 380 + (80 - PHONE_ULT_CIRCLE) / 2, b - PHONE_ULT_BOX_H, PHONE_ULT_CIRCLE, PHONE_ULT_CIRCLE);
    const spBar = rect(r - 292, b - 124, 292, 16);
    const toastW = Math.max(0, Math.min(340, 2 * (center - side)));
    const officerPanel = rect(side, b - 140, 408, 142);
    const menuPanel = rect(r - 292, t + 64, 292, 148);
    return {
        orientation: 'landscape',
        buttons: {
            status: round,
            speed: rect(r - 160, t + 8, 48, 48),
            auto: rect(r - 104, t + 8, 48, 48),
            menu: rect(r - 48, t + 8, 48, 48),
            tally0: tally(0), tally1: tally(1), tally2: tally(2), tally3: tally(3),
            // 左上主將頭像：點了開副將面板
            officer: ownFace,
            tactics,
            duel,
            ultimate,
            endTurn,
        },
        topBlocks: { own, round, foe, ownFace, foeFace },
        bars: own,
        spBar,
        toast: rect(center - toastW / 2, t + 70, toastW, 30),
        board: rect(0, 0, w, h),
        menuPanel,
        menuItems: menuItemsOf(menuPanel),
        officerPanel,
        officerFaces: range(OFFICER_COUNT).map((i) => rect(officerPanel.x + 22 + i * 84, officerPanel.y + 8, 56, 56)),
        officerCasts: range(OFFICER_COUNT).map((i) => rect(officerPanel.x + 12 + i * 84, officerPanel.y + 86, 76, 48)),
        officerClose: rect(officerPanel.x + 348, officerPanel.y + 12, 48, 48),
        ...tutorialOf(rect(side, t + LAND_TALLY_TOP, 300, 72)),
    };
}

function portrait(w: number, h: number, inset: PhoneInsets): BattlePhoneLayout {
    const l = Math.max(SIDE_MIN, inset.left);
    const r = w - Math.max(SIDE_MIN, inset.right);
    const span = r - l;
    const t = inset.top;
    const b = h - inset.bottom;
    const boardTop = t + 112;
    const officerY = b - 244;
    // 部將整列放在鼓舞條下方
    const spY = officerY - 24;
    const board = rect(0, boardTop, w, spY - 7 - boardTop);
    // 操作列：計謀 60、奧義 80 固定，其餘寬度分給出陣與結束回合
    const gap = PHONE_MIN_GAP;
    // 窄機時奧義略縮，讓出陣與結束回合仍有 60
    const fixed = gap * 3 + PHONE_MAIN_TOUCH;
    const ultW = Math.min(80, span - fixed - PHONE_MAIN_TOUCH * 2);
    const rest = span - fixed - ultW;
    const duelW = Math.max(PHONE_MAIN_TOUCH, Math.round(rest * 0.416));
    const ultX = l + PHONE_MAIN_TOUCH + gap;
    const duelX = ultX + ultW + gap;
    const endX = duelX + duelW + gap;
    const cardW = (span - PHONE_MIN_GAP * 3) / 4;
    // 兵卡高 84→70（頂緣留在 b-180 不動）：奧義格上緣 b-102 要讓出 8 間距，兵卡底緣到 b-110
    const tally = (i: number): PhoneRect => rect(l + i * (cardW + PHONE_MIN_GAP), b - 180, cardW, 70);
    const menuPanel = rect(r - 292, t + 60, 292, 148);
    // 直拿放不下橫拿的 408 寬，關閉鈕改放上方標題列
    const officerPanel = rect(l, officerY - 8 - 198, span, 198);
    const castW = Math.min(76, (span - 16 - PHONE_MIN_GAP * (OFFICER_COUNT - 1)) / OFFICER_COUNT);
    const step = (span - 16 - castW) / (OFFICER_COUNT - 1);
    const toastW = Math.min(340, span);
    return {
        orientation: 'portrait',
        buttons: {
            status: rect(l, t + 4, span - 168, 48),
            speed: rect(r - 160, t + 4, 48, 48),
            auto: rect(r - 104, t + 4, 48, 48),
            menu: rect(r - 48, t + 4, 48, 48),
            tally0: tally(0), tally1: tally(1), tally2: tally(2), tally3: tally(3),
            officer: rect(l, officerY, span, 56),
            tactics: rect(l, b - 72, PHONE_MAIN_TOUCH, 60),
            ultimate: rect(ultX + (ultW - Math.min(PHONE_ULT_CIRCLE, ultW)) / 2, b - 4 - PHONE_ULT_BOX_H, Math.min(PHONE_ULT_CIRCLE, ultW), Math.min(PHONE_ULT_CIRCLE, ultW)),
            duel: rect(duelX, b - 72, duelW, 60),
            endTurn: rect(endX, b - 72, r - endX, 60),
            home: rect(r - 64, board.y + board.h - 53, 64, 48),
        },
        bars: rect(l, t + 60, span, 46),
        spBar: rect(l, spY, span, 16),
        toast: rect(l + (span - toastW) / 2, boardTop + 6, toastW, 30),
        board,
        menuPanel,
        menuItems: menuItemsOf(menuPanel),
        officerPanel,
        officerFaces: range(OFFICER_COUNT).map((i) => rect(l + 8 + (castW - 56) / 2 + i * step, officerPanel.y + 64, 56, 56)),
        officerCasts: range(OFFICER_COUNT).map((i) => rect(l + 8 + i * step, officerPanel.y + 142, castW, 48)),
        officerClose: rect(r - 56, officerPanel.y + 8, 48, 48),
        // 直拿教學卡放在鼓舞條與部將列的位置，不蓋住戰場前線；長句往上長
        ...tutorialOf(rect(l, spY, span, 80)),
    };
}

/**
 * 奧義鈕的名牌與兩行字（左上為原點，同畫布座標）。ult 是圓的矩形（70×70）。
 * 名牌上緣 = 圓下緣 − PHONE_ULT_TUCK；名牌下緣 = 整格下緣（ult.y + PHONE_ULT_BOX_H）。
 */
export function ultPlateRects(ult: PhoneRect): { plate: PhoneRect; name: PhoneRect; sp: PhoneRect } {
    const plate = rect(ult.x + (ult.w - PHONE_ULT_PLATE_W) / 2, ult.y + ult.h - PHONE_ULT_TUCK, PHONE_ULT_PLATE_W, PHONE_ULT_PLATE_H);
    return {
        plate,
        name: rect(plate.x, plate.y + PHONE_ULT_NAME_ROW.dy, plate.w, PHONE_ULT_NAME_ROW.h),
        sp: rect(plate.x, plate.y + PHONE_ULT_SP_ROW.dy, plate.w, PHONE_ULT_SP_ROW.h),
    };
}

/** 兵種說明卡（點兵卡跳出）的字級，手機 px */
export const PHONE_UNIT_INFO_FONT = 13;

/**
 * 兵種說明卡：直拿滿寬貼戰場上緣，橫拿靠右、夾在頂列與鼓舞條之間——兩種都讓開左側可放兵的綠格。寬度夠才不會一句拆成好幾行、最後幾行被切掉。
 * h 是高度上限，內文短就只用到需要的高。
 */
export function phoneUnitInfoRect(layout: BattlePhoneLayout): PhoneRect {
    const { tutorial, board, spBar } = layout;
    if (layout.orientation === 'portrait') return rect(spBar.x, board.y + 4, spBar.w, Math.floor(board.h * 0.39));
    return rect(spBar.x + spBar.w - 300, tutorial.y, 300, spBar.y - tutorial.y - 6);
}

/** 捲動區放不下全文時的高度：上方留白＋整數行＋半行，不超過 max；行高不明或連一行半都放不下就用 max */
export function halfLineViewport(max: number, topPadding: number, lineHeight: number): number {
    if (!(lineHeight > 0)) return max;
    const lines = Math.floor((max - topPadding) / lineHeight - 0.5);
    return lines >= 1 ? Math.round(topPadding + (lines + 0.5) * lineHeight) : max;
}

/** 戰場上方提示條（戰場提示、尚未部署）的字級與行高，手機 px */
export const PHONE_NOTICE_FONT = 14;
export const PHONE_NOTICE_LINE = 18;

export const PHONE_TUTORIAL_FONT = 13;
export const PHONE_TUTORIAL_LINE = 17;

/**
 * 教學卡：短句文字在左、鈕在右（固定高 72）；長句改成文字滿寬在上、鈕在下，卡片往下長，
 * 最多到戰場範圍的一半高，再長就由文字框縮字。直拿的卡在戰場下方，改成下緣不動、往上長。
 */
export function phoneTutorialPlan(layout: BattlePhoneLayout, chars: number): { card: PhoneRect; text: PhoneRect; next: PhoneRect; fold: PhoneRect } {
    const t = layout.tutorial;
    const sideW = layout.tutorialNext.x - t.x - 12 - 8;
    const lines = (w: number): number => Math.ceil(chars / Math.max(1, Math.floor(w / PHONE_TUTORIAL_FONT)));
    if (lines(sideW) * PHONE_TUTORIAL_LINE <= t.h - 8) {
        return { card: t, text: rect(t.x + 12, t.y + 4, sideW, t.h - 8), next: layout.tutorialNext, fold: layout.tutorialFold };
    }
    if (layout.orientation === 'landscape') {
        // 橫拿先往右加寬：往下長會蓋住我方底線的部署格
        const grow = Math.min(LAND_TUTORIAL_MAX_W, layout.spBar.x + layout.spBar.w - t.x) - t.w;
        if (grow > 0 && lines(sideW + grow) * PHONE_TUTORIAL_LINE <= t.h - 8) {
            const need = Math.min(grow, Math.ceil(chars * PHONE_TUTORIAL_LINE / (t.h - 8)) * PHONE_TUTORIAL_FONT);
            const add = lines(sideW + need) * PHONE_TUTORIAL_LINE <= t.h - 8 ? need : grow;
            return {
                card: { ...t, w: t.w + add },
                text: rect(t.x + 12, t.y + 4, sideW + add, t.h - 8),
                next: { ...layout.tutorialNext, x: layout.tutorialNext.x + add },
                fold: { ...layout.tutorialFold, x: layout.tutorialFold.x + add },
            };
        }
    }
    const textW = t.w - 24;
    const maxText = layout.board.h / 2 - 72;
    const textH = Math.min(lines(textW) * PHONE_TUTORIAL_LINE + 4, maxText);
    const cardH = 8 + textH + 6 + 48 + 8;
    const top = layout.orientation === 'portrait' ? t.y + t.h - cardH : t.y;
    const btnY = top + 8 + textH + 6;
    return {
        card: rect(t.x, top, t.w, cardH),
        text: rect(t.x + 12, top + 8, textW, textH),
        next: { ...layout.tutorialNext, y: btnY },
        fold: { ...layout.tutorialFold, y: btnY },
    };
}

/** 兵卡超過 4 張時，把 4 格的總範圍重新均分（橫拿往下排、直拿往右排） */
export function phoneTallyRects(layout: BattlePhoneLayout, count: number): PhoneRect[] {
    const first = layout.buttons.tally0!;
    const last = layout.buttons.tally3!;
    if (count <= 4) return [first, layout.buttons.tally1!, layout.buttons.tally2!, last].slice(0, Math.max(0, count));
    if (layout.orientation === 'landscape') {
        // 兩欄版：超過四張時每欄往下均分，欄數不變
        if (layout.buttons.tally2!.x !== first.x) {
            const rows = Math.ceil(count / 2);
            const rowH = (last.y + last.h - first.y - PHONE_MIN_GAP * (rows - 1)) / rows;
            return range(count).map((i) => rect(first.x + Math.floor(i / rows) * 74, first.y + (i % rows) * (rowH + PHONE_MIN_GAP), first.w, rowH));
        }
        const h = (last.y + last.h - first.y - PHONE_MIN_GAP * (count - 1)) / count;
        return range(count).map((i) => rect(first.x, first.y + i * (h + PHONE_MIN_GAP), first.w, h));
    }
    const w = (last.x + last.w - first.x - PHONE_MIN_GAP * (count - 1)) / count;
    return range(count).map((i) => rect(first.x + i * (w + PHONE_MIN_GAP), first.y, w, first.h));
}

/** 這個尺寸的手機可以直拿打（平板仍要轉橫） */
export function supportsPortraitBattle(width: number, height: number): boolean {
    return PHONE_PORTRAIT_SWITCH.enabled && height > width && isPhoneBattleScreen(width, height);
}

/** 手機戰場現在這個方向能不能直接打：橫拿一定可以，直拿看直拿開關。能打就不蓋「請把手機轉橫」 */
export function phoneBattlePlayable(width: number, height: number): boolean {
    return isPhoneBattleScreen(width, height) && (width >= height || PHONE_PORTRAIT_SWITCH.enabled);
}

/** 平板、電腦回 null（維持原版面） */
export function battlePhoneLayout(width: number, height: number, inset: PhoneInsets): BattlePhoneLayout | null {
    if (!isPhoneBattleScreen(width, height)) return null;
    return width >= height ? landscape(width, height, inset) : portrait(width, height, inset);
}

/** 提示上緣：預設在戰場提示格下一行；教學卡開著就再往下讓到卡片下緣之後 */
export function needDeployHintTop(toast: { y: number; h: number }, cardBottom: number | null): number {
    return Math.max(toast.y + toast.h + 4, cardBottom === null ? 0 : cardBottom + 4);
}

/** 一般提示條上緣：教學卡開著就排到卡片與「尚未部署」那一行的下面 */
export function phoneToastTop(toast: { y: number; h: number }, cardBottom: number | null): number {
    return cardBottom === null ? toast.y : needDeployHintTop(toast, cardBottom) + PHONE_NOTICE_LINE + 12;
}

/** 手機戰報內文目標字級（手機 px） */
export const PHONE_LOG_FONT_PX = 15;

/**
 * 手機戰報：以內文看得清楚決定整塊縮放（設計單位 → 畫布單位），寬度不超過戰場的比例；
 * 面板高度反推成「剛好填滿可用區域」的設計高度，不再靠整塊縮小去塞高度。
 */
export function phoneLogFit(unitsPerPx: number, maxWidthPx: number, areaHeightPx: number, panelWidth: number, fontSize: number): { scale: number; panelHeight: number } {
    const scale = Math.min(PHONE_LOG_FONT_PX / fontSize, maxWidthPx / panelWidth) * unitsPerPx;
    return { scale, panelHeight: Math.floor((areaHeightPx * unitsPerPx) / scale) };
}
