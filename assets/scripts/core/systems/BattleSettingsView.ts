// @spec-source → 主戰場UI規格書.md (doc_ui_0001) §戰報控制列 ⚙ 按鈕；面板內容由使用者 2026-11-06 授權自行設計（PROG-2-1890）
/**
 * BattleSettingsView — 戰場設定面板的顯示文字、音訊偏好與撤退確認（純邏輯，不依賴 cc）
 *
 * 面板內容：音樂開關、音效開關、自動代打暫停開關、撤退（同次開啟內再按一次才生效）、繼續戰鬥。
 *
 * Unity 對照：像 OptionsMenu 的 ViewModel，只算字串與狀態，由 View 套到 Label 與 Button 上。
 */

import { JUICE_PREFS_KEY, parseJuicePrefs, type JuicePrefs } from '../../battle/shared/BattleJuice';
import { readReduceMotionPref } from '../../battle/shared/KillSpFlyPlan';
import { CONFIRM_MIN_GAP_MS } from './ConfirmGate';

/** 音訊偏好（存在 localStorage，跨場景沿用） */
export interface AudioPrefs {
    bgmMuted: boolean;
    sfxMuted: boolean;
}

export const AUDIO_PREFS_KEY = '3klife.audioPrefs';
export const DEFAULT_AUDIO_PREFS: Readonly<AudioPrefs> = { bgmMuted: false, sfxMuted: false };

/** 讀取存檔字串；格式不對或欄位缺漏時回到預設值（全部開啟） */
export function parseAudioPrefs(raw: string | null | undefined): AudioPrefs {
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    try {
        const data = JSON.parse(raw) as Partial<AudioPrefs>;
        return { bgmMuted: data?.bgmMuted === true, sfxMuted: data?.sfxMuted === true };
    } catch {
        return { ...DEFAULT_AUDIO_PREFS };
    }
}

/**
 * 減少動態偏好的獨立旗標（PROG-2-10926／10942 共用）：localStorage 的 3klife.reduceMotion。
 * 只有明確存成 '1' 或 'true' 才開啟；缺值、空字串或亂寫一律關閉。
 * 讀取統一走 loadReduceMotionPref（下方），特效不要自己直接讀這把 key。
 */
export const REDUCE_MOTION_KEY = '3klife.reduceMotion';

export function parseReduceMotion(raw: string | null | undefined): boolean {
    return raw === '1' || raw === 'true';
}

/** 翻譯函式（services().i18n.t 的形狀）；單元測試不給就用繁中預設字 */
export type SettingsTranslate = (key: string) => string;

/** 開關按鈕文字，例如「音樂：開」；給 t 時走 i18n（battle.settings.bgm.on 等），語系隨設定切換 */
export function audioToggleText(kind: 'bgm' | 'sfx', muted: boolean, t?: SettingsTranslate): string {
    if (t) return t(`battle.settings.${kind}.${muted ? 'off' : 'on'}`);
    return `${kind === 'bgm' ? '音樂' : '音效'}：${muted ? '關' : '開'}`;
}

/**
 * 撤退按鈕點擊：第一次只待確認，停手滿 CONFIRM_MIN_GAP_MS 再按才生效；太快的那一下重新起算。
 * 待確認狀態由設定面板關閉／重開時取消，不使用隱藏時間窗。
 * Web 載入／卡頓可能超過三秒；只要文字仍顯示「再按一次」就必須可以確認。
 */
export function retreatClick(armedAt: number | null, now: number): { confirmed: boolean; armedAt: number | null } {
    if (armedAt !== null && now - armedAt >= CONFIRM_MIN_GAP_MS) return { confirmed: true, armedAt: null };
    return { confirmed: false, armedAt: now };
}

export function retreatButtonText(armed: boolean, t?: SettingsTranslate): string {
    if (t) return t(armed ? 'battle.settings.retreat.armed' : 'battle.settings.retreat');
    return armed ? '確定撤退？再按一次' : '撤退（判定戰敗）';
}

// ───────── 新鮮感提示「已看過」（PROG-2-11601）：clientOwned 的提示偏好，同屬戰場設定；存取統一從這裡出（本機儲存）─────────
/** 取本機儲存空間；不可用回 null（FirstSightTips 會當成沒看過，不影響戰鬥） */
export function firstSightStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | null {
    try { return (globalThis as any)?.localStorage ?? null; } catch { return null; }
}

// ───────── 打擊感偏好（PROG-2-10243）：命中頓格、鏡頭震動預設開啟，玩家可在設定面板關閉 ─────────
// 存 localStorage（clientOwned 偏好，與音訊偏好同屬戰場設定）；設定面板按鈕只要呼叫 saveJuicePrefs 即可，
// 下一場戰鬥載入設定時由 UnitRenderer 讀回並疊在 data/battle-juice.json 上。

/** 讀玩家的打擊感偏好；讀不到或格式不對就是全部開啟。 */
export function loadJuicePrefs(): JuicePrefs {
    try {
        return parseJuicePrefs((globalThis as any)?.localStorage?.getItem(JUICE_PREFS_KEY) ?? null);
    } catch {
        return parseJuicePrefs(null);
    }
}

/**
 * 讀玩家的「減少動態」偏好（全戰場特效共用的唯一入口）：
 * 打擊感偏好（JUICE_PREFS_KEY）的 reduceMotion 欄位為 true，或獨立旗標 3klife.reduceMotion 為 '1'／'true'，任一成立即開啟；讀不到就是關閉。
 */
export function loadReduceMotionPref(): boolean {
    try {
        const storage = (globalThis as any)?.localStorage;
        return readReduceMotionPref(storage?.getItem(JUICE_PREFS_KEY) ?? null)
            || parseReduceMotion(storage?.getItem(REDUCE_MOTION_KEY) ?? null);
    } catch {
        return false;
    }
}

/**
 * 把新的打擊感偏好疊到既有存檔字串上（保留 reduceMotion 等其他欄位，不被覆蓋掉）；既有字串壞掉就從空物件開始。
 */
export function mergeJuicePrefsRaw(raw: string | null | undefined, prefs: JuicePrefs): string {
    return JSON.stringify({ ...parseRawObject(raw), ...prefs });
}

/** 把「減少動態」寫進既有存檔字串（保留打擊感欄位）；純函式，供設定面板與測試共用。 */
export function withReduceMotion(raw: string | null | undefined, enabled: boolean): string {
    return JSON.stringify({ ...parseRawObject(raw), reduceMotion: enabled });
}

function parseRawObject(raw: string | null | undefined): Record<string, unknown> {
    if (!raw) return {};
    try {
        const d = JSON.parse(raw) as unknown;
        return d && typeof d === 'object' && !Array.isArray(d) ? { ...(d as Record<string, unknown>) } : {};
    } catch {
        return {};
    }
}

/** 存玩家的打擊感偏好（保留既有 reduceMotion）；私密模式或無 localStorage 時只在本次執行有效（回傳 false）。 */
export function saveJuicePrefs(prefs: JuicePrefs): boolean {
    try {
        const ls = (globalThis as any)?.localStorage;
        ls?.setItem(JUICE_PREFS_KEY, mergeJuicePrefsRaw(ls?.getItem(JUICE_PREFS_KEY) ?? null, prefs));
        return true;
    } catch {
        return false;
    }
}

// ───────── 減少動態開關（PROG-2-11011）：設定面板按鈕 → 寫回偏好 → 即時通知監聽者 ─────────

type ReduceMotionListener = (enabled: boolean) => void;
const reduceMotionListeners = new Set<ReduceMotionListener>();

/** 訂閱「減少動態」變更（設定面板切換時立刻通知）；回傳取消訂閱函式。 */
export function onReduceMotionChanged(cb: ReduceMotionListener): () => void {
    reduceMotionListeners.add(cb);
    return () => { reduceMotionListeners.delete(cb); };
}

/** 存「減少動態」偏好並通知監聽者；localStorage 寫不進去時仍通知（本次執行內有效），回傳是否存檔成功。 */
export function saveReduceMotionPref(enabled: boolean): boolean {
    let saved = false;
    try {
        const ls = (globalThis as any)?.localStorage;
        ls?.setItem(JUICE_PREFS_KEY, withReduceMotion(ls?.getItem(JUICE_PREFS_KEY) ?? null, enabled));
        saved = !!ls;
    } catch {
        saved = false;
    }
    for (const cb of Array.from(reduceMotionListeners)) {
        try { cb(enabled); } catch { /* 單一監聽者出錯不影響其他人 */ }
    }
    return saved;
}

// ───────── 戰鬥控制偏好（跨場保存）：加速倍率 x1／x2、自動代打開關 ─────────
// 與上面的戰場偏好同一套做法：key 只在本檔定義、讀寫都走這裡的 helper，戰場各處不直接碰 localStorage。
export const BATTLE_CONTROL_PREFS_KEY = '3klife.battleControlPrefs';

export interface BattleControlPrefs {
    /** 加速倍率：1 或 2，其他值一律當 1 */
    speed: 1 | 2;
    /** 自動代打是否開著（下一場開戰時自動套用） */
    autoPlay: boolean;
    /** 看整盤：手機直拿戰場一開始就縮到能看見整個棋盤；舊存檔沒有此欄即為 false */
    wholeBoard: boolean;
}

export const DEFAULT_BATTLE_CONTROL_PREFS: Readonly<BattleControlPrefs> = { speed: 1, autoPlay: false, wholeBoard: false };

/** 讀取存檔字串；沒有或格式錯誤時回到預設（x1、自動關）。 */
export function parseBattleControlPrefs(raw: string | null | undefined): BattleControlPrefs {
    const d = parseRawObject(raw);
    return { speed: d.speed === 2 ? 2 : 1, autoPlay: d.autoPlay === true, wholeBoard: d.wholeBoard === true };
}

/** 把部分欄位疊到既有存檔字串上（保留其他欄位）；純函式，供測試與存檔共用。 */
export function withBattleControlPrefs(raw: string | null | undefined, patch: Partial<BattleControlPrefs>): string {
    return JSON.stringify({ ...parseRawObject(raw), ...patch });
}

/** 讀玩家的戰鬥控制偏好；讀不到（無 localStorage、私密模式）就是預設值。 */
export function loadBattleControlPrefs(): BattleControlPrefs {
    try {
        return parseBattleControlPrefs((globalThis as any)?.localStorage?.getItem(BATTLE_CONTROL_PREFS_KEY) ?? null);
    } catch {
        return parseBattleControlPrefs(null);
    }
}

/** 存部分戰鬥控制偏好（例如只改倍率）；寫不進去回傳 false，戰鬥照常進行。 */
export function saveBattleControlPrefs(patch: Partial<BattleControlPrefs>): boolean {
    try {
        const ls = (globalThis as any)?.localStorage;
        if (!ls) return false;
        ls.setItem(BATTLE_CONTROL_PREFS_KEY, withBattleControlPrefs(ls?.getItem(BATTLE_CONTROL_PREFS_KEY) ?? null, patch));
        return true;
    } catch {
        return false;
    }
}

/** 切換「減少動態」：讀目前值反轉後存檔並通知，回傳新值。 */
export function toggleReduceMotionPref(): boolean {
    const next = !loadReduceMotionPref();
    saveReduceMotionPref(next);
    return next;
}

/** 減少動態開關按鈕的 i18n 鍵（預設關）。 */
export function reduceMotionToggleKey(enabled: boolean): string {
    return enabled ? 'battle.settings.reducemotion.on' : 'battle.settings.reducemotion.off';
}

/** 命中頓格開關按鈕的 i18n 鍵（預設開；PROG-2-10266）。 */
export function hitStopToggleKey(enabled: boolean): string {
    return enabled ? 'battle.settings.hitstop.on' : 'battle.settings.hitstop.off';
}

/** 切換命中頓格偏好：回傳新偏好（不改傳入物件），鏡頭震動維持原值。 */
export function toggleHitStopPref(prefs: JuicePrefs): JuicePrefs {
    return { ...prefs, hitStop: !prefs.hitStop };
}

// ───────── 自動代打遇關鍵時刻暫停（PROG-2-11158）：預設關 ─────────

export const AUTO_PAUSE_KEY = '3klife.autoPauseKeyMoments';

/** 只有明確存成 '1' 才開啟；缺值、亂寫或讀不到 localStorage 一律關閉。 */
export function loadAutoPausePref(): boolean {
    try {
        return (globalThis as any)?.localStorage?.getItem(AUTO_PAUSE_KEY) === '1';
    } catch {
        return false;
    }
}

/** 切換並存檔，回傳目前實際生效的值（寫不進去就維持原值）。 */
export function toggleAutoPausePref(): boolean {
    try {
        (globalThis as any)?.localStorage?.setItem(AUTO_PAUSE_KEY, loadAutoPausePref() ? '0' : '1');
    } catch { /* 私密模式等：維持原值 */ }
    return loadAutoPausePref();
}

export function wholeBoardToggleKey(enabled: boolean): string {
    return enabled ? 'battle.settings.wholeboard.on' : 'battle.settings.wholeboard.off';
}

const wholeBoardListeners = new Set<(on: boolean) => void>();

/** 看整盤偏好變了就通知戰場鏡頭（即時縮放）；回傳取消訂閱 */
export function onWholeBoardChanged(cb: (on: boolean) => void): () => void {
    wholeBoardListeners.add(cb);
    return () => { wholeBoardListeners.delete(cb); };
}

/** 切換看整盤：存偏好並通知監聽者；回傳新值 */
export function toggleWholeBoardPref(): boolean {
    const next = !loadBattleControlPrefs().wholeBoard;
    saveBattleControlPrefs({ wholeBoard: next });
    for (const cb of Array.from(wholeBoardListeners)) {
        try { cb(next); } catch { /* 單一監聽者出錯不影響其他人 */ }
    }
    return next;
}

export function autoPauseToggleKey(enabled: boolean): string {
    return enabled ? 'battle.settings.autopause.on' : 'battle.settings.autopause.off';
}

// ───────── 面板按鈕觸控下限：實際螢幕高度 = max(設計高 × 縮放, 48 CSS px)，不給例外 ─────────
// 卡片以倍數 k 放大（BattleReadableScale），按鈕實高 = 局部高 × k × s（s＝實際像素／設計像素）。
// 設計稿按鈕高 52（1920 時維持）；窄螢幕反推局部高，並在單欄放不進螢幕高度 92% 時改兩欄。

/** 設定面板按鈕實際螢幕高度下限（CSS px） */
export const SETTINGS_BUTTON_MIN_CSS_PX = 48;
/** 面板實際總高占螢幕實際高度的上限（比例） */
export const SETTINGS_PANEL_MAX_HEIGHT_RATIO = 0.92;

export interface SettingsPanelLayoutInput {
    /** 實際像素／設計像素（s） */
    realPerDesign: number;
    /** 卡片放大倍數（k），1920 時為 1 */
    k: number;
    /** 螢幕實際高度（CSS px）；省略時以 1080 × s 估算 */
    screenRealHeight?: number;
    buttonCount: number;
}

export interface SettingsPanelLayout {
    columns: 1 | 2;
    rows: number;
    /** 卡片局部座標的按鈕高；實高 = buttonHeight × k × s ≥ 48 */
    buttonHeight: number;
    buttonWidth: number;
    gap: number;
    cardWidth: number;
    cardHeight: number;
}

const SETTINGS_BASE_BTN_H = 52;
const SETTINGS_BASE_BTN_W = 384;
const SETTINGS_BASE_GAP = 14;
const SETTINGS_BASE_CARD_W = 480;
const SETTINGS_BASE_CARD_H = 480;
const SETTINGS_PAD = 20;
const SETTINGS_PAD_X = 48;
const SETTINGS_HEADER = 52;

/** 計算設定面板版面（卡片局部單位）；輸入無效時回到設計稿原值。 */
export function computeSettingsPanelLayout(input: SettingsPanelLayoutInput): SettingsPanelLayout {
    const count = Math.max(1, Math.floor(input.buttonCount));
    const s = input.realPerDesign > 0 ? input.realPerDesign : 1;
    const k = input.k > 0 ? input.k : 1;
    const real = s * k;
    const screenH = input.screenRealHeight && input.screenRealHeight > 0 ? input.screenRealHeight : 1080 * s;
    const buttonHeight = Math.max(SETTINGS_BASE_BTN_H, Math.ceil(SETTINGS_BUTTON_MIN_CSS_PX / real));
    // 間距：至少設計值，窄螢幕時放大到實際約 8 CSS px，避免按鈕貼在一起誤觸
    const gap = Math.max(SETTINGS_BASE_GAP, Math.ceil(8 / real));
    const build = (columns: 1 | 2): SettingsPanelLayout => {
        const rows = Math.ceil(count / columns);
        const body = SETTINGS_PAD * 2 + rows * buttonHeight + (rows - 1) * gap;
        const cardHeight = columns === 1 ? Math.max(SETTINGS_BASE_CARD_H, SETTINGS_HEADER + body) : SETTINGS_HEADER + body;
        const cardWidth = columns === 1 ? SETTINGS_BASE_CARD_W : SETTINGS_PAD_X * 2 + SETTINGS_BASE_BTN_W * 2 + gap;
        return { columns, rows, buttonHeight, buttonWidth: SETTINGS_BASE_BTN_W, gap, cardWidth, cardHeight };
    };
    const single = build(1);
    return single.cardHeight * real <= screenH * SETTINGS_PANEL_MAX_HEIGHT_RATIO ? single : build(2);
}
