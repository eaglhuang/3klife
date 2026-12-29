// @spec-source → 設定新畫面（PROG-2-12418），設計圖 橫式／直式 14～17
/**
 * SettingsLayout — 設定、存檔備份、重新開始／還原確認的排版（純 TS）：橫屏三欄，直屏三段。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { SaveBrief } from '../../core/services/PlayerSaveService';
import { savedAtLabel } from '../../core/services/SaveRestartText';
import type { SettingsT, SettingsTextKey } from './SettingsText';
import { LOCALE_CHOICES } from '../../core/systems/LocalePref';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const SETTINGS_BG = 'life/scenes/gov_hall';

export type SettingsToggle = 'bgm' | 'sfx' | 'reduceMotion' | 'hitStop' | 'autoPause';
export type SettingsToggles = Readonly<Record<SettingsToggle, boolean>>;

export interface SettingsScreen { frame: UxFrame; items: UxItem[] }
export interface SettingsMainView {
    back: string;
    toggles: SettingsToggles;
    /** 上一局備份；沒有就不出現「還原上一局」 */
    backup: SaveBrief | null;
    /** 版本那一行；連點時後面接提示 */
    version: string;
    /** 目前語言；給了才畫語言切換 */
    locale?: string;
}
export interface SettingsBackupView { back: string; canImport: boolean; status: string }
export interface SettingsConfirmView {
    kind: 'restart' | 'restore';
    title: string;
    body: string;
    ok: string;
    current: SaveBrief | null;
    backup: SaveBrief | null;
    /** 進行中或失敗的訊息，取代內文最後一句 */
    status: string;
    busy: boolean;
    /** 不能做的時候只留說明與關閉 */
    /** 第二次確認（按鈕左右對調） */
    again?: boolean;
    messageOnly: boolean;
}

type Row = { action: string; name: string; title: string; sub: string; on?: boolean };

const SEASONS: readonly SettingsTextKey[] = ['ui.theme.name.spring', 'ui.theme.name.summer', 'ui.theme.name.autumn', 'ui.theme.name.winter'];

export function seasonText(brief: SaveBrief, t: SettingsT): string {
    return t('ui.settings.season', String(brief.year), t(SEASONS[(brief.season - 1 + 4) % 4]));
}

function drawSwitch(f: UxFrame, out: UxItem[], r: UxRect, on: boolean, t: SettingsT): void {
    const p = f.portrait;
    const half = r.w / 2;
    out.push({ k: 'box', style: 'rowDone', ...r });
    out.push({ k: 'box', style: 'paper', x: on ? r.x : r.x + half, y: r.y, w: half, h: r.h });
    const size = p ? 14 : 30;
    out.push({ k: 'text', text: t('ui.settings.on'), size, bold: true, align: 'center', color: on ? 'ink' : 'dim', x: r.x, y: r.y, w: half, h: r.h });
    out.push({ k: 'text', text: t('ui.settings.off'), size, bold: true, align: 'center', color: on ? 'dim' : 'ink', x: r.x + half, y: r.y, w: half, h: r.h });
}

function drawRow(f: UxFrame, out: UxItem[], r: UxRect, row: Row, t: SettingsT): void {
    const p = f.portrait;
    const pad = p ? 12 : 20;
    const toggle = row.on !== undefined;
    out.push({ k: 'button', name: row.name, action: row.action, style: 'row', icon: toggle ? undefined : 'right', ...r });
    const sw = p ? 104 : 160;
    const sh = p ? 34 : 76;
    const w = r.w - pad * 2 - (toggle ? sw + (p ? 10 : 12) : (p ? 18 : 30));
    const titleH = p ? 21 : 46;
    const subH = row.sub ? (p ? 18 : 40) : 0;
    const y = r.y + (r.h - titleH - subH) / 2;
    out.push({ k: 'text', text: row.title, size: p ? 16 : 32, bold: true, color: 'cream', x: r.x + pad, y, w, h: titleH });
    if (row.sub) out.push({ k: 'text', text: row.sub, size: p ? UX_MIN.portrait.font : UX_MIN.landscape.font, color: 'dim', x: r.x + pad, y: y + titleH, w, h: subH });
    if (toggle) drawSwitch(f, out, { x: r.x + r.w - pad - sw + (p ? 4 : 6), y: r.y + (r.h - sh) / 2, w: sw, h: sh }, !!row.on, t);
}

export function settingsMainScreen(width: number, height: number, v: SettingsMainView, t: SettingsT, insets?: UxInsets): SettingsScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, SETTINGS_BG, 0.36);
    const top = uxHeader(f, out, { back: v.back, backName: 'BtnSettingsBack', title: t('ui.settings'), sub: t('ui.settings.sub') });
    const { x, y, w, h } = f.safe;
    const toggle = (key: SettingsToggle, sub = ''): Row => ({ action: `toggle:${key}`, name: `Toggle_${key}`, title: t(`ui.settings.${key}`), sub, on: v.toggles[key] });
    const groups: Array<{ title: string; rows: Row[] }> = [
        { title: t('ui.settings.group.av'), rows: [toggle('bgm'), toggle('sfx'), toggle('reduceMotion', t('ui.settings.reduceMotion.sub'))] },
        { title: t('ui.settings.group.battle'), rows: [toggle('hitStop', t('ui.settings.hitStop.sub')), toggle('autoPause', t('ui.settings.autoPause.sub'))] },
        {
            title: t('ui.settings.group.save'),
            rows: [
                { action: 'backup', name: 'ExportSave', title: t('save.io.title'), sub: t('ui.settings.backup.sub') },
                ...(v.backup ? [{ action: 'restore', name: 'RestoreLast', title: t('save.restore.btn'), sub: t('ui.settings.brief', seasonText(v.backup, t), String(v.backup.generals)) }] : []),
                { action: 'restart', name: 'RestartGame', title: t('save.restart.btn'), sub: t('ui.settings.restart.sub') },
            ],
        },
    ];
    // 直屏矮機多一排語言鈕時收緊框線與間距，列高才夠按
    const tight = p && !!v.locale && h < 740;
    const pad = p ? 12 : 28;
    const gap = p ? (tight ? 3 : 8) : 22;
    const inX = p ? 10 : 24;
    const padTop = p ? (tight ? 2 : 6) : 14;
    const padBottom = p ? (tight ? 3 : 9) : 22;
    const titleH = p ? (tight ? 20 : 25) : 54;
    const rowGap = p ? (tight ? 3 : 6) : 14;
    const verH = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const verY = y + h - (p ? 8 : 16) - verH;
    // 語言切換：橫屏和版本同一排（左），直屏在版本上面另起一排
    const langY = v.locale && p ? verY - verH - 6 : verY;
    const room = langY - (p ? 8 : 20) - top;
    const frameH = padTop + titleH + padBottom;
    const count = groups.reduce((n, g) => n + g.rows.length, 0);
    const rowH = p
        ? Math.min(68, (room - frameH * groups.length - gap * (groups.length - 1) - rowGap * (count - groups.length)) / count)
        : Math.min(130, (room - frameH - rowGap * 2) / 3);
    let gx = x + pad;
    let gy = top;
    const gw = p ? w - pad * 2 : (w - pad * 2 - gap * (groups.length - 1)) / groups.length;
    for (const g of groups) {
        const gh = p ? frameH + g.rows.length * rowH + (g.rows.length - 1) * rowGap : frameH + rowH * 3 + rowGap * 2;
        out.push({ k: 'box', style: 'panel', x: gx, y: gy, w: gw, h: gh });
        out.push({ k: 'text', text: g.title, size: p ? 17 : 36, bold: true, color: 'hi', x: gx + inX, y: gy + padTop, w: gw - inX * 2, h: titleH });
        g.rows.forEach((row, i) => drawRow(f, out, { x: gx + inX, y: gy + padTop + titleH + i * (rowH + rowGap), w: gw - inX * 2, h: rowH }, row, t));
        if (p) gy += gh + gap; else gx += gw + gap;
    }
    const size = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    let verW = p ? 320 : 760;
    let verX = x + (w - verW) / 2;
    if (v.locale) {
        const lg = p ? 4 : 8;
        const lw = p ? (w - pad * 2 - lg * 3) / 4 : 170;
        LOCALE_CHOICES.forEach(([code, label], i) => {
            out.push({ k: 'button', name: `Lang_${code}`, action: `lang:${code}`, style: code === v.locale ? 'gold' : 'dark', label, size, x: x + pad + i * (lw + lg), y: langY, w: lw, h: verH });
        });
        if (!p) {
            const left = x + pad + 4 * lw + 3 * lg + 16;
            verW = Math.min(760, x + w - pad - left);
            verX = x + w - pad - verW;
        }
    }
    out.push({ k: 'button', name: 'Version', action: 'version', style: 'rowDone', label: v.version, size, x: verX, y: verY, w: verW, h: verH });
    return { frame: f, items: out };
}

export function settingsBackupScreen(width: number, height: number, v: SettingsBackupView, t: SettingsT, insets?: UxInsets): SettingsScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, SETTINGS_BG, 0.36);
    const top = uxHeader(f, out, { back: v.back, backName: 'BtnBackupBack', title: t('save.io.title'), sub: '' });
    const { cx, cw } = backupColumn(f);
    const padX = p ? 16 : 40;
    const padY = p ? 14 : 24;
    const gap = p ? 14 : 24;
    const btnH = p ? 64 : 124;
    const body = uxFitText(t('ui.settings.backup.body'), cw - padX * 2, p ? 190 : 260, p ? 17 : 36, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    let y = top + (p ? 4 : 12);
    out.push({ k: 'box', style: 'paper', x: cx, y, w: cw, h: body.height + padY * 2 });
    out.push({ k: 'text', text: t('ui.settings.backup.body'), size: body.size, color: 'ink', wrap: true, valign: 'top', x: cx + padX, y: y + padY, w: cw - padX * 2, h: body.height });
    y += body.height + padY * 2 + gap;
    out.push({ k: 'button', name: 'Export', action: 'export', style: 'gold', label: t('save.io.export'), sub: t('ui.settings.export.sub'), size: p ? 19 : 42, x: cx, y, w: cw, h: btnH });
    y += btnH + gap;
    if (v.canImport) {
        const h = p ? 54 : 106;
        out.push({ k: 'button', name: 'Import', action: 'import', style: 'dark', label: t('save.io.import'), size: p ? 17 : 36, x: cx, y, w: cw, h });
        y += h + gap;
    }
    const note = backupHintLayout(f, y, v.canImport, v.status);
    if (note.hintBox) {
        const b = note.hintBox;
        out.push({ k: 'text', text: t('ui.settings.import.where'), size: note.hintSize, color: 'dim', align: 'center', x: b.x, y: b.y, w: b.w, h: b.h });
    }
    if (note.statusBox) {
        const b = note.statusBox;
        out.push({ k: 'text', text: v.status, size: note.statusSize, color: 'hi', align: 'center', valign: 'top', wrap: true, x: b.x, y: b.y, w: b.w, h: b.h });
    }
    return { frame: f, items: out };
}

/** 存檔備份頁的內容欄（橫屏固定 1000，直屏留邊 12） */
function backupColumn(f: UxFrame): { cx: number; cw: number } {
    const { x, w } = f.safe;
    const cw = f.portrait ? w - 24 : 1000;
    return { cx: x + (w - cw) / 2, cw };
}

export interface BackupHintLayout {
    /** 沒有匯入鈕時才顯示「要讀回匯出的檔案，請到標題畫面」；不受狀態文字影響 */
    hintVisible: boolean;
    hintBox: UxRect | null;
    hintSize: number;
    statusBox: UxRect | null;
    statusSize: number;
}

/** 提示與狀態文字的框：提示在 y 起，狀態文字接在提示下方（有提示才留間距），兩者互不相交。y 是匯出／匯入鈕之後的起點。 */
export function backupHintLayout(f: UxFrame, y: number, canImport: boolean, statusText: string): BackupHintLayout {
    const p = f.portrait;
    const { cx, cw } = backupColumn(f);
    const hintVisible = !canImport;
    const hintH = p ? 24 : 48;
    const hintBox = hintVisible ? { x: cx, y, w: cw, h: hintH } : null;
    let statusBox: UxRect | null = null;
    let statusSize = p ? 16 : 34;
    if (statusText) {
        const statusY = hintVisible ? y + hintH + (p ? 8 : 12) : y;
        const fit = uxFitText(statusText, cw, p ? 90 : 132, p ? 16 : 34, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
        statusBox = { x: cx, y: statusY, w: cw, h: fit.height };
        statusSize = fit.size;
    }
    return { hintVisible, hintBox, hintSize: p ? 14 : 30, statusBox, statusSize };
}

function drawBrief(f: UxFrame, out: UxItem[], r: UxRect, lines: readonly [string, string, string, string]): void {
    const p = f.portrait;
    out.push({ k: 'box', style: 'row', ...r });
    const sizes = p ? [14, 18, 15, 13] : [30, 40, 32, 29];
    const heights = p ? [22, 28, 23, 20] : [46, 62, 48, 44];
    let y = r.y + (r.h - heights.reduce((a, b) => a + b, 0)) / 2;
    lines.forEach((text, i) => {
        if (text) out.push({ k: 'text', text, size: sizes[i], bold: i < 3, color: i === 1 ? 'hi' : i === 2 ? 'cream' : 'dim', align: 'center', x: r.x + (p ? 4 : 12), y, w: r.w - (p ? 8 : 24), h: heights[i] });
        y += heights[i];
    });
}

export function settingsConfirmScreen(width: number, height: number, v: SettingsConfirmView, t: SettingsT, insets?: UxInsets): SettingsScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, SETTINGS_BG, 0.28);
    const title = t(v.kind === 'restart' ? 'save.restart.btn' : 'save.restore.btn');
    const top = uxHeader(f, out, { back: t('ui.settings.back'), backName: 'BtnConfirmBack', title, sub: '' });
    const { x, y, w, h } = f.safe;
    const cw = p ? w - 28 : 1040;
    const cx = x + (w - cw) / 2;
    const padX = p ? 16 : 50;
    const iw = cw - padX * 2;
    const ix = cx + padX;
    const padY = p ? 18 : 32;
    const gap = p ? 12 : 22;
    const titleH = p ? 30 : 64;
    const btnH = p ? 58 : 116;
    const cards = v.kind === 'restore' && !v.messageOnly;
    const cardH = cards ? (p ? 106 : 220) : 0;
    const text = v.status || v.body;
    const bodyMax = p ? 190 : (cards ? 110 : 260);
    const fit = uxFitText(text, iw, bodyMax, p ? 16 : 36, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    // 內文區保留三行，換成進行中訊息時視窗不會跳動
    const bodyH = Math.max(fit.height, cards ? (p ? 48 : 100) : (p ? 72 : 160));
    const ph = padY * 2 + titleH + gap + (cards ? cardH + gap : 0) + bodyH + gap + btnH;
    const py = Math.max(top, top + (y + h - top - ph) * 0.4);
    out.push({ k: 'box', style: 'panel', x: cx, y: py, w: cw, h: ph });
    let at = py + padY;
    out.push({ k: 'text', text: v.title, size: p ? 20 : 44, bold: true, color: 'hi', align: 'center', x: ix, y: at, w: iw, h: titleH });
    at += titleH + gap;
    if (cards) {
        const half = (iw - (p ? 10 : 20)) / 2;
        const cur = v.current;
        const bak = v.backup;
        drawBrief(f, out, { x: ix, y: at, w: half, h: cardH }, cur
            ? [t('ui.settings.restore.now'), seasonText(cur, t), t('ui.settings.generals', String(cur.generals)), t('ui.settings.restore.toBackup')]
            : [t('ui.settings.restore.now'), t('ui.settings.restore.none'), '', '']);
        if (bak) drawBrief(f, out, { x: ix + iw - half, y: at, w: half, h: cardH }, [t('ui.settings.restore.next'), seasonText(bak, t), t('ui.settings.generals', String(bak.generals)), bak.savedAt ? t('ui.settings.restore.savedAt', savedAtLabel(bak.savedAt)) : '']);
        at += cardH + gap;
    }
    out.push({ k: 'text', text, size: fit.size, color: 'cream', align: 'center', wrap: true, x: ix, y: at, w: iw, h: bodyH });
    at += bodyH + gap;
    const size = p ? 18 : 40;
    if (v.messageOnly) {
        out.push({ k: 'button', name: 'Ok', action: 'back', style: 'gold', label: t('save.io.close'), size, x: ix, y: at, w: iw, h: btnH });
        return { frame: f, items: out };
    }
    const bw = (iw - (p ? 10 : 20)) / 2;
    // 二次確認左右對調：原地連點兩下會落在取消
    const right = ix + iw - bw;
    out.push({ k: 'button', name: 'Cancel', action: 'back', style: 'gold', label: t('ui.cancel'), size, disabled: v.busy, x: v.again ? right : ix, y: at, w: bw, h: btnH });
    out.push({ k: 'button', name: 'Ok', action: 'ok', style: 'danger', label: v.ok, size: p ? 16 : 36, disabled: v.busy, x: v.again ? ix : right, y: at, w: bw, h: btnH });
    return { frame: f, items: out };
}
