/** UI座標（左上原點）：只在沒有HUD的空位放教學；沒有空位便退成可展開頁籤。 */
export interface CoachRect { x: number; y: number; width: number; height: number }
export function coachRectsOverlap(a: CoachRect, b: CoachRect): boolean {
    return a.x < b.x + b.width + 8 && a.x + a.width + 8 > b.x
        && a.y < b.y + b.height + 8 && a.y + a.height + 8 > b.y;
}
/**
 * 收起後的「展開教學」頁籤（QA 11/25）：以前從 y=184 往下找空位，空位就在棋盤正上方，
 * 紅色頁籤蓋住單位血條。改成固定釘在標題列（回合數與戰場名稱之間），不佔棋盤。
 * 數值集中在這裡：COACH_TAB_*。
 */
export const COACH_TAB_WIDTH = 144;
export const COACH_TAB_HEIGHT = 60;
export const COACH_TAB_TOP = 12;
export const COACH_TAB_LEFT = 190;
/** 標題列高度（頁籤必須完整落在這個高度內）。頂端起算、寬度過半的整條 TopBar 區塊不算障礙，只避開上面的文字 */
export const COACH_TITLE_BAND = 96;
/** 視為「整條 TopBar」的最大高度；更高的寬幅區塊（例如整片遮罩）仍是障礙 */
export const COACH_TOPBAR_MAX_HEIGHT = 200;

/** 頁籤釘在標題列；該位置被標籤（非整條標題列）擋住或畫面太窄時回 null，由呼叫端退回掃描 */
export function coachTabPlacement(width: number, obstacles: readonly CoachRect[]): CoachRect | null {
    const r = { x: COACH_TAB_LEFT, y: COACH_TAB_TOP, width: COACH_TAB_WIDTH, height: COACH_TAB_HEIGHT };
    if (r.x + r.width > width - 16) return null;
    const blockers = obstacles.filter(o => !(o.width >= width * 0.5 && o.y <= COACH_TAB_TOP && o.height <= COACH_TOPBAR_MAX_HEIGHT));
    return blockers.some(o => coachRectsOverlap(r, o)) ? null : r;
}
/**
 * 教學浮窗的擺放資料（assets/resources/data/battle-coach-placement.json，PROG-2-10061）。
 * 位置只用「錨點＋相對比例區域」表達，不寫死座標，日後改直式或手機橫式只換資料：
 *   anchor     浮窗貼哪個角；掃描由該角往外找第一個沒被擋住的位置
 *   region     允許放置的區域（畫面寬高的比例）；右下拇指區與下緣操作鈕留在區域之外
 *   forbidden  區域內另外禁放的矩形（比例），例如接戰區核心
 *   cards      展開卡的尺寸候選（寬度比例夾在 min／max；高度為設計像素），依序嘗試
 *   tabHintKeys 預設收成小頁籤的步驟（部署步驟要拖兵卡，卡片不可蓋住左下部署格）
 *   blockedZone 棋盤部署帶（比例）：只在 blockedZoneKeys 列出的步驟當成障礙，展開卡不得蓋住它（
 *               部署時蓋住 lane 格會讓拖放失敗）；region 放寬到整個左半，讓卡可以往上讓
 * 解析失敗或缺欄位時退回 DEFAULT_COACH_PLACEMENT（兩者由單元測試鎖定一致）。
 */
export type CoachAnchor = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
export interface CoachRatioRect { x: number; y: number; width: number; height: number }
export interface CoachCardSize { widthRatio: number; minWidth: number; maxWidth: number; height: number }
export interface CoachPlacementConfig {
    anchor: CoachAnchor;
    margin: number;
    step: number;
    region: CoachRatioRect;
    forbidden: CoachRatioRect[];
    cards: CoachCardSize[];
    /** 這些提示 key 的步驟預設收成小頁籤（例如部署要拖兵卡到左下格，不能被卡片蓋住）；玩家按頁籤可展開 */
    tabHintKeys: string[];
    /** 部署帶（比例矩形）；null 表示不設 */
    blockedZone: CoachRatioRect | null;
    /** 哪些提示步驟要避開 blockedZone */
    blockedZoneKeys: string[];
    /** 小螢幕版型（PROG-2-11098） */
    compactScreen: CoachCompactScreen;
}
/**
 * 小螢幕（實際像素／設計像素低於 belowScale）：展開卡改成貼底的一列，蓋在底排軍師資訊列上、不蓋棋盤；
 * 四顆鈕與收起頁籤的實高 = touchPx。widthRatio 為卡片右緣上限（畫面寬比例），tabLeftRatio 為頁籤左緣。
 */
export interface CoachCompactScreen { belowScale: number; touchPx: number; widthRatio: number; margin: number; tabLeftRatio: number }
export const COACH_CARD_BUTTONS = 4;
/** 貼底卡的文字區最小寬（設計 px），放不下就退回頁籤 */
export const COACH_COMPACT_MIN_TEXT = 300;
export const DEFAULT_COACH_PLACEMENT: CoachPlacementConfig = {
    anchor: 'bottom-left',
    margin: 16,
    step: 16,
    region: { x: 0, y: 0, width: 0.56, height: 1 },
    forbidden: [{ x: 0.3, y: 0.3, width: 0.45, height: 0.3 }],
    cards: [
        { widthRatio: 0.34, minWidth: 360, maxWidth: 720, height: 124 },
        { widthRatio: 0.26, minWidth: 360, maxWidth: 480, height: 154 },
    ],
    tabHintKeys: ['battle.guide.step.deploy'],
    blockedZone: { x: 0.2, y: 0.4, width: 0.35, height: 0.48 },
    blockedZoneKeys: ['battle.guide.step.deploy'],
    compactScreen: { belowScale: 0.5, touchPx: 48, widthRatio: 0.8, margin: 8, tabLeftRatio: 0.155 },
};
const COACH_ANCHORS: readonly CoachAnchor[] = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function parseRatioRect(raw: unknown): CoachRatioRect | null {
    const r = raw as Partial<CoachRatioRect> | null;
    if (!r || !finite(r.x) || !finite(r.y) || !finite(r.width) || !finite(r.height)) return null;
    if (r.width <= 0 || r.height <= 0 || r.x < 0 || r.y < 0 || r.x + r.width > 1.0001 || r.y + r.height > 1.0001) return null;
    return { x: r.x, y: r.y, width: r.width, height: r.height };
}
/** 把載入的 JSON 轉成設定；任何一項不合法就整份退回預設（寧可用已驗證的預設，也不半套套用） */
export function parseCoachPlacementConfig(raw: unknown): CoachPlacementConfig {
    const c = raw as Partial<CoachPlacementConfig> | null;
    if (!c || !COACH_ANCHORS.includes(c.anchor as CoachAnchor) || !finite(c.margin) || !finite(c.step) || c.step < 4) return DEFAULT_COACH_PLACEMENT;
    const region = parseRatioRect(c.region);
    if (!region || !Array.isArray(c.forbidden) || !Array.isArray(c.cards) || !c.cards.length) return DEFAULT_COACH_PLACEMENT;
    const forbidden = c.forbidden.map(parseRatioRect);
    if (forbidden.some(f => !f)) return DEFAULT_COACH_PLACEMENT;
    const cards = c.cards as CoachCardSize[];
    if (cards.some(k => !k || !finite(k.widthRatio) || !finite(k.minWidth) || !finite(k.maxWidth) || !finite(k.height) || k.widthRatio <= 0 || k.height <= 0)) return DEFAULT_COACH_PLACEMENT;
    const tabHintKeys = Array.isArray(c.tabHintKeys) && c.tabHintKeys.every(k => typeof k === 'string') ? c.tabHintKeys : DEFAULT_COACH_PLACEMENT.tabHintKeys;
    const blockedZone = c.blockedZone === undefined ? DEFAULT_COACH_PLACEMENT.blockedZone : parseRatioRect(c.blockedZone);
    if (c.blockedZone !== null && c.blockedZone !== undefined && !blockedZone) return DEFAULT_COACH_PLACEMENT;
    const blockedZoneKeys = Array.isArray(c.blockedZoneKeys) && c.blockedZoneKeys.every(k => typeof k === 'string') ? c.blockedZoneKeys : DEFAULT_COACH_PLACEMENT.blockedZoneKeys;
    const s = c.compactScreen;
    const compactScreen = s && [s.belowScale, s.touchPx, s.widthRatio, s.margin, s.tabLeftRatio].every(finite) ? s : DEFAULT_COACH_PLACEMENT.compactScreen;
    return { anchor: c.anchor as CoachAnchor, margin: c.margin, step: c.step, region, forbidden: forbidden as CoachRatioRect[], cards, tabHintKeys, blockedZone, blockedZoneKeys, compactScreen };
}
export function isCompactCoachScreen(screenScale: number, cfg: CoachPlacementConfig): boolean {
    return screenScale > 0 && screenScale < cfg.compactScreen.belowScale;
}
/** 小螢幕觸控邊長（設計 px） */
export const coachTouchSide = (screenScale: number, cfg: CoachPlacementConfig): number => Math.ceil(cfg.compactScreen.touchPx / screenScale);
/** 小螢幕收起頁籤：貼頂、讓出左側虎符列 */
export function compactCoachTab(width: number, screenScale: number, cfg: CoachPlacementConfig): CoachRect {
    const side = coachTouchSide(screenScale, cfg);
    return { x: width * cfg.compactScreen.tabLeftRatio, y: 0, width: Math.max(COACH_TAB_WIDTH, side), height: side };
}
/** 小螢幕展開卡：貼底一列；右緣不超過 widthRatio，也不壓到同高度的指令鈕（keepClear）。太窄回 null */
export function compactCoachCard(width: number, height: number, screenScale: number, keepClear: readonly CoachRect[],
    cfg: CoachPlacementConfig): CoachRect | null {
    const { margin, widthRatio } = cfg.compactScreen;
    const side = coachTouchSide(screenScale, cfg);
    const h = side + 2 * margin;
    const y = height - h;
    const right = Math.min(width * widthRatio, ...keepClear.filter(r => r.y + r.height > y).map(r => r.x - margin));
    const w = right - margin;
    if (w < COACH_CARD_BUTTONS * (side + margin) + COACH_COMPACT_MIN_TEXT) return null;
    return { x: margin, y, width: w, height: h };
}
/** 貼底卡內部：文字在左，四顆方鈕靠右排成一列（皆為相對卡片左緣／下緣的距離） */
export function compactCoachInner(cardWidth: number, side: number, margin: number): { textRight: number; buttonLefts: number[] } {
    const first = cardWidth - COACH_CARD_BUTTONS * (side + margin);
    return { textRight: cardWidth - first + margin, buttonLefts: Array.from({ length: COACH_CARD_BUTTONS }, (_, i) => first + i * (side + margin)) };
}
const toRect = (r: CoachRatioRect, width: number, height: number): CoachRect =>
    ({ x: r.x * width, y: r.y * height, width: r.width * width, height: r.height * height });
/** 目前提示步驟要避開的部署帶（畫面座標）；其他步驟回傳空陣列 */
export function coachBlockedZoneRects(cfg: CoachPlacementConfig, hintKey: string | null | undefined, width: number, height: number): CoachRect[] {
    if (!cfg.blockedZone || !hintKey || !cfg.blockedZoneKeys.includes(hintKey)) return [];
    return [toRect(cfg.blockedZone, width, height)];
}
const inside = (r: CoachRect, area: CoachRect): boolean =>
    r.x >= area.x - 0.5 && r.y >= area.y - 0.5 && r.x + r.width <= area.x + area.width + 0.5 && r.y + r.height <= area.y + area.height + 0.5;

/** 展開卡：由錨點角往外掃描，第一個完整落在允許區域、避開禁放區與 HUD 障礙物的位置；沒有則 null */
function scanAnchored(width: number, height: number, obstacles: readonly CoachRect[], cfg: CoachPlacementConfig): CoachRect | null {
    const area = toRect(cfg.region, width, height);
    const blocked = [...obstacles, ...cfg.forbidden.map(f => toRect(f, width, height))];
    const fromBottom = cfg.anchor.startsWith('bottom');
    const fromLeft = cfg.anchor.endsWith('left');
    for (const card of cfg.cards) {
        const w = Math.min(card.maxWidth, Math.max(card.minWidth, width * card.widthRatio));
        const h = card.height;
        if (w + 2 * cfg.margin > area.width || h + 2 * cfg.margin > area.height) continue;
        const left = area.x + cfg.margin, right = area.x + area.width - cfg.margin - w;
        const top = area.y + cfg.margin, bottom = area.y + area.height - cfg.margin - h;
        for (let y = fromBottom ? bottom : top; fromBottom ? y >= top - 0.5 : y <= bottom + 0.5; y += fromBottom ? -cfg.step : cfg.step) {
            for (let x = fromLeft ? left : right; fromLeft ? x <= right + 0.5 : x >= left - 0.5; x += fromLeft ? cfg.step : -cfg.step) {
                const r = { x, y, width: w, height: h };
                if (inside(r, area) && !blocked.some(o => coachRectsOverlap(r, o))) return r;
            }
        }
    }
    return null;
}
export function battleCoachPlacement(width: number, height: number, obstacles: readonly CoachRect[], minimized = false,
    config: CoachPlacementConfig = DEFAULT_COACH_PLACEMENT): CoachRect | null {
    if (minimized) {
        const tab = coachTabPlacement(width, obstacles);
        if (tab) return tab;
        // 收起頁籤釘不上標題列時，退回同一個錨點角找小空位（不再獨立寫死位置）
        return scanAnchored(width, height, obstacles, {
            ...config, region: { x: 0, y: 0, width: 1, height: 1 }, forbidden: [],
            cards: [{ widthRatio: COACH_TAB_WIDTH / Math.max(1, width), minWidth: COACH_TAB_WIDTH, maxWidth: COACH_TAB_WIDTH, height: COACH_TAB_HEIGHT }],
        });
    }
    return scanAnchored(width, height, obstacles, config);
}

export const BATTLE_HUD_REGIONS: ReadonlySet<string> = new Set(['BattleHudScreen_div_1', 'TopBar', 'ProgressBars', 'FortressBarsPlate',
    'TigerTallyRoot', 'SidePanelRoot', 'ActionCommandRoot', 'BattleHudScreen_div_122',
    'BattleHudScreen_button_1', 'DeployRoot', 'DeployPanelRoot', 'SummaryBand', 'WisdomColumn']);
/** 保護場上所有可見標籤（含 TileBuff_ 的生命加成）；透明全畫布與裁切外文字不算整片遮擋。 */
export function battleCoachIsObstacle(name: string, r: CoachRect, width: number, height: number, isLabel = false): boolean {
    if (r.width >= width * 0.98 && r.height >= height * 0.98) return false;
    return BATTLE_HUD_REGIONS.has(name) || (isLabel && r.x < width && r.x + r.width > 0 && r.y < height && r.y + r.height > 0);
}
