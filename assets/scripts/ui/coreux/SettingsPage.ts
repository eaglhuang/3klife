// @spec-source → 設定新畫面（PROG-2-12418）
/**
 * SettingsPage — 設定、存檔備份、重新開始、還原上一局四頁；資料與動作全由 host 提供，這裡只管換頁與顯示。
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import type { Node } from 'cc';
import { VersionTapCounter } from '../../core/dev/DevToolGate';
import { SAVE_RESTART_FALLBACK } from '../../core/services/SaveRestartText';
import type { SaveRestartInfoResult } from '../../shared/api/ApiCommands';
import { settingsBackupScreen, settingsConfirmScreen, settingsMainScreen, type SettingsScreen, type SettingsToggle, type SettingsToggles } from './SettingsLayout';
import { SAVE_STATUS_BUTTON_LABEL, SAVE_STATUS_ROW_ENABLED, SAVE_STATUS_ROW_TITLE, getSaveSyncState, saveStatusText } from './SaveStatusModel';
import { settingsText, type SettingsT } from './SettingsText';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxLookup } from './UxText';

export type SettingsRestartKind = 'restart' | 'restore';
export type SettingsStep = 'main' | 'backup' | SettingsRestartKind;

export interface SettingsHost {
    /** 左上角返回鈕的字；不給就寫「回大廳」 */
    backLabel?: string;
    version: string;
    /** 現在真正生效的開關值 */
    toggles: () => SettingsToggles;
    toggle: (key: SettingsToggle) => void;
    /** 目前語言與換語言（宿主記住後重新載入）；不給就不畫語言切換 */
    language?: { current: () => string; choose: (code: string) => void };
    restartInfo: () => Promise<SaveRestartInfoResult>;
    /** 執行重新開始或還原，過程訊息用 onStatus 回報；回傳 false 表示失敗、可以再試 */
    runRestart: (kind: SettingsRestartKind, onStatus: (text: string) => void) => Promise<boolean>;
    exportSave: () => Promise<string>;
    /** 遊戲進行中匯入會被自動存檔蓋掉，只有標題畫面才給 */
    importSave?: () => Promise<string>;
    /** 版本號連點夠次數時開測試工具；不給就沒反應 */
    devTool?: { enabled: () => boolean; open: () => void };
    lookup?: UxLookup;
    onClosed?: () => void;
    /** 存檔狀態列「立即備份」按鈕。TODO: CloudSaveSync 尚無手動備份入口，宿主未給時按鈕不動作 */
    onBackupPressed?: () => void;
}

const NO_INFO: SaveRestartInfoResult = { current: null, backup: null };

export class SettingsPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: SettingsT;
    private readonly _taps = new VersionTapCounter();
    private _first: SettingsStep = 'main';
    private _step: SettingsStep = 'main';
    private _info: SaveRestartInfoResult = NO_INFO;
    private _status = '';
    private _hint = '';
    private _busy = false;
    /** 還原上一局已按過第一次確定 */
    private _armed = false;
    private _fileJob = 0;

    constructor(parent: Node, private readonly _host: SettingsHost, name = 'SettingsPage') {
        this._t = settingsText(_host.lookup);
        this._page = new UxPage(parent, name, (size) => this._draw(size), (action) => { this._act(action); });
        this.node = this._page.node;
    }

    /** step 給 backup 時直接開存檔備份，返回就關掉 */
    public open(step: 'main' | 'backup' = 'main'): void {
        this._first = this._step = step;
        this._status = '';
        this._hint = this._host.devTool?.enabled() ? this._t('dev.tool.settings.enabled') : '';
        this._page.show();
        this._page.render();
        if (step === 'main') void this._loadInfo();
    }

    public close(): void {
        if (!this.node.isValid || !this.node.active) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    private _refresh(): void {
        if (this.node.isValid && this.node.active) this._page.render();
    }

    private async _loadInfo(): Promise<void> {
        this._info = await this._host.restartInfo().catch(() => NO_INFO);
        this._refresh();
    }

    private _act(action: string): void {
        if (this._busy) return;
        if (action.startsWith('toggle:')) {
            this._host.toggle(action.slice(7) as SettingsToggle);
            this._refresh();
            return;
        }
        if (action === 'savestatus:backup') { this._pressSaveBackup(); return; }
        if (action.startsWith('lang:')) {
            const code = action.slice(5);
            const language = this._host.language;
            if (!language || code === language.current()) return;
            this._busy = true; // 等重新載入，不再收點擊
            language.choose(code);
            return;
        }
        switch (action) {
            case 'back': this._back(); break;
            case 'version': this._tapVersion(); break;
            case 'backup': this._go('backup'); break;
            case 'restart':
            case 'restore': void this._openConfirm(action); break;
            case 'export': void this._runFile(() => this._host.exportSave()); break;
            case 'import': if (this._host.importSave) void this._runFile(this._host.importSave); break;
            case 'ok': void this._confirm(); break;
        }
    }

    /** 存檔狀態列按鈕：目前離線（狀態為已排隊）只顯示提示，否則交給宿主的備份回呼 */
    private _pressSaveBackup(): void {
        if (!SAVE_STATUS_ROW_ENABLED) return;
        if (getSaveSyncState().kind === 'offline_queued') {
            this._hint = saveStatusText({ kind: 'offline_queued' });
            this._refresh();
            return;
        }
        this._host.onBackupPressed?.();
    }

    private _go(step: SettingsStep): void {
        this._step = step;
        this._armed = false;
        this._fileJob++;
        this._status = '';
        this._refresh();
    }

    private _back(): void {
        if (this._step === this._first) { this.close(); return; }
        this._go('main');
        void this._loadInfo();
    }

    private _tapVersion(): void {
        const tool = this._host.devTool;
        if (!tool) return;
        const result = this._taps.tap(Date.now());
        if (result.triggered) {
            tool.open();
            this._hint = this._t('dev.tool.settings.enabled');
        } else if (result.count >= 3 && !tool.enabled()) {
            this._hint = this._t('dev.tool.settings.taps_left', String(7 - result.count));
        }
        this._refresh();
    }

    /** 開確認頁前重讀一次，畫面寫的一定是當下的兩局 */
    private async _openConfirm(kind: SettingsRestartKind): Promise<void> {
        this._busy = true;
        this._info = await this._host.restartInfo().catch(() => NO_INFO);
        this._busy = false;
        this._go(kind);
    }

    private async _runFile(job: () => Promise<string>): Promise<void> {
        // 不鎖畫面：舊瀏覽器取消選檔時不會通知，鎖住就回不去了；只收最後一次的結果
        const id = ++this._fileJob;
        const text = await job().catch(() => this._t('save.io.error'));
        if (id !== this._fileJob || this._step !== 'backup') return;
        this._status = text;
        this._refresh();
    }

    private async _confirm(): Promise<void> {
        const kind = this._step;
        if (kind !== 'restart' && kind !== 'restore') return;
        if (kind === 'restore' && !this._armed) {
            this._armed = true;
            this._status = '';
            this._refresh();
            return;
        }
        this._busy = true;
        // 成功後遊戲會重新載入，按鈕維持不能按
        this._busy = await this._host.runRestart(kind, (text) => { this._status = text; this._refresh(); });
        this._refresh();
    }

    private _saveText(key: string): string {
        const found = this._host.lookup?.(key) ?? key;
        return found === key ? SAVE_RESTART_FALLBACK[key] ?? key : found;
    }

    private _draw(size: UxPageSize): SettingsScreen {
        const t = this._t;
        const home = this._host.backLabel ?? t('life.panel.backToLobby');
        const { width, height, insets } = size;
        const step = this._step;
        if (step === 'main') {
            const version = `${t('dev.tool.settings.version')} ${this._host.version}`;
            // 存檔狀態列：開關關閉時不傳，版面與開關前完全相同
            const saveStatus = SAVE_STATUS_ROW_ENABLED
                ? { title: SAVE_STATUS_ROW_TITLE, text: saveStatusText(getSaveSyncState()), button: SAVE_STATUS_BUTTON_LABEL }
                : undefined;
            return settingsMainScreen(width, height, { back: home, toggles: this._host.toggles(), backup: this._info.backup, version: this._hint ? `${version}　${this._hint}` : version, locale: this._host.language?.current(), saveStatus }, t, insets);
        }
        if (step === 'backup') {
            return settingsBackupScreen(width, height, { back: this._first === 'backup' ? home : t('ui.settings.back'), canImport: !!this._host.importSave, status: this._status }, t, insets);
        }
        const { current, backup } = this._info;
        const messageOnly = step === 'restart' ? !current : !backup;
        const body = messageOnly ? this._saveText(step === 'restart' ? 'save.restart.fail.NO_SAVE' : 'save.restore.fail.NO_BACKUP')
            : step === 'restart' ? this._saveText('save.restart.confirm.brief')
                : t(current ? 'ui.settings.restore.swap' : 'ui.settings.restore.load');
        const again = step === 'restore' && this._armed && !messageOnly;
        return settingsConfirmScreen(width, height, {
            kind: step,
            title: this._saveText(again ? 'save.restore.again.title' : `save.${step}.confirm.title`),
            body: again ? this._saveText('save.restore.again.body') : body,
            ok: this._saveText(again ? 'save.restore.again.ok' : `save.${step}.confirm.ok`),
            again, current, backup, status: this._status, busy: this._busy, messageOnly,
        }, t, insets);
    }
}
