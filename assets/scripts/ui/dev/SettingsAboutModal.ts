// @spec-source → 測試工具 2.0（使用者 2026-11-23 定案）；PROG-2-9858
/**
 * SettingsAboutModal — 最小的「設定」視窗：顯示版本號，連點版本號 7 次開啟測試工具。
 *
 * 目前遊戲還沒有完整設定頁，標題畫面的「設定」鈕先接這個視窗；之後設定頁做好，
 * 只要把版本號文字接同一個 VersionTapCounter 即可。正式版建置被旗標排除時，連點不會有任何反應。
 */
import { BlockInputEvents, Button, Color, Label, Node, UITransform } from 'cc';
import { GAME_VERSION_LABEL } from '../../core/config/BuildInfo';
import { devToolGate, VersionTapCounter } from '../../core/dev/DevToolGate';
import { services } from '../../core/managers/ServiceLoader';
import { SolidBackground } from '../components/SolidBackground';
import { installDevToolOverlay } from './DevToolOverlay';
import { createApiSaveExportPort } from '../../core/services/PlayerSaveExport';
import { SAVE_RESTART_FALLBACK } from '../../core/services/SaveRestartText';
import { showSaveBackupModal } from '../core/SaveRecoveryNotice';
import { showRestartConfirm } from './SaveRestartDialogs';

function t(key: string, fallback: string, ...args: string[]): string {
    const text = services().i18n.t(key, ...args);
    return text === key ? fallback : text;
}

function box(parent: Node, name: string, w: number, h: number, color: Color | null): Node {
    const node = new Node(name);
    node.parent = parent;
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    if (color) node.addComponent(SolidBackground).color = color;
    return node;
}

function text(parent: Node, name: string, w: number, h: number, value: string, size: number): Label {
    const node = box(parent, name, w, h, null);
    const label = node.addComponent(Label);
    label.string = value;
    label.fontSize = size;
    label.lineHeight = size + 6;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
}

/** 在 parent（場景 Canvas）上開設定視窗；回傳視窗根節點 */
export function showSettingsAbout(parent: Node): Node {
    const root = box(parent, 'SettingsAboutModal', 4000, 4000, new Color(8, 12, 20, 200));
    root.addComponent(BlockInputEvents);
    const panel = box(root, 'Panel', 560, 560, new Color(24, 32, 46, 250));

    text(panel, 'Title', 480, 56, t('dev.tool.settings.title', '設定'), 32).node.setPosition(0, 230, 0);

    const gate = devToolGate();
    const versionBtn = box(panel, 'Version', 480, 64, new Color(36, 46, 64, 255));
    versionBtn.setPosition(0, 150, 0);
    text(versionBtn, 'Label', 460, 56, `${t('dev.tool.settings.version', '版本')} ${GAME_VERSION_LABEL}`, 26);
    const hint = text(panel, 'Hint', 480, 40, gate.isEnabled() ? t('dev.tool.settings.enabled', '測試工具已開啟') : '', 20);
    hint.node.setPosition(0, 90, 0);
    hint.color = new Color(160, 220, 160, 255);

    const counter = new VersionTapCounter();
    versionBtn.addComponent(Button).transition = Button.Transition.NONE;
    versionBtn.on(Button.EventType.CLICK, () => {
        if (!gate.buildAllowed()) return;
        const result = counter.tap(Date.now());
        if (result.triggered) {
            gate.setPersisted(true);
            installDevToolOverlay();
            hint.string = t('dev.tool.settings.enabled', '測試工具已開啟');
        } else if (result.count >= 3 && !gate.isEnabled()) {
            hint.string = t('dev.tool.settings.taps_left', '再點 {0} 次開啟測試工具', String(7 - result.count)).replace('{0}', String(7 - result.count));
        }
    });

    // 存檔：匯出（自己留檔）、還原上一局（有備份才出現）、重新開始（紅字，要二次確認）
    const row = (name: string, y: number, key: string, color: Color, onClick: () => void): Node => {
        const b = box(panel, name, 360, 56, color);
        b.setPosition(0, y, 0);
        text(b, 'Label', 340, 48, t(key, SAVE_RESTART_FALLBACK[key] ?? key), 24);
        b.addComponent(Button).transition = Button.Transition.NONE;
        b.on(Button.EventType.CLICK, onClick);
        return b;
    };
    row('ExportSave', 20, 'save.io.export', new Color(54, 70, 92, 255), () => { showSaveBackupModal(root, createApiSaveExportPort(services().api)); });
    const saveService = services().createSaveRestartService();
    const restoreRow = row('RestoreLast', -50, 'save.restore.btn', new Color(54, 70, 92, 255), () => {
        if (saveService) void showRestartConfirm(root, 'restore', saveService, () => undefined);
    });
    restoreRow.active = false;
    if (saveService) void saveService.describeRestartBackup().then((brief) => { if (brief && restoreRow.isValid) restoreRow.active = true; });
    const restartRow = row('RestartGame', -120, 'save.restart.btn', new Color(96, 50, 46, 255), () => {
        if (saveService) void showRestartConfirm(root, 'restart', saveService, () => undefined);
    });
    restartRow.getComponentInChildren(Label)!.color = new Color(255, 190, 180, 255);

    const close = box(panel, 'Close', 200, 56, new Color(70, 78, 92, 255));
    close.setPosition(0, -210, 0);
    text(close, 'Label', 180, 48, t('dev.tool.close', '關閉'), 24);
    close.addComponent(Button).transition = Button.Transition.NONE;
    close.on(Button.EventType.CLICK, () => { root.destroy(); });

    root.setSiblingIndex(parent.children.length - 1);
    return root;
}
