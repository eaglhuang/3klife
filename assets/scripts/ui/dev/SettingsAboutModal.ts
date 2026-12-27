// @spec-source → 測試工具 2.0（使用者 2026-11-23 定案）；PROG-2-9858；新畫面 PROG-2-12418
/**
 * SettingsAboutModal — 開「設定」頁，把真實的設定值、存檔動作與測試工具接給 coreux/SettingsPage。
 * 正式版建置被旗標排除時，連點版本號不會有任何反應。
 */
import { game, type Node } from 'cc';
import type { LocaleCode } from '../../core/systems/I18nSystem';
import { saveLocalePref } from '../../core/systems/LocalePref';
import { reloadApp } from '../../core/services/SaveRestartRunner';
import { GAME_VERSION_LABEL } from '../../core/config/BuildInfo';
import { devToolGate } from '../../core/dev/DevToolGate';
import { services } from '../../core/managers/ServiceLoader';
import { createApiSaveExportPort } from '../../core/services/PlayerSaveExport';
import { loadAutoPausePref, loadJuicePrefs, loadReduceMotionPref, saveJuicePrefs, toggleAutoPausePref, toggleHitStopPref, toggleReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { exportSaveToFile, importSaveFromFile } from '../core/SaveRecoveryNotice';
import type { SettingsToggle } from '../coreux/SettingsLayout';
import { SettingsPage } from '../coreux/SettingsPage';
import { settingsText } from '../coreux/SettingsText';
import type { UxLookup } from '../coreux/UxText';
import { installDevToolOverlay } from './DevToolOverlay';
import { restartInfo, runRestartAndReload } from './SaveRestartDialogs';

export interface SettingsAboutOptions {
    /** 從標題開：返回鈕寫「回標題」，並可匯入存檔（遊戲進行中匯入會被自動存檔蓋掉） */
    fromTitle?: boolean;
    /** 直接開存檔備份頁 */
    step?: 'main' | 'backup';
}

const TOGGLE: Readonly<Record<SettingsToggle, () => void>> = {
    bgm: () => { const { audio } = services(); audio.setBgmMuted(!audio.isBgmMuted()); },
    sfx: () => { const { audio } = services(); audio.setSfxMuted(!audio.isSfxMuted()); },
    reduceMotion: () => { toggleReduceMotionPref(); },
    hitStop: () => { saveJuicePrefs(toggleHitStopPref(loadJuicePrefs())); },
    autoPause: () => { toggleAutoPausePref(); },
};

/** 在 parent（場景 Canvas）上開設定頁；回傳頁面根節點，關掉時自動銷毀 */
export function showSettingsAbout(parent: Node, options: SettingsAboutOptions = {}): Node {
    const lookup: UxLookup = (key, ...args) => services().i18n.t(key, ...args);
    const gate = devToolGate();
    const port = createApiSaveExportPort(services().api);
    const page = new SettingsPage(parent, {
        backLabel: options.fromTitle ? settingsText(lookup)('ui.settings.backTitle') : undefined,
        version: GAME_VERSION_LABEL,
        toggles: () => ({
            bgm: !services().audio.isBgmMuted(),
            sfx: !services().audio.isSfxMuted(),
            reduceMotion: loadReduceMotionPref(),
            hitStop: loadJuicePrefs().hitStop,
            autoPause: loadAutoPausePref(),
        }),
        toggle: (key) => { TOGGLE[key](); },
        // 換語言：記住後整個重新載入，每個畫面都用新語言；600ms 讓排隊中的存檔寫完
        language: {
            current: () => services().i18n.locale,
            choose: (code) => {
                saveLocalePref(code as LocaleCode);
                setTimeout(() => { reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { game.restart(); }); }, 600);
            },
        },
        restartInfo,
        runRestart: runRestartAndReload,
        exportSave: () => exportSaveToFile(port),
        importSave: options.fromTitle ? () => importSaveFromFile(port) : undefined,
        devTool: gate.buildAllowed() ? { enabled: () => gate.isEnabled(), open: () => { gate.setPersisted(true); installDevToolOverlay(); } } : undefined,
        lookup,
        onClosed: () => { page.node.destroy(); },
    }, 'SettingsAboutModal');
    page.open(options.step);
    return page.node;
}
