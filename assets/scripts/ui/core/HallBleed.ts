// @spec-source → 總PM 12/27 15:50 第 1 項：大廳背景鋪到螢幕最上與最下
/**
 * HallBleed — 告訴網頁外框「大廳背景圖現在畫在畫布哪裡」，外框把它接到上下安全區。
 * 不改畫布大小與版面；沒有外框（原生、測試）什麼都不做。
 */
export interface HallBleedState {
    season: 'spring' | 'summer' | 'autumn' | 'winter';
    /** 背景圖相對畫布的位置與大小（比例，左上為原點） */
    rect: { left: number; top: number; width: number; height: number };
    /** 夜色濃度 0～1 */
    shade: number;
    /** 邊底圖資料夾（相對網頁根目錄，結尾含 /）；不給＝大廳 hall-bleed/。大街用 street-bleed/ */
    dir?: string;
}

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
// 與畫布夜色層（中心到邊緣 0.55～0.63）相近
const NIGHT_SHADE = 0.6;

/** view＝可視大小；bg＝背景節點大小與中心的 y（原點在畫面中心、向上為正）。量不到回 null */
export function hallBleedState(
    view: { width: number; height: number }, bg: { width: number; height: number; y: number }, season: number, night: boolean,
): HallBleedState | null {
    const name = SEASONS[season - 1];
    if (!name || !(view.width > 0 && view.height > 0 && bg.width > 0 && bg.height > 0)) return null;
    return {
        season: name,
        rect: {
            left: (view.width - bg.width) / 2 / view.width,
            top: (view.height / 2 - bg.y - bg.height / 2) / view.height,
            width: bg.width / view.width,
            height: bg.height / view.height,
        },
        shade: night ? NIGHT_SHADE : 0,
    };
}

/** 大街長街底圖的邊：同一支 hallBleedState，只換圖的資料夾；大街只在直拿時用（同大廳） */
export function streetBleedState(
    view: { width: number; height: number }, bg: { width: number; height: number; y: number }, season: number,
): HallBleedState | null {
    const state = hallBleedState(view, bg, season, false);
    return state ? { ...state, dir: STREET_BLEED_DIR, shade: 0 } : null;
}
export const STREET_BLEED_DIR = 'street-bleed/';

/** 不在大廳節點下、或不算整頁，但會蓋住大廳的畫面：開著時背景層要收掉 */
const COVERING_NODES: ReadonlySet<string> = new Set(['RewardScreen', 'MissionResultScreen', 'SeasonNewsPopup', 'DomesticOutcomeView', 'PayrollGiftPanel']);

export function coversHallBleed(name: string): boolean {
    return COVERING_NODES.has(name) || name.startsWith('UiPopup:') || name.startsWith('UiConfirm');
}

type Frame = { __uiFrame?: { setHallBleed(state: HallBleedState | null): void; setLobbyFrame?(on: boolean): void } };
let sent = 'null';

/** 有變才送；外框還沒裝好時不記，下一輪再送 */
export function sendHallBleed(state: HallBleedState | null): void {
    const hook = (globalThis as unknown as { window?: Frame }).window?.__uiFrame;
    if (!hook) return;
    const next = JSON.stringify(state);
    if (next === sent) return;
    sent = next;
    hook.setHallBleed(state);
}

/** 大廳場景進出：直拿 iPhone 只有大廳用較小的上緣留白 */
export function setLobbyFrame(on: boolean): void {
    (globalThis as unknown as { window?: Frame }).window?.__uiFrame?.setLobbyFrame?.(on);
}
