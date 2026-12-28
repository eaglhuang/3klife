// 直屏大頭版：戰場「視角」（斜角／正面）的純狀態計算。
// 開關預設關；關閉時永遠是斜角，與現行戰場相同。
// 只管看的角度，不碰兵數、傷害、結算；戰鬥狀態不經過這裡。
// 本檔不 import 任何模組（只用 globalThis 取裝置儲存），偏好只存裝置，不進遊戲存檔。

/** 大頭版視角開關（段①「視角鈕」；預設關，驗收前不開） */
export const BIGHEAD_VIEW_SWITCH = { enabled: false };

export type BattleViewMode = 'angled' | 'front';

/** 視角偏好的裝置儲存鍵（localStorage；不是遊戲存檔欄位） */
export const BIGHEAD_VIEW_PREF_KEY = '3klife.bigheadViewMode';

/** 視角鈕的尺寸與間距（設計座標）：右上、選單鈕正下方（PM 裁決）；寬高皆 ≥ 44；gap 為與選單鈕下緣的距離。 */
export const BIGHEAD_VIEW_BUTTON = { width: 170, height: 56, gap: 8 } as const;

/** 矩形（設計座標，左上為原點，同 BattlePhoneLayout）。 */
export interface BigHeadRect { x: number; y: number; w: number; h: number }

/** 由選單鈕矩形算視角鈕矩形：右緣對齊選單右緣，上緣 = 選單下緣 + gap。 */
export function bigHeadViewRect(menu: BigHeadRect): BigHeadRect {
  return {
    x: menu.x + menu.w - BIGHEAD_VIEW_BUTTON.width,
    y: menu.y + menu.h + BIGHEAD_VIEW_BUTTON.gap,
    w: BIGHEAD_VIEW_BUTTON.width,
    h: BIGHEAD_VIEW_BUTTON.height,
  };
}

/** 切換視角後的縮放值（PM 裁決 f-3：按視角時縮放重設為 1） */
export const BIGHEAD_VIEW_SWITCH_ZOOM = 1;

/** 切換視角後的縮放值。 */
export function zoomAfterViewSwitch(): number {
  return BIGHEAD_VIEW_SWITCH_ZOOM;
}

/**
 * 按一下「視角」後的模式。
 * 開關關：一律斜角。演出中（busy）不切，維持原模式（試玩 L198 的規則）。
 */
export function toggleBattleViewMode(
  current: BattleViewMode,
  options: { enabled?: boolean; busy?: boolean } = {},
): BattleViewMode {
  const enabled = options.enabled ?? BIGHEAD_VIEW_SWITCH.enabled;
  if (!enabled) return 'angled';
  if (options.busy) return current;
  return current === 'angled' ? 'front' : 'angled';
}

/**
 * 開場視角預設：橫屏一律維持現狀（斜角）；直屏有玩家上次選的就用它，沒有則正面大頭。
 */
export function initialBattleViewMode(portrait: boolean, saved: BattleViewMode | null): BattleViewMode {
  if (!portrait) return 'angled';
  return saved ?? 'front';
}

/** 解析偏好字串；不認得的值一律當沒存過（回 null）。 */
export function parseBattleViewPref(raw: string | null | undefined): BattleViewMode | null {
  return raw === 'angled' || raw === 'front' ? raw : null;
}

/** 讀玩家上次選的視角；讀不到（無 localStorage、私密模式）就回 null。 */
export function loadBigHeadViewPref(): BattleViewMode | null {
  try {
    return parseBattleViewPref((globalThis as any)?.localStorage?.getItem(BIGHEAD_VIEW_PREF_KEY) ?? null);
  } catch {
    return null;
  }
}

/** 記住玩家選的視角；寫不進去回 false（本次執行內仍有效）。 */
export function saveBigHeadViewPref(mode: BattleViewMode): boolean {
  try {
    const ls = (globalThis as any)?.localStorage;
    if (!ls) return false;
    ls.setItem(BIGHEAD_VIEW_PREF_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

/**
 * 視角鈕要不要接上（QA 啟用用）。
 * 開關預設關；只有網址帶 ?qaBattle=1 且裝置已存過視角偏好（QA 寫入 3klife.bigheadViewMode）才開，正式遊玩不受影響。
 */
export function bigHeadViewEnabled(options: { switchOn?: boolean; qaBattle?: boolean; savedPref?: BattleViewMode | null } = {}): boolean {
  if (options.switchOn ?? BIGHEAD_VIEW_SWITCH.enabled) return true;
  return options.qaBattle === true && options.savedPref != null;
}

/** 網址查詢字串是否帶 qaBattle=1（或 true），與 BattleScene 既有 QA 掛鉤同一判斷。 */
export function isQaBattleSearch(search: string | null | undefined): boolean {
  try {
    const flag = new URLSearchParams(search ?? '').get('qaBattle');
    return flag === '1' || flag === 'true';
  } catch {
    return false;
  }
}
