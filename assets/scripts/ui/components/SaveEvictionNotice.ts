/** 沒核准永久儲存時，提醒一次「長時間沒開可能被清掉」（saveGuard 開關） */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { claimEvictionWarning } from '../../core/services/SaveGuard';
import { defaultKeyValueStore } from '../../core/api/remote/ServerLink';
import { uiConfirm } from '../kit/UiPopup';

export async function remindEvictionOnce(host: Node | null, show: typeof uiConfirm = uiConfirm): Promise<void> {
    const pending = services().persistResult;
    if (!pending) return;
    const result = await pending;
    if (!host?.isValid || !claimEvictionWarning(result, defaultKeyValueStore())) return;
    await show(host, {
        key: 'save.guard.evict',
        title: { key: 'ui.save', zhTW: '儲存' },
        body: { key: 'ui.save_guard.evict_body', zhTW: '長時間沒開遊戲，瀏覽器可能會清掉進度。\n建議偶爾匯出一份存檔留著。' },
        confirm: { key: 'ui.close', zhTW: '關閉' },
    });
}
