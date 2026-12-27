/** 沒有可保存的後端（原生版或沒有 IndexedDB）：進大廳提示一次 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { showConfirmModal } from './ConfirmModal';

let warned = false;

export function warnVolatileSaveOnce(host: Node | null, show: typeof showConfirmModal = showConfirmModal): void {
    if (warned || !host?.isValid || !services().saveNotPersistent) return;
    warned = true;
    const tr = (key: string, fallback: string): string => services().i18n.tr(key, fallback);
    show(host, {
        touch: true,
        key: 'save.volatile',
        title: tr('ui.save', '儲存'),
        body: tr('ui.save_volatile.body', '這個環境不會保存進度，關掉遊戲就會重來。'),
        buttons: [{ label: tr('ui.close', '關閉'), primary: true }],
    });
}
