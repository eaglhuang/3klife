// @spec-source → PROG-2-12361 標題設定「重新開始／還原上一局」
/**
 * SaveRestartDialogs — 標題設定視窗裡的「重新開始」「還原上一局」確認視窗。
 *
 * 流程：先讀出目前這局（與備份）的摘要寫進確認視窗；預設亮的是「取消」。確定後才呼叫存檔服務：
 * 重新開始＝備份驗過才清舊檔；還原＝目前這局與備份對調。成功後重新載入遊戲。
 * 備份、清除、對調的規則都在 PlayerSaveService，這裡只管畫面。
 */
import { BlockInputEvents, Button, Color, Label, Node, UITransform, game } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { PlayerRosterService } from '../../core/services/PlayerRosterService';
import type { SaveRestartResult } from '../../core/services/PlayerSaveService';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { SaveRestartInfoResult } from '../../shared/api/ApiCommands';
import { reloadApp, runRestartJob }from '../../core/services/SaveRestartRunner';
import { SAVE_RESTART_FALLBACK, composeBriefBody, failureKey } from '../../core/services/SaveRestartText';
import { SolidBackground } from '../components/SolidBackground';

function t(key: string): string {
    const text = services().i18n.t(key);
    return text === key ? (SAVE_RESTART_FALLBACK[key] ?? key) : text;
}

/** 確認視窗尺寸與字級（設計單位）。手機橫拿約 2.8 單位＝1 點，內文 34 約 12 點。 */
const PANEL_W = 900;
const PANEL_H = 540;
const TEXT_W = 840;
const TITLE_SIZE = 44;
const BODY_SIZE = 34;
const BTN_FONT = 36;
const BTN_H = 92;
const BTN_W = 360;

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

function btn(parent: Node, name: string, x: number, y: number, w: number, label: string, color: Color, onClick: () => void): Node {
    const node = box(parent, name, w, BTN_H, color);
    node.setPosition(x, y, 0);
    text(node, 'Label', w - 20, BTN_H - 8, label, BTN_FONT);
    node.addComponent(Button).transition = Button.Transition.NONE;
    node.on(Button.EventType.CLICK, onClick);
    return node;
}

const CANCEL_COLOR = new Color(176, 132, 62, 255); // 預設亮的選項（金）
const DANGER_COLOR = new Color(70, 52, 36, 255);    // 不亮，要刻意去點（深褐）

/** 目前這局與上一局備份的簡述（走 save.restartInfo 查詢；查不到當作沒有） */
export async function restartInfo(): Promise<SaveRestartInfoResult> {
    try {
        const res = await services().api.query<SaveRestartInfoResult>('save.restartInfo', {});
        if (!isApiFail(res)) return res.result;
    } catch { /* 查不到就當作沒有 */ }
    return { current: null, backup: null };
}

export type RestartKind = 'restart' | 'restore';

/** 在 parent 上開確認視窗；onFinished 在成功（準備重新載入）後呼叫 */
export async function showRestartConfirm(parent: Node, kind: RestartKind, onDone: () => void): Promise<Node | null> {
    const info = await restartInfo();
    const current = info.current;
    const backup = info.backup;
    if (kind === 'restart' && !current) return showMessage(parent, t('save.restart.confirm.title'), t('save.restart.fail.NO_SAVE'));
    if (kind === 'restore' && !backup) return showMessage(parent, t('save.restore.confirm.title'), t('save.restore.fail.NO_BACKUP'));

    const root = box(parent, kind === 'restart' ? 'SaveRestartConfirm' : 'SaveRestoreConfirm', 4000, 4000, new Color(16, 11, 7, 210));
    root.addComponent(BlockInputEvents);
    const panel = box(root, 'Panel', PANEL_W, PANEL_H, new Color(42, 30, 20, 252));
    text(panel, 'Title', TEXT_W, 64, t(`save.${kind}.confirm.title`), TITLE_SIZE).node.setPosition(0, 215, 0);
    const bodyKey = kind === 'restart' ? 'save.restart.confirm.brief' : (current ? 'save.restore.confirm.body' : 'save.restore.confirm.body_nocur');
    text(panel, 'Body', TEXT_W, 250, composeBriefBody(t(bodyKey), current, kind === 'restore' ? backup : null), BODY_SIZE).node.setPosition(0, 45, 0);
    const status = text(panel, 'Status', TEXT_W, 80, '', BODY_SIZE);
    status.node.setPosition(0, -120, 0);
    let busy = false;
    const close = (): void => { if (!busy) root.destroy(); };
    btn(panel, 'Cancel', -200, -205, BTN_W, t('ui.cancel'), CANCEL_COLOR, close);
    btn(panel, 'Ok', 200, -205, BTN_W, t(`save.${kind}.confirm.ok`), DANGER_COLOR, () => {
        if (busy) return;
        busy = true;
        status.string = t(`save.${kind}.working`);
        // 大廳按時遊戲還在跑：runRestartJob 先關自動存檔，失敗才重新打開
        const job: Promise<SaveRestartResult> = runRestartJob(kind, services().api, services().session);
        job.then((result) => {
            if (result.ok === false) { status.string = t(failureKey(kind, result.reason)); busy = false; return; }
            if (kind === 'restart') PlayerRosterService.clear();
            status.string = t(`save.${kind}.done`);
            onDone();
            setTimeout(() => reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { game.restart(); }), 600);
        }).catch(() => { status.string = t(failureKey(kind, 'RESTORE_FAILED')); busy = false; });
    });
    root.setSiblingIndex(parent.children.length - 1);
    return root;
}

function showMessage(parent: Node, title: string, body: string): Node {
    const root = box(parent, 'SaveRestartMessage', 4000, 4000, new Color(16, 11, 7, 210));
    root.addComponent(BlockInputEvents);
    const panel = box(root, 'Panel', PANEL_W, 400, new Color(42, 30, 20, 252));
    text(panel, 'Title', TEXT_W, 64, title, TITLE_SIZE).node.setPosition(0, 135, 0);
    text(panel, 'Body', TEXT_W, 140, body, BODY_SIZE).node.setPosition(0, 20, 0);
    btn(panel, 'Ok', 0, -130, BTN_W, t('save.io.close'), CANCEL_COLOR, () => { root.destroy(); });
    root.setSiblingIndex(parent.children.length - 1);
    return root;
}
