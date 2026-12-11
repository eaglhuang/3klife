// @spec-source → docs/主戰場UI規格書.md §2.6 底部：輔助將領排；PROG-2-10391
/**
 * BattleSupportRow — 戰場最下方「輔助將領排」的資料與版面計算（純邏輯，不依賴 cc，可單測）
 *
 * 槽位固定四格由左到右：軍師、參謀官、後勤官、＋1 預留；只放我方。
 * 這裡只算三件事：
 *  1. 每槽顯示什麼（空槽／已編入／失能、職稱、一行摘要、冷卻環），文字全走 i18n；
 *  2. 依「單槽實際寬度（螢幕 px）」切完整／精簡／僅頭像三種版型，門檻在 data/battle-support-row.json；
 *  3. 容器高度、槽矩形、槽內各元素的矩形與字級，全用相對比例換算（日後改直式只換錨點與排列軸向）。
 * 棋盤不縮：底排是覆蓋在棋盤下緣的半透明條，不改主相機視口（見 BattleSupportRowComposite 註解的回歸原因）。
 *
 * Unity 對照：HUD Presenter 的 ViewModel 加一個 LayoutProfile ScriptableObject。
 */

import { SUPPORT_ROLES } from '../../shared/interfaces/BattleSupportTypes';
import type { SupportGeneralInfo, SupportRole, SupportSlotInput } from '../../shared/interfaces/BattleSupportTypes';
export { SUPPORT_ROLES } from '../../shared/interfaces/BattleSupportTypes';
export type { SupportGeneralInfo, SupportCooldown, SupportSlotInput, SupportRole } from '../../shared/interfaces/BattleSupportTypes';

export const BATTLE_SUPPORT_ROW_PATH = 'data/battle-support-row';

export type SupportLayoutMode = 'full' | 'compact' | 'avatar';
export type SupportSlotState = 'filled' | 'empty' | 'disabled';

export interface BattleSupportRowConfig {
    /** 容器高占畫面高的比例（1080 高約 70px，依相對比例；夾在 minHeightPx～maxHeightPx） */
    heightRatio: number;
    /** 容器高下限／上限（螢幕 px；規格 60～96px，依 4 行摘要（軍師槽）定下限） */
    minHeightPx: number;
    maxHeightPx: number;
    /** 距畫面下緣（設計單位）；與右下指令鈕同一條下緣線 */
    bottomInset: number;
    /** 左緣對齊虎符列左緣（設計單位，量不到虎符列時的退回值） */
    leftInset: number;
    /** 右緣離畫面右緣（設計單位）：指令鈕群寬加右邊距再加一個間距 */
    rightInset: number;
    /** 槽與槽之間的間距占單槽寬的比例 */
    slotGapRatio: number;
    /** 軍師槽權重（其餘槽權重 1）：軍師槽要容納「環境｜缺口」兩行，故較寬 */
    strategistWeight: number;
    /** 精簡版／僅頭像版的軍師槽權重：窄螢幕（812×375）環境值不可省略號截斷，把寬度從其餘三槽勻給軍師槽（規格 §2.6.2） */
    compactStrategistWeight: number;
    /** 單槽寬（螢幕 px）達到此值用完整版 */
    fullMinSlotPx: number;
    /** 單槽寬（螢幕 px）達到此值用精簡版，低於改僅頭像 */
    compactMinSlotPx: number;
    /**
     * 空槽收合後的寬（螢幕 px）：空槽只留小圖示，釋放的寬讓給已編入的槽（PROG-2-10919，後續 backlog 13）。
     * 觸控最小值 44 px（常見觸控下限）；寬度不超過容器平均一格（supportRowLayout 夾限），窄容器不會被撐破。
     */
    emptySlotPx: number;
    /** 字級占容器高的比例與下限（螢幕 px） */
    titleFontRatio: number;
    nameFontRatio: number;
    summaryFontRatio: number;
    minFontPx: number;
    /** 底板與框色（#RRGGBB）、底板透明度（0~255，規格 60~80%） */
    fill: string;
    fillAlpha: number;
    ringPlayer: string;
    ringEmpty: string;
    ringDisabled: string;
    titleTint: string;
    nameTint: string;
    summaryTint: string;
    emptyTint: string;
    /** 彈卡尺寸（螢幕 px 的設計值，換算成設計單位後夾在畫面內） */
    cardWidth: number;
    cardHeight: number;
    /** 英日文且有發動鈕時的彈卡寬高（PROG-2-11117） */
    cardWidthLong: number;
    cardHeightLong: number;
    /** 頂部右側敵方軍師小 chip（規格 §2.1 3a）：距頂、距右（讓開季節・天氣標籤）、尺寸、紅橘框 */
    enemyChipTop: number;
    enemyChipRight: number;
    enemyChipWidth: number;
    enemyChipHeight: number;
    enemyChipFill: string;
    enemyChipRing: string;
    /** 主動技沒填 activeCooldown 時的全域預設冷卻回合（暫定，PM 後續設計；規格 §8.1.2 建議 3–5） */
    defaultActiveCooldownTurns: number;
}

export const DEFAULT_BATTLE_SUPPORT_ROW: BattleSupportRowConfig = {
    heightRatio: 0.065,
    emptySlotPx: 44,
    minHeightPx: 60,
    maxHeightPx: 96,
    bottomInset: 20,
    leftInset: 8,
    rightInset: 388,
    slotGapRatio: 0.04,
    strategistWeight: 1.6,
    compactStrategistWeight: 2.4,
    fullMinSlotPx: 300,
    compactMinSlotPx: 116,
    titleFontRatio: 0.2,
    nameFontRatio: 0.27,
    summaryFontRatio: 0.2,
    minFontPx: 10,
    fill: '#0D0A08',
    fillAlpha: 165,
    ringPlayer: '#4F8DDB',
    ringEmpty: '#6F6350',
    ringDisabled: '#7A7A7A',
    titleTint: '#D4AF37',
    nameTint: '#F2E6C8',
    summaryTint: '#EFE4C8',
    emptyTint: '#8C8068',
    cardWidth: 300,
    cardHeight: 250,
    cardWidthLong: 440,
    cardHeightLong: 320,
    enemyChipTop: 22,
    enemyChipRight: 836,
    enemyChipWidth: 200,
    enemyChipHeight: 44,
    enemyChipFill: '#1A0D0A',
    enemyChipRing: '#E0653A',
    defaultActiveCooldownTurns: 4,
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());

/** 逐欄驗證；壞欄位退回預設，不連累其他欄位 */
export function parseBattleSupportRowConfig(raw: unknown): BattleSupportRowConfig {
    const out: BattleSupportRowConfig = { ...DEFAULT_BATTLE_SUPPORT_ROW };
    if (!raw || typeof raw !== 'object') return out;
    const src = raw as Record<string, unknown>;
    const positive = ['emptySlotPx', 'strategistWeight', 'compactStrategistWeight', 'heightRatio', 'minHeightPx', 'maxHeightPx', 'fullMinSlotPx', 'compactMinSlotPx', 'titleFontRatio', 'nameFontRatio', 'summaryFontRatio', 'minFontPx', 'cardWidth', 'cardHeight', 'cardWidthLong', 'cardHeightLong', 'enemyChipWidth', 'enemyChipHeight'] as const;
    const nonNeg = ['bottomInset', 'leftInset', 'rightInset', 'slotGapRatio', 'fillAlpha', 'enemyChipTop', 'enemyChipRight'] as const;
    for (const key of positive) { const v = src[key]; if (isNum(v) && v > 0) out[key] = v; }
    for (const key of nonNeg) { const v = src[key]; if (isNum(v) && v >= 0) out[key] = v; }
    for (const key of ['fill', 'ringPlayer', 'ringEmpty', 'ringDisabled', 'titleTint', 'nameTint', 'summaryTint', 'emptyTint', 'enemyChipFill', 'enemyChipRing'] as const) {
        const v = src[key];
        if (isHex(v)) out[key] = v.trim();
    }
    out.defaultActiveCooldownTurns = isNum(src.defaultActiveCooldownTurns) && src.defaultActiveCooldownTurns >= 1
        ? Math.floor(src.defaultActiveCooldownTurns) : DEFAULT_BATTLE_SUPPORT_ROW.defaultActiveCooldownTurns;
    out.fillAlpha = Math.min(255, out.fillAlpha);
    out.heightRatio = Math.min(0.3, out.heightRatio);
    out.slotGapRatio = Math.min(0.3, out.slotGapRatio);
    if (out.maxHeightPx < out.minHeightPx) out.maxHeightPx = out.minHeightPx;
    if (out.compactMinSlotPx > out.fullMinSlotPx) out.compactMinSlotPx = out.fullMinSlotPx;
    return out;
}

// ── 槽內容 ────────────────────────────────────────────────────────────────

export type SupportTranslate = (key: string, ...args: string[]) => string;

export interface SupportSlotView {
    role: SupportRole;
    state: SupportSlotState;
    generalId: string | null;
    title: string;
    /** 僅頭像版角標用的職稱縮寫 */
    shortTitle: string;
    name: string;
    summary: string;
    /** 冷卻環進度 0~1（1＝剛施放、0＝就緒）；沒有主動技為 null，失能時也為 null */
    cooldownProgress: number | null;
    /** 冷卻剩餘回合；沒有主動技或失能為 null */
    cooldownRemaining: number | null;
    /** 主動技名稱；沒有主動技為 null */
    activeSkillName: string | null;
    ready: boolean;
    disabledReason: string | null;
    general: SupportGeneralInfo | null;
}

export function supportRoleTitle(t: SupportTranslate, role: SupportRole): string {
    return t(`battle.support.role.${role}`);
}

/** 清單分隔符：走 battle.log.list_sep；鍵缺（t 回傳鍵本身或空）就用繁中頓號 */
function listSepOf(t: SupportTranslate): string {
    const sep = t('battle.log.list_sep');
    return sep && sep !== 'battle.log.list_sep' ? sep : '、';
}

/** 武將顯示名：走既有武將名多語資料 life.find.name.<id 去掉連字號>；鍵缺（t 回傳鍵本身或空）就用原名 */
function generalNameOf(t: SupportTranslate, general: SupportGeneralInfo): string {
    const id = (general.id ?? '').replace(/-/g, '');
    if (id === '') return general.name;
    const key = `life.find.name.${id}`;
    const text = t(key);
    return text && text !== key ? text : general.name;
}

function summaryOf(t: SupportTranslate, input: SupportSlotInput): string {
    switch (input.role) {
        case 'strategist': {
            // 環境加成與推薦缺口分兩行（第一行環境、第二行缺口，規格 §2.6.3）；兩者都沒有才顯示「環境無加成」
            const gaps = (input.gaps ?? []).filter((g) => g.length > 0);
            const lines: string[] = [];
            if (input.environmentText) lines.push(t('battle.support.summary.env', input.environmentText));
            if (gaps.length > 0) lines.push(t('battle.support.summary.gap', gaps.join(listSepOf(t))));
            if (lines.length === 0) return t('battle.support.summary.envNone');
            return lines.join('\n');
        }
        case 'staff':
            return t('battle.support.summary.staff', String(Math.max(0, Math.floor(input.tacticCapBonus ?? 0))), String(Math.max(0, Math.floor(input.tacticStartBonus ?? 0))));
        case 'logistics':
            return t('battle.support.summary.logistics', String(Math.max(0, Math.floor(input.foodCapBonus ?? 0))));
        default:
            return '';
    }
}

export function buildSupportSlotView(t: SupportTranslate, input: SupportSlotInput): SupportSlotView {
    const commander = input.role === 'strategist' && input.commander === true;
    const title = commander ? t('prebattle.role.commander') : supportRoleTitle(t, input.role);
    const shortTitle = commander ? title.charAt(0) : t(`battle.support.short.${input.role}`);
    const general = input.general ?? null;
    if (!general) {
        return { role: input.role, state: 'empty', generalId: null, title, shortTitle, name: t('battle.support.empty'), summary: '', cooldownProgress: null, cooldownRemaining: null, activeSkillName: null, ready: false, disabledReason: null, general: null };
    }
    const disabledReason = input.disabledReason ? input.disabledReason : null;
    const cd = input.cooldown && input.cooldown.total > 0 ? input.cooldown : null;
    const remaining = cd ? Math.max(0, Math.min(cd.total, cd.remaining)) : 0;
    return {
        role: input.role,
        state: disabledReason ? 'disabled' : 'filled',
        generalId: general.id,
        title,
        shortTitle,
        name: generalNameOf(t, general),
        summary: summaryOf(t, input),
        cooldownProgress: cd && !disabledReason ? remaining / cd.total : null,
        cooldownRemaining: cd && !disabledReason ? remaining : null,
        activeSkillName: cd && input.activeSkillName ? input.activeSkillName : null,
        ready: !!cd && !disabledReason && remaining === 0,
        disabledReason,
        general,
    };
}

/** 四個槽的檢視資料；一律回四筆，順序固定 */
export function buildSupportRowViews(t: SupportTranslate, inputs: Partial<Record<SupportRole, SupportSlotInput>>): SupportSlotView[] {
    return SUPPORT_ROLES.map((role) => buildSupportSlotView(t, { ...(inputs[role] ?? {}), role }));
}

// ── 版面 ──────────────────────────────────────────────────────────────────

export interface SupportRect { x: number; y: number; width: number; height: number }

export interface SupportRowMetrics {
    /** 容器可用寬（設計單位）：畫面寬扣左右留白 */
    rowWidthUnits: number;
    /** 可見設計高（設計單位） */
    visibleHeightUnits: number;
    /** 螢幕高（px） */
    screenHeightPx: number;
    /** 每個螢幕 px 對應幾個設計單位 */
    unitsPerPx: number;
}

export interface SupportSlotLayout {
    mode: SupportLayoutMode;
    avatar: SupportRect;
    title: SupportRect | null;
    name: SupportRect | null;
    summary: SupportRect | null;
    /** 僅頭像版的職稱角標 */
    badge: SupportRect | null;
    titleFont: number;
    nameFont: number;
    summaryFont: number;
}

export interface SupportRowLayout {
    mode: SupportLayoutMode;
    rowHeight: number;
    /** 一般槽寬（軍師槽寬見 strategistWidth） */
    slotWidth: number;
    strategistWidth: number;
    slotPx: number;
    slots: SupportRect[];
    /** 各槽是否已編入（false＝空槽，已收成小圖示，寬為 emptySlotPx） */
    filled: boolean[];
    /** 空槽小圖示矩形（相對槽左下角，置中） */
    emptyIcon: SupportRect;
    /** 空槽「未編入」文字矩形（相對槽左下角；占滿收合後的槽寬，左右各留小邊距，不影響其他槽寬） */
    emptyLabel: SupportRect;
    /** 一般槽（參謀官、後勤官、預留）的版面 */
    slotLayout: SupportSlotLayout;
    /** 軍師槽的版面：摘要固定兩行（環境、缺口），完整與精簡版都保留 */
    strategistLayout: SupportSlotLayout;
}

export function supportLayoutModeOf(cfg: BattleSupportRowConfig, slotPx: number): SupportLayoutMode {
    if (slotPx >= cfg.fullMinSlotPx) return 'full';
    if (slotPx >= cfg.compactMinSlotPx) return 'compact';
    return 'avatar';
}

/**
 * 底排版面。filled 逐槽標示是否已編入（省略＝全部視為已編入，與舊版相同）。
 * 空槽收成 emptySlotPx 寬的小圖示，釋放的寬依權重全給已編入的槽；全部空槽時左側排列、右側留白。
 */
export function supportRowLayout(cfg: BattleSupportRowConfig, m: SupportRowMetrics, filled?: readonly boolean[]): SupportRowLayout {
    const heightPx = Math.min(cfg.maxHeightPx, Math.max(cfg.minHeightPx, cfg.heightRatio * m.screenHeightPx));
    const rowHeight = heightPx * m.unitsPerPx;
    const n = SUPPORT_ROLES.length;
    const isFilled = SUPPORT_ROLES.map((_, i) => filled?.[i] !== false);
    const emptyCount = isFilled.filter((f) => !f).length;
    // 窄容器夾限：容器寬不得為負；空槽寬不超過「n 格加 n-1 個間距」平均分配的一格（全部空槽時仍不撐破容器）
    const rowWidth = Math.max(0, m.rowWidthUnits);
    const emptyW = Math.min(cfg.emptySlotPx * m.unitsPerPx, rowWidth / (n + (n - 1) * cfg.slotGapRatio));
    // 已編入的槽按權重分配（軍師槽權重 strategistWeight，其餘 1）；空槽固定 emptyW；
    // 總寬 = 已編入槽寬 + 空槽寬 + (n-1) 個間距（間距為已編入槽寬的比例；全空時以空槽寬計）
    const weightsFor = (strategistWeight: number) => {
        const weightOf = (i: number) => (!isFilled[i] ? 0 : SUPPORT_ROLES[i] === 'strategist' ? strategistWeight : 1);
        const totalWeight = SUPPORT_ROLES.reduce((sum, _, i) => sum + weightOf(i), 0);
        const unit = totalWeight > 0 ? Math.max(0, rowWidth - emptyCount * emptyW) / (totalWeight + (n - 1) * cfg.slotGapRatio) : 0;
        const gap = totalWeight > 0 ? unit * cfg.slotGapRatio : emptyW * cfg.slotGapRatio;
        return { weightOf, unit, gap };
    };
    // 先用完整版權重判斷版型；落到精簡／僅頭像版時改用軍師槽加寬的權重重算（槽寬判斷仍以一般已編入槽為準）
    let mode = supportLayoutModeOf(cfg, weightsFor(cfg.strategistWeight).unit / m.unitsPerPx);
    const strategistWeight = mode === 'full' ? cfg.strategistWeight : cfg.compactStrategistWeight;
    const { weightOf, unit, gap } = weightsFor(strategistWeight);
    const slotWidth = unit;
    const strategistWidth = unit * strategistWeight;
    const slotPx = slotWidth / m.unitsPerPx;
    // 加寬軍師槽後一般槽變窄，版型以最終槽寬為準（只會往更精簡的方向走）
    mode = supportLayoutModeOf(cfg, slotPx);
    let cursor = 0;
    const slots = SUPPORT_ROLES.map((_, i) => {
        const width = isFilled[i] ? unit * weightOf(i) : emptyW;
        const rect = { x: cursor, y: 0, width, height: rowHeight };
        cursor += width + gap;
        return rect;
    });
    const iconSize = Math.min(rowHeight * 0.6, emptyW);
    return {
        mode,
        rowHeight,
        slotWidth,
        strategistWidth,
        slotPx,
        slots,
        filled: isFilled,
        emptyIcon: { x: (emptyW - iconSize) / 2, y: (rowHeight - iconSize) / 2, width: iconSize, height: iconSize },
        emptyLabel: { x: rowHeight * 0.05, y: rowHeight * 0.05, width: Math.max(0, emptyW - rowHeight * 0.1), height: rowHeight * 0.9 },
        slotLayout: slotLayoutOf(cfg, mode, slotWidth, rowHeight, m.unitsPerPx, mode === 'full' ? 1 : 0),
        strategistLayout: slotLayoutOf(cfg, mode, strategistWidth, rowHeight, m.unitsPerPx, 2),
    };
}

/**
 * 槽內各元素矩形（槽左下為原點）；字級取 max(比例×高, 下限 px 換算)。
 * summaryLines＝摘要佔的行數（0＝不顯示摘要）；職稱、姓名各佔一行，其餘高度平分給摘要行。
 */
export function slotLayoutOf(cfg: BattleSupportRowConfig, mode: SupportLayoutMode, w: number, h: number, unitsPerPx: number, summaryLines: number): SupportSlotLayout {
    // 上下留白 5%（PROG-2-10860）：兩行摘要多留一點字高，環境字不再縮到看不清
    const pad = h * 0.05;
    const avatarSize = h - pad * 2;
    const avatar: SupportRect = { x: pad, y: pad, width: avatarSize, height: avatarSize };
    const minFont = cfg.minFontPx * unitsPerPx;
    const titleFont = Math.max(minFont, h * cfg.titleFontRatio);
    const nameFont = Math.max(minFont, h * cfg.nameFontRatio);
    const textX = avatar.x + avatar.width + pad;
    const textW = Math.max(0, w - textX - pad);
    if (mode === 'avatar') {
        const bw = Math.min(avatarSize * 0.62, w - pad * 2);
        return { mode, avatar, titleFont, nameFont, summaryFont: minFont, title: null, name: null, summary: null, badge: { x: w - pad - bw, y: pad, width: bw, height: titleFont * 1.15 } };
    }
    const n = Math.max(0, Math.floor(summaryLines));
    const lineH = (h - pad * 2) / (2 + n);
    // 摘要字級不超過行高（多行摘要時避免行距重疊）
    const summaryFont = Math.max(minFont, Math.min(h * cfg.summaryFontRatio, lineH / 1.15));
    return {
        mode, avatar, titleFont, nameFont, summaryFont, badge: null,
        title: { x: textX, y: pad + lineH * (n + 1), width: textW, height: lineH },
        name: { x: textX, y: pad + lineH * n, width: textW, height: lineH },
        summary: n > 0 ? { x: textX, y: pad, width: textW, height: lineH * n } : null,
    };
}

/**
 * 彈卡位置：卡的水平中心對齊槽中心，下緣停在底排上緣之上，左右夾在畫面內。
 * rowLeftWorld 為底排左緣在畫面上的 x（設計單位），回傳相對底排左下角的座標。
 */
export function supportCardRect(slot: SupportRect, rowHeight: number, rowLeftWorld: number, screenWidthUnits: number, cardW: number, cardH: number, gap: number): SupportRect {
    const width = Math.min(cardW, screenWidthUnits);
    let x = slot.x + slot.width / 2 - width / 2;
    const worldLeft = rowLeftWorld + x;
    if (worldLeft < 0) x -= worldLeft;
    const overflow = rowLeftWorld + x + width - screenWidthUnits;
    if (overflow > 0) x -= overflow;
    return { x, y: rowHeight + gap, width, height: cardH };
}

/** 英日文且右下角有發動／冷卻鈕時，彈卡用的尺寸（卡寬高為基準像素；maxHeightRatio 是可占畫面高度比例） */
export interface SupportCardSize { width: number; height: number; maxHeightRatio: number; longText: boolean }

/**
 * 彈卡尺寸（PROG-2-11117）：英日內文行數多，發動鈕又占掉底部，原尺寸會把後段裁掉，
 * 這兩種語系改用較寬較高的卡；其他情況維持原尺寸。
 */
export function supportCardSize(cfg: Pick<BattleSupportRowConfig, 'cardWidth' | 'cardHeight' | 'cardWidthLong' | 'cardHeightLong'>, locale: string, hasButton: boolean): SupportCardSize {
    const longText = hasButton && (locale === 'ja' || locale === 'en');
    return longText
        ? { width: cfg.cardWidthLong, height: cfg.cardHeightLong, maxHeightRatio: 0.66, longText }
        : { width: cfg.cardWidth, height: cfg.cardHeight, maxHeightRatio: 0.5, longText };
}

/** 彈卡內「發動」鈕只在主動技就緒時出現（規格 §2.6.4） */
export function supportCardShowsActivate(view: SupportSlotView): boolean {
    return view.state === 'filled' && view.ready;
}

/** 冷卻中的發動鈕：灰階禁用並顯示剩餘回合（規格 §8.1.1／待決 A-3 建議）；就緒、沒有主動技、失能都不是這個狀態 */
export function supportCardShowsCooling(view: SupportSlotView): boolean {
    return view.state === 'filled' && view.cooldownProgress !== null && !view.ready;
}

/** 彈卡能不能開：空槽點了沒反應；其餘（含失能，卡內說明原因）都能開 */
export function supportSlotOpensCard(view: SupportSlotView): boolean {
    return view.state !== 'empty' && !!view.general;
}

/** 彈卡各行文字（全 i18n）；失能時第一行改說明原因 */
export function supportCardLines(t: SupportTranslate, view: SupportSlotView): string[] {
    const g = view.general;
    if (!g) return [];
    const lines: string[] = [];
    if (view.disabledReason) lines.push(t('battle.support.card.disabled', view.disabledReason));
    const stat = (v: number | undefined): string => (v === undefined ? '-' : String(Math.round(v)));
    lines.push(t('battle.support.card.stats', stat(g.str), stat(g.lea), stat(g.int), stat(g.pol)));
    if (view.summary) lines.push(view.summary);
    const tactics = (g.tactics ?? []).filter((x) => x.length > 0);
    lines.push(t('battle.support.card.tactics', tactics.length > 0 ? tactics.join('、') : t('battle.support.card.none')));
    const buffs = (g.buffs ?? []).filter((x) => x.length > 0);
    lines.push(t('battle.support.card.buffs', buffs.length > 0 ? buffs.join('、') : t('battle.support.card.none')));
    if (view.activeSkillName) lines.push(t('battle.support.card.activeSkill', view.activeSkillName));
    if (view.cooldownProgress !== null && !view.ready) lines.push(t('battle.support.card.cooling'));
    return lines;
}

/** 單行字串在指定字級下的估寬（全形字為 1 個字級、半形為 0.55 個字級） */
export function measureSupportText(text: string, fontSize: number): number {
    let w = 0;
    for (const ch of text) w += ch.charCodeAt(0) > 0x2e80 ? fontSize : fontSize * 0.55;
    return w;
}

/** 單行字串依字級與可用寬截字加省略號（以全形字為 1、半形為 0.55 估寬）；不撐破槽寬 */
export function clipTextToWidth(text: string, fontSize: number, maxWidth: number): string {
    if (maxWidth <= 0 || fontSize <= 0) return '';
    const widthOf = (s: string): number => measureSupportText(s, fontSize);
    if (widthOf(text) <= maxWidth) return text;
    const chars = Array.from(text);
    while (chars.length > 0 && widthOf(chars.join('') + '…') > maxWidth) chars.pop();
    return chars.length > 0 ? chars.join('') + '…' : '…';
}

/**
 * 縮字不截字（規格 §2.6.2：環境數值不得以省略號截斷，窄螢幕改縮字）。
 * 從 baseFont 往下縮（每步 0.5 單位），直到所有行都放得進 maxWidth 或到 minFont 為止；回傳字級。
 * 到 minFont 仍放不下時回傳 minFont，由呼叫端決定（底排會以 CLAMP 切掉溢出，不加省略號）。
 */
export function fitSupportFontSize(lines: readonly string[], baseFont: number, maxWidth: number, minFont: number): number {
    const fits = (font: number): boolean => lines.every((line) => measureSupportText(line, font) <= maxWidth);
    let font = baseFont;
    while (font > minFont && !fits(font)) font = Math.max(minFont, font - 0.5);
    return font;
}
