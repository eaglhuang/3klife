/**
 * LobbyWarmup — 標題可按之後，在背景先抓進大廳要用的場景、json 與語系字串。
 *
 * 只是「先下載」：任何一項失敗或沒完成都不影響按開始，LoadingScene 照原流程再載一次（引擎會併用同一個下載）。
 * json 用 resources.preload（只下載、不增加引用計數），之後 ResourceManager.loadJson 照常載入與釋放。
 */

/** 進大廳到可操作之前會讀的 json（任務定義用合併檔） */
export const LOBBY_WARMUP_JSON: readonly string[] = [
    'data/generals', 'data/skills', 'data/vfx-effects', 'data/season-modifiers',
    'data/starter-youth-config', 'data/starter-seedling-config', 'data/encounters',
    'data/year-end-defense', 'data/season-news-rules', 'data/season-gazette-pool', 'data/stage-season-schedule',
    'data/lobby-mount-config', 'data/rival-rosters', 'data/troops', 'data/ai-difficulty',
    'data/annual-ranking-config', 'data/battle-weather-season', 'data/tactic-autofill-rules',
    'data/tactic-counter-tags', 'data/master/tactic-library',
    'data/mission-balance', 'data/mission-themes', 'data/mission-boards', 'data/mission-index', 'data/mission-cards', 'data/mission-defs-bundle',
];

/** 標題可按之後再等一下才開始，讓標題自己的圖與音效先拿到頻寬 */
export const LOBBY_WARMUP_DELAY_SEC = 0.5;

export interface LobbyWarmupPorts {
    preloadScene(done: (error?: Error | null) => void): void;
    preloadJson(paths: string[], done: (error?: Error | null) => void): void;
    loadLocale(): Promise<unknown>;
    warn(message: string, error?: unknown): void;
}

/** 開始背景預載；不等結果、不丟例外 */
export function startLobbyWarmup(ports: LobbyWarmupPorts): void {
    const report = (what: string) => (error?: unknown): void => {
        if (error) ports.warn(`[LobbyWarmup] ${what}預載失敗，按開始時照常載入`, error);
    };
    const guard = (what: string, run: () => void): void => {
        try { run(); } catch (error) { report(what)(error); }
    };
    guard('語系', () => { ports.loadLocale().then(undefined, report('語系')); });
    guard('場景', () => ports.preloadScene(report('大廳場景')));
    guard('設定', () => ports.preloadJson([...LOBBY_WARMUP_JSON], report('大廳設定')));
}
