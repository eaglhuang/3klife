/** 存檔失敗讓玩家知道：常駐提示字，以及「已換季但還沒存好」的再存一次彈窗 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { showConfirmModal } from './ConfirmModal';

export function saveFailedHintText(): string {
    return services().i18n.tr('ui.save_failed.hint', '進度還沒存好，請清出儲存空間');
}

export function showSeasonUnsaved(host: Node | null, show: typeof showConfirmModal = showConfirmModal): void {
    if (!host?.isValid) return;
    const tr = (key: string, fallback: string): string => services().i18n.tr(key, fallback);
    show(host, {
        touch: true,
        key: 'save.season-unsaved',
        title: tr('ui.save', '儲存'),
        body: tr('ui.save_failed.season_body', '已經換季，但還沒存好。清出儲存空間後再存一次。'),
        buttons: [
            { label: tr('ui.close', '關閉') },
            {
                label: tr('ui.save_failed.retry', '再存一次'),
                primary: true,
                // 視窗關掉後下一幀再開，同名節點才不會撞到
                onClick: () => { void services().session.retrySave().then((ok) => {
                    if (ok) services().event.emit('SHOW_TOAST', { message: tr('ui.save_failed.saved', '已經存好了'), duration: 2 });
                    else setTimeout(() => showSeasonUnsaved(host, show), 50);
                }); },
            },
        ],
    });
}
