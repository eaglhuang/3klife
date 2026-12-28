// @spec-source → PROG-2-11150 存檔安全網玩家面
/**
 * SaveRecoveryNotice — 標題畫面的存檔提示與「存檔備份」視窗。
 *
 * - showSaveRecoveryNotice：壞檔被備份救回時，告訴玩家剛才發生什麼事。
 * - showSaveReattachedNotice：上次還原沒做完、開機時接回原本那局時的提示，一次開機只說一次。
 * - showSaveBackupModal：匯出存檔檔（下載，並盡量複製到剪貼簿）、匯入存檔檔（選檔）。
 *   匯入驗證與寫入都在 PlayerSaveExport，這裡只管畫面與瀏覽器檔案操作；壞檔一律只顯示原因，不動現有存檔。
 * 字串走 i18n（分檔 parts/T10.*.json），分檔尚未合併時用內建繁中備援。
 *
 * 備份頁骨架（PROG-2-12787）：BACKUP_RETENTION_ENABLED 關閉時 showSaveBackupModal 畫面與原來完全相同；
 * 開啟時加上頂部說明、備份列表與「新增手動備份」。暫代清單見 SaveBackupListModel.ts 頂部 TODO：
 * loadBackupEntries 回傳空、手動備份 API 未接、列表資料來源未定。
 */
import { BlockInputEvents, Button, Color, Label, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { BACKUP_RETENTION_ENABLED, planNewBackup } from '../../core/storage/BackupRetention';
import {
    exportSave,
    importSave,
    type SaveExportPort,
    type SaveImportFailure,
} from '../../core/services/PlayerSaveExport';
import { SolidBackground } from '../components/SolidBackground';
import {
    BACKUP_PAGE_NOTE,
    backupFullChoiceText,
    buildBackupRows,
    loadBackupEntries,
} from './SaveBackupListModel';

function t(key: string, fallback: string): string {
    const text = services().i18n.t(key);
    return text === key ? fallback : text;
}

/** 匯入被拒原因 → 玩家看得懂的白話（含備援文字，供測試與無 i18n 時使用） */
export const IMPORT_FAILURE_TEXT: Readonly<Record<SaveImportFailure, string>> = {
    EMPTY: '沒有讀到內容，請選擇存檔檔案。',
    TOO_LARGE: '這個檔案太大，不是存檔檔。',
    NOT_JSON: '這個檔案不是存檔檔。',
    BAD_FORMAT: '這個檔案不是本遊戲匯出的存檔檔。',
    TOO_NEW: '這份存檔來自較新的版本，請先更新遊戲再匯入。',
    BAD_CHECKSUM: '存檔檔內容對不上校驗碼，可能被改過或傳壞了，現有存檔沒有動。',
    INVALID_SAVE: '存檔內容有缺損，無法匯入，現有存檔沒有動。',
};

export function importFailureText(reason: SaveImportFailure): string {
    return t(`save.io.fail.${reason}`, IMPORT_FAILURE_TEXT[reason]);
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
    label.overflow = Label.Overflow.SHRINK;
    return label;
}

function button(parent: Node, name: string, y: number, label: string, onClick: () => void, color = new Color(70, 78, 92, 255)): Node {
    const node = box(parent, name, 360, 56, color);
    node.setPosition(0, y, 0);
    text(node, 'Label', 340, 48, label, 24);
    node.addComponent(Button).transition = Button.Transition.NONE;
    node.on(Button.EventType.CLICK, onClick);
    return node;
}

function overlay(parent: Node, name: string, panelH: number): { root: Node; panel: Node } {
    const root = box(parent, name, 4000, 4000, new Color(8, 12, 20, 200));
    root.addComponent(BlockInputEvents);
    const panel = box(root, 'Panel', 640, panelH, new Color(24, 32, 46, 250));
    root.setSiblingIndex(parent.children.length - 1);
    return { root, panel };
}

/** 壞檔被備份救回時的提示；按「知道了」關閉 */
export function showSaveRecoveryNotice(parent: Node): Node {
    const { root, panel } = overlay(parent, 'SaveRecoveryNotice', 320);
    text(panel, 'Title', 580, 56, t('save.recovered.title', '存檔已救回'), 32).node.setPosition(0, 100, 0);
    text(panel, 'Body', 580, 110, t('save.recovered.body', '剛才的存檔檔損壞了，已自動改用上一份備份繼續。最近一次的進度可能沒有保留，建議到存檔備份匯出一份自己留著。'), 22).node.setPosition(0, 10, 0);
    button(panel, 'Ok', -100, t('save.recovered.ok', '知道了'), () => { root.destroy(); });
    return root;
}

let reattachedShown = false;

/** 開機時接回上次沒存好的那局（PROG-2-12456）；同一次開機回到標題不重複說 */
export function showSaveReattachedNotice(parent: Node): Node | null {
    if (reattachedShown) return null;
    reattachedShown = true;
    const { root, panel } = overlay(parent, 'SaveReattachedNotice', 260);
    text(panel, 'Body', 580, 90, t('save.reattached.body', '上次沒存好，已幫你接回來'), 28).node.setPosition(0, 40, 0);
    button(panel, 'Ok', -70, t('save.recovered.ok', '知道了'), () => { root.destroy(); });
    return root;
}

/** 瀏覽器下載文字檔；沒有 document（原生或測試）時回傳 false */
function downloadText(fileName: string, content: string): boolean {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return false;
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
}

/** 跳出選檔視窗並讀成文字；玩家取消回傳 null */
function pickTextFile(): Promise<string | null> {
    return new Promise((resolve) => {
        if (typeof document === 'undefined') { resolve(null); return; }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json,text/plain';
        input.onchange = () => {
            const file = input.files && input.files[0];
            if (!file) { resolve(null); return; }
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => resolve('');
            reader.readAsText(file);
        };
        input.oncancel = () => resolve(null);
        input.click();
    });
}

function backupFileName(): string {
    const d = new Date();
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `3klife-save-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

/** 匯出存檔成檔案，回傳要顯示的結果文字 */
export async function exportSaveToFile(port: SaveExportPort): Promise<string> {
    const data = await exportSave(port);
    if (data === null) return t('save.io.export.none', '目前沒有存檔可以匯出。');
    if (downloadText(backupFileName(), data)) return t('save.io.export.ok', '已匯出存檔檔，請妥善保存。');
    return t('save.io.export.unsupported', '這個環境無法下載檔案。');
}

/** 選一個存檔檔匯入，回傳要顯示的結果文字；玩家取消回空字串 */
export async function importSaveFromFile(port: SaveExportPort): Promise<string> {
    const content = await pickTextFile();
    if (content === null) return '';
    const result = await importSave(port, content);
    if (result.ok === false) return importFailureText(result.reason);
    return t('save.io.import.ok', '匯入完成，按「開始遊戲」就會從這份存檔繼續。');
}

/** 備份頁開啟時：面板加高，既有元件整體上移，讓出頂部說明與下方列表（開關關閉時不使用） */
const BACKUP_LIST_PANEL_H = 740;
const BACKUP_LIST_SHIFT = 122;

/** 備份頁骨架：頂部說明、列表、新增手動備份（僅開關開啟時呼叫） */
function addBackupListSection(panel: Node, status: Label): void {
    text(panel, 'BackupNote', 580, 36, BACKUP_PAGE_NOTE, 22).node.setPosition(0, 340, 0);
    const rows = buildBackupRows(loadBackupEntries());
    const listValue = rows.length === 0
        ? t('save.io.list.empty', '目前沒有備份')
        : rows.map((r) => `${r.label}　${r.kindText}`).join('\n');
    text(panel, 'BackupList', 580, 110, listValue, 20).node.setPosition(0, -150, 0);
    button(panel, 'AddManual', -270, t('save.io.manual.add', '新增手動備份'), () => {
        const plan = planNewBackup(loadBackupEntries(), 'manual', null);
        // 手動已滿：只提示玩家自己選，不自動刪除
        if (plan.needsUserChoice) { status.string = backupFullChoiceText(); return; }
        status.string = t('save.io.manual.unavailable', '手動備份尚未開放，目前無法新增。');
    });
}

/** 存檔備份視窗：匯出與匯入（開關開啟時另加備份列表骨架） */
export function showSaveBackupModal(parent: Node, port: SaveExportPort): Node {
    const { root, panel } = overlay(parent, 'SaveBackupModal', BACKUP_RETENTION_ENABLED ? BACKUP_LIST_PANEL_H : 440);
    text(panel, 'Title', 580, 56, t('save.io.title', '存檔備份'), 32).node.setPosition(0, 160, 0);
    text(panel, 'Hint', 580, 60, t('save.io.hint', '瀏覽器清除資料會讓存檔消失，建議定期匯出一份自己留著。'), 20).node.setPosition(0, 100, 0);
    const status = text(panel, 'Status', 580, 80, '', 22);
    status.node.setPosition(0, -50, 0);
    let busy = false;
    const run = (job: () => Promise<string>): void => {
        if (busy) return;
        busy = true;
        job().then((msg) => { status.string = msg; }).catch(() => { status.string = t('save.io.error', '操作失敗，請稍後再試。'); }).then(() => { busy = false; });
    };
    button(panel, 'Export', 40, t('save.io.export', '匯出存檔'), () => run(() => exportSaveToFile(port)));
    button(panel, 'Import', -20, t('save.io.import', '匯入存檔'), () => run(() => importSaveFromFile(port)));
    button(panel, 'Close', -150, t('save.io.close', '關閉'), () => { root.destroy(); });
    if (BACKUP_RETENTION_ENABLED) {
        for (const child of panel.children) child.setPosition(child.position.x, child.position.y + BACKUP_LIST_SHIFT, 0);
        addBackupListSection(panel, status);
    }
    return root;
}
