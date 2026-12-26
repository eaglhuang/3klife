// @spec-source → 1226-f 新版提示
/** 進大廳與切回分頁時比對版本，有新版跳一次確認窗。 */
import { Game, game, Node } from 'cc';
import { buildUpdateCheck } from '../../core/services/BuildUpdateCheck';
import { createBuildUpdatePromptFlow } from '../../core/services/BuildUpdatePromptFlow';
import { reloadApp } from '../../core/services/SaveRestartRunner';
import { showConfirmModal } from './ConfirmModal';

/** 翻譯申請中（i18n-requests/build-update-1226f.json）：併入語系檔前先用中文 */
const BUILD_UPDATE_PENDING_ZH = {
    'ui.build_update.title': '有新版本了',
    'ui.build_update.body': '重新整理就能換成最新版。',
    'ui.build_update.reload': '重新整理',
    'ui.build_update.later': '稍後',
} as const;

export interface BuildUpdatePromptOptions {
    t: (key: string) => string;
    /** 現在適不適合跳窗與重整（典禮、換季彈窗、別的畫面開著就不行） */
    canShow: () => boolean;
    /** 重整前存檔；false＝沒存成 */
    save: () => Promise<boolean>;
}

/** 確認窗按下後到節點真的銷毀要到那一幀結束；晚一點再判斷大廳忙不忙，不然會把自己這個窗算成忙 */
export const BUILD_UPDATE_AFTER_CLOSE_MS = 100;

/** 立刻檢查一次，之後每次切回分頁再檢查；回傳解除函式（場景銷毀時呼叫） */
export function installBuildUpdatePrompt(host: Node, options: BuildUpdatePromptOptions): () => void {
    const text = (key: keyof typeof BUILD_UPDATE_PENDING_ZH): string => {
        const found = options.t(key);
        return found === key ? BUILD_UPDATE_PENDING_ZH[key] : found;
    };
    const flow = createBuildUpdatePromptFlow({
        pendingId: () => buildUpdateCheck.pendingId(),
        dismiss: (id) => buildUpdateCheck.dismiss(id),
        canShow: () => host.isValid && options.canShow(),
        show: (onReload, onLater) => {
            showConfirmModal(host, {
                touch: true,
                key: 'build-update',
                title: text('ui.build_update.title'),
                body: text('ui.build_update.body'),
                buttons: [
                    { label: text('ui.build_update.later'), onClick: onLater },
                    { label: text('ui.build_update.reload'), primary: true, onClick: () => { setTimeout(onReload, BUILD_UPDATE_AFTER_CLOSE_MS); } },
                ],
            });
        },
        save: options.save,
        reload: () => { reloadApp((globalThis as { location?: { reload?: () => void } }).location, () => { (game as unknown as { restart(): void }).restart(); }); },
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
    const check = (): void => { void flow.check(); };
    game.on(Game.EVENT_SHOW, check);
    check();
    return () => {
        flow.dispose();
        game.off(Game.EVENT_SHOW, check);
    };
}
