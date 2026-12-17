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
    /** 理想位置放不下時的後備擺放（PROG-2-ID） */
    fallback: CoachFallback;
}
/**
 * 後備擺放：理想區域（region／forbidden／HUD 文字）放不下時，展開卡仍必須出現。
 * 只有「不可蓋」清單（部署帶、按鈕、keepClearNodes 開頭的節點）是硬限制，其餘 HUD 只求蓋得最少。
 */
export interface CoachFallback {
    /** 偏好的卡片左上角（畫面寬高比例）；蓋住面積相同時取最靠近者 */
    prefer: { x: number; y: number };
    /** 尺寸候選，依序嘗試 */
    cards: CoachCardSize[];
    /** 節點名稱開頭符合者不可蓋（部署兵卡、指令鈕區） */
    keepClearNodes: string[];
    /** 超過畫面面積此比例的節點視為容器或遮罩，不列入不可蓋 */
    maxKeepClearAreaRatio: number;
}
export const DEFAULT_COACH_PLACEMENT: CoachPlacementConfig = {
    anchor: 'bottom-left',
    margin: 16,
    step: 16,
    region: { x: 0, y: 0, width: 0.56, height: 1 },
    forbidden: [{ x: 0.3, y: 0.3, width: 0.45, height: 0.3 }, { x: 0.415, y: 0.66, width: 0.07, height: 0.18 }],
    cards: [
        { widthRatio: 0.34, minWidth: 360, maxWidth: 720, height: 124 },
        { widthRatio: 0.26, minWidth: 360, maxWidth: 480, height: 154 },
    ],
    tabHintKeys: ['battle.guide.step.deploy'],
    blockedZone: { x: 0.0, y: 0.4, width: 0.55, height: 0.48 },
    blockedZoneKeys: ['battle.guide.step.deploy', 'battle.guide.sight.*'],
    fallback: {
        prefer: { x: 0.15, y: 0.2 },
        cards: [
            { widthRatio: 0.34, minWidth: 360, maxWidth: 720, height: 214 },
            { widthRatio: 0.34, minWidth: 360, maxWidth: 720, height: 154 },
            { widthRatio: 0.26, minWidth: 360, maxWidth: 480, height: 124 },
        ],
        keepClearNodes: ['TigerTallyRoot', 'TallyCard', 'ActionCommandRoot', 'BattleHudScreen_button_1'],
        maxKeepClearAreaRatio: 0.2,
    },
};
const COACH_ANCHORS: readonly CoachAnchor[] = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function parseRatioRect(raw: unknown): CoachRatioRect | null {
    const r = raw as Partial<CoachRatioRect> | null;
    if (!r || !finite(r.x) || !finite(r.y) || !finite(r.width) || !finite(r.height)) return null;
    if (r.width <= 0 || r.height <= 0 || r.x < 0 || r.y < 0 || r.x + r.width > 1.0001 || r.y + r.height > 1.0001) return null;
    return { x: r.x, y: r.y, width: r.width, height: r.height };
}
const validCards = (cards: unknown): cards is CoachCardSize[] => Array.isArray(cards) && cards.length > 0
    && (cards as CoachCardSize[]).every(k => !!k && finite(k.widthRatio) && finite(k.minWidth) && finite(k.maxWidth) && finite(k.height) && k.widthRatio > 0 && k.height > 0);
/** 後備設定壞掉只換回後備預設，不影響其他欄位 */
function parseFallback(raw: unknown): CoachFallback {
    const f = raw as Partial<CoachFallback> | null | undefined;
    return f && f.prefer && finite(f.prefer.x) && finite(f.prefer.y) && validCards(f.cards)
        && Array.isArray(f.keepClearNodes) && f.keepClearNodes.every(k => typeof k === 'string' && k.length > 0)
        && finite(f.maxKeepClearAreaRatio) ? f as CoachFallback : DEFAULT_COACH_PLACEMENT.fallback;
}
/** 把載入的 JSON 轉成設定；任何一項不合法就整份退回預設（寧可用已驗證的預設，也不半套套用） */
export function parseCoachPlacementConfig(raw: unknown): CoachPlacementConfig {
    const c = raw as Partial<CoachPlacementConfig> | null;
    if (!c || !COACH_ANCHORS.includes(c.anchor as CoachAnchor) || !finite(c.margin) || !finite(c.step) || c.step < 4) return DEFAULT_COACH_PLACEMENT;
    const region = parseRatioRect(c.region);
    if (!region || !Array.isArray(c.forbidden) || !validCards(c.cards)) return DEFAULT_COACH_PLACEMENT;
    const forbidden = c.forbidden.map(parseRatioRect);
    if (forbidden.some(f => !f)) return DEFAULT_COACH_PLACEMENT;
    const cards = c.cards;
    const tabHintKeys = Array.isArray(c.tabHintKeys) && c.tabHintKeys.every(k => typeof k === 'string') ? c.tabHintKeys : DEFAULT_COACH_PLACEMENT.tabHintKeys;
    const blockedZone = c.blockedZone === undefined ? DEFAULT_COACH_PLACEMENT.blockedZone : parseRatioRect(c.blockedZone);
    if (c.blockedZone !== null && c.blockedZone !== undefined && !blockedZone) return DEFAULT_COACH_PLACEMENT;
    const blockedZoneKeys = Array.isArray(c.blockedZoneKeys) && c.blockedZoneKeys.every(k => typeof k === 'string') ? c.blockedZoneKeys : DEFAULT_COACH_PLACEMENT.blockedZoneKeys;
    return { anchor: c.anchor as CoachAnchor, margin: c.margin, step: c.step, region, forbidden: forbidden as CoachRatioRect[], cards, tabHintKeys, blockedZone, blockedZoneKeys, fallback: parseFallback(c.fallback) };
}
const toRect = (r: CoachRatioRect, width: number, height: number): CoachRect =>
    ({ x: r.x * width, y: r.y * height, width: r.width * width, height: r.height * height });
/** 目前提示步驟要避開的部署帶（畫面座標）；其他步驟回傳空陣列 */
export function coachBlockedZoneRects(cfg: CoachPlacementConfig, hintKey: string | null | undefined, width: number, height: number): CoachRect[] {
    if (!cfg.blockedZone || !hintKey || !cfg.blockedZoneKeys.some(k => k.endsWith('*') ? hintKey.startsWith(k.slice(0, -1)) : k === hintKey)) return []; // 結尾 * ＝ 前綴比對（PROG-2-11601 新鮮感提示整批共用）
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

/** 這個節點是否列入後備擺放的「不可蓋」清單：任何按鈕，或名稱開頭在 keepClearNodes 內 */
export function coachIsKeepClear(name: string, isButton: boolean, r: CoachRect, width: number, height: number, cfg: CoachPlacementConfig): boolean {
    if (r.width <= 0 || r.height <= 0 || r.width * r.height > width * height * cfg.fallback.maxKeepClearAreaRatio) return false;
    return isButton || cfg.fallback.keepClearNodes.some(prefix => name.startsWith(prefix));
}
const overlapArea = (a: CoachRect, b: CoachRect): number =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
    * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
/** 掃描格點（含最末端，避免步距跳過貼邊空位） */
function steps(from: number, to: number, step: number): number[] {
    const out: number[] = [];
    for (let v = from; v < to; v += step) out.push(v);
    out.push(Math.max(from, to));
    return out;
}
/**
 * 後備擺放，一定回傳畫面內的位置：
 * 依序試各尺寸，取不碰 keepClear 且蓋住 soft（HUD 文字、禁放區）面積最小者；
 * 全部尺寸都躲不開時，取蓋住 keepClear 面積最小者。
 * previous 仍可用就沿用，避免飄字出現消失時卡片跳來跳去。
 */
export function coachFallbackPlacement(width: number, height: number, keepClear: readonly CoachRect[], soft: readonly CoachRect[],
    cfg: CoachPlacementConfig = DEFAULT_COACH_PLACEMENT, previous: CoachRect | null = null): CoachRect {
    if (previous && inside(previous, { x: 0, y: 0, width, height }) && !keepClear.some(o => coachRectsOverlap(previous, o))) return previous;
    const covered = [...soft, ...cfg.forbidden.map(f => toRect(f, width, height))];
    const px = cfg.fallback.prefer.x * width, py = cfg.fallback.prefer.y * height;
    let leastBad: CoachRect = { x: 0, y: 0, width: 0, height: 0 };
    let leastBadArea = Infinity;
    for (const card of cfg.fallback.cards) {
        const w = Math.min(width - 2 * cfg.margin, Math.max(card.minWidth, Math.min(card.maxWidth, width * card.widthRatio)));
        const h = Math.min(height - 2 * cfg.margin, card.height);
        let best: CoachRect | null = null;
        let bestArea = Infinity, bestDistance = Infinity;
        for (const y of steps(cfg.margin, height - cfg.margin - h, cfg.step)) {
            for (const x of steps(cfg.margin, width - cfg.margin - w, cfg.step)) {
                const r = { x, y, width: w, height: h };
                if (keepClear.some(o => coachRectsOverlap(r, o))) {
                    const bad = keepClear.reduce((sum, o) => sum + overlapArea(r, o), 0);
                    if (bad < leastBadArea) { leastBad = r; leastBadArea = bad; }
                    continue;
                }
                const area = covered.reduce((sum, o) => sum + overlapArea(r, o), 0);
                const distance = (x - px) ** 2 + (y - py) ** 2;
                if (area < bestArea || (area === bestArea && distance < bestDistance)) { best = r; bestArea = area; bestDistance = distance; }
            }
        }
        if (best) return best;
    }
    return leastBad;
}

export const BATTLE_HUD_REGIONS: ReadonlySet<string> = new Set(['BattleHudScreen_div_1', 'TopBar', 'ProgressBars', 'FortressBarsPlate',
    'TigerTallyRoot', 'SidePanelRoot', 'ActionCommandRoot', 'BattleHudScreen_div_122',
    'BattleHudScreen_button_1', 'DeployRoot', 'DeployPanelRoot', 'SummaryBand', 'WisdomColumn']);
/** 保護場上所有可見標籤（含 TileBuff_ 的生命加成）；透明全畫布與裁切外文字不算整片遮擋。 */
export function battleCoachIsObstacle(name: string, r: CoachRect, width: number, height: number, isLabel = false): boolean {
    if (r.width >= width * 0.98 && r.height >= height * 0.98) return false;
    return BATTLE_HUD_REGIONS.has(name) || (isLabel && r.x < width && r.x + r.width > 0 && r.y < height && r.y + r.height > 0);
}

/**
 * 教學卡卡高隨內容（不寫死）：依文字估算行數，卡高剛好放得下全文（短文字會縮小），但不超過畫面可用高度。
 * 字寬以字級比例估（CJK 約滿字級、拉丁字母約半字級）；估得不準的部分由文字 Label 的 SHRINK 收尾。
 */
export interface CoachTextFit { fontSize: number; lineHeight: number; chromeHeight: number; insetX: number; cjkWidthRatio: number; latinWidthRatio: number }
export const DEFAULT_COACH_TEXT_FIT: CoachTextFit = { fontSize: 22, lineHeight: 30, chromeHeight: 64, insetX: 32, cjkWidthRatio: 1, latinWidthRatio: 0.55 };
export function coachTextLineCount(text: string, widthPx: number, fit: CoachTextFit = DEFAULT_COACH_TEXT_FIT): number {
    const avail = Math.max(1, widthPx - fit.insetX);
    let lines = 1, used = 0;
    for (const ch of Array.from(text)) {
        if (ch === '\n') { lines++; used = 0; continue; }
        const cw = fit.fontSize * ((ch.codePointAt(0) ?? 0) > 0x2e80 ? fit.cjkWidthRatio : fit.latinWidthRatio);
        if (used + cw > avail && used > 0) { lines++; used = 0; }
        used += cw;
    }
    return lines;
}
export function fitCoachCardsToText(cards: readonly CoachCardSize[], text: string, width: number, height: number, margin: number,
    fit: CoachTextFit = DEFAULT_COACH_TEXT_FIT): CoachCardSize[] {
    const cap = Math.max(0, height - 2 * margin);
    return cards.map(card => {
        const w = Math.min(card.maxWidth, Math.max(card.minWidth, width * card.widthRatio));
        const need = coachTextLineCount(text, w, fit) * fit.lineHeight + fit.chromeHeight;
        // 卡高跟著字數走：一行字就只佔一行字＋按鈕列的高度（設定檔的 height 只當沒有文字時的下限參考，不再撐高）
        return { ...card, height: Math.min(cap, need) };
    });
}
/** 依目前文字與畫面大小，回傳卡高已夠放全文的擺放設定（理想與後備兩組都套用） */
export function fitCoachPlacementToText(cfg: CoachPlacementConfig, text: string, width: number, height: number): CoachPlacementConfig {
    return {
        ...cfg,
        cards: fitCoachCardsToText(cfg.cards, text, width, height, cfg.margin),
        fallback: { ...cfg.fallback, cards: fitCoachCardsToText(cfg.fallback.cards, text, width, height, cfg.margin) },
    };
}
