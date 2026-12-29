// @spec-source → docs/cloud-drivers/mount-design.md 第 3 節
/** MountCards — 得馬卡、商隊買馬、偶遇收馬的彈窗（?mount=1）。內容由 GameSession 排隊，這裡只顯示。 */
import type { Node } from 'cc';
import { isApiFail } from '../../shared/api/ApiProtocol';
import { GAME_SESSION_EVENTS, type MountNotice } from '../../core/managers/GameSession';
import { services } from '../../core/managers/ServiceLoader';
import { mountDefOf, mountOn } from '../../core/systems/mount/MountData';
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { uiString } from '../kit/UiKitNodes';
import type { UiConfirmView, UiText } from '../kit/UiKitTypes';
import { uiConfirm } from '../kit/UiPopup';

export const MOUNT_CARD_UI = {
    gotTitle: { key: 'ui.mount.got_title', zhTW: '得到坐騎' },
    city: (name: string): UiText => ({ key: 'ui.mount.got_city', zhTW: '攻下城池，得到{0}。已牽入馬廄，可到武將詳情配馬。', args: [name] }),
    merit: (name: string): UiText => ({ key: 'ui.mount.got_merit', zhTW: '武將立功升階，獲賜{0}。已牽入馬廄，可到武將詳情配馬。', args: [name] }),
    slain: (name: string): UiText => ({ key: 'ui.mount.got_slain', zhTW: '斬敵將，得到他的坐騎{0}。已牽入馬廄，可到武將詳情配馬。', args: [name] }),
    ok: { key: 'ui.mount.got_ok', zhTW: '知道了' },
    caravanTitle: { key: 'ui.mount.caravan_title', zhTW: '西域商隊' },
    caravanBody: (name: string, price: number): UiText => ({ key: 'ui.mount.caravan_body', zhTW: '商隊牽來{0}，開價黃金 {1}。要買嗎？', args: [name, String(price)] }),
    buy: { key: 'ui.mount.caravan_buy', zhTW: '買下' },
    encounterTitle: { key: 'ui.mount.encounter_title', zhTW: '路遇良馬' },
    encounterBody: (name: string, food: number): UiText => ({ key: 'ui.mount.encounter_body', zhTW: '路邊有一匹無主的{0}。花軍糧 {1} 餵養，便能收下。', args: [name, String(food)] }),
    feed: { key: 'ui.mount.encounter_feed', zhTW: '餵養收下' },
    pass: { key: 'ui.mount.pass', zhTW: '不理' },
    goldLow: { key: 'ui.mount.gold_low', zhTW: '黃金不足，商隊牽著馬走了。' },
    foodLow: { key: 'ui.mount.food_low', zhTW: '軍糧不足，沒能收下這匹馬。' },
} as const;

function viewOf(notice: MountNotice): UiConfirmView {
    const def = mountDefOf(notice.k);
    const name = def ? uiString({ key: def.nameKey, zhTW: def.name }) : notice.k;
    const key = 'mount.card';
    if (notice.kind === 'got') return { key, title: MOUNT_CARD_UI.gotTitle, body: MOUNT_CARD_UI[notice.source](name), confirm: MOUNT_CARD_UI.ok };
    if (notice.source === 'caravan') {
        return { key, title: MOUNT_CARD_UI.caravanTitle, body: MOUNT_CARD_UI.caravanBody(name, notice.offer.price ?? 0), confirm: MOUNT_CARD_UI.buy, cancel: MOUNT_CARD_UI.pass };
    }
    return { key, title: MOUNT_CARD_UI.encounterTitle, body: MOUNT_CARD_UI.encounterBody(name, notice.food ?? 0), confirm: MOUNT_CARD_UI.feed, cancel: MOUNT_CARD_UI.pass };
}

function toast(text: UiText): void {
    services().event.emit('SHOW_TOAST', { message: uiString(text), duration: 3 });
}

export async function acceptMountCard(notice: MountNotice, onPaid?: () => void): Promise<void> {
    if (notice.kind !== 'offer') return;
    const price = notice.offer.price ?? 0;
    const api = services().api;
    // 扣黃金和牽馬寫在同一筆
    await withSavesHeld(services().session, async () => {
        if (price > 0 && isApiFail(await api.cmd('wallet.spend', { currency: 'gold', amount: price, reason: 'mount-caravan' }))) {
            toast(MOUNT_CARD_UI.goldLow);
            return;
        }
        const result = await services().session.takeMountOffer(notice);
        if (result !== 'ok' && price > 0) await api.cmd('wallet.earn', { currency: 'gold', amount: price, reason: 'mount-caravan-refund' });
        if (result === 'food_low') toast(MOUNT_CARD_UI.foodLow);
        if (price > 0) onPaid?.();
    });
}

/** 目前掛著的場景；只讓最後掛上的那個跳卡，避免彈到被蓋住的大廳 */
const hosts: Array<{ node: Node; kick: () => void }> = [];

/** 同一時間只有一張坐騎卡在跳：uiConfirm 以同鍵快取 pending，兩個 host 同時問會串到同一個答案（R57）。持有者被銷毀即釋放 */
let drawing: Node | null = null;

/** 掛在場景上：有卡就一張張跳。只有給 onPaid（付完黃金刷新頂欄）的場景接商隊。回傳解除訂閱 */
export function attachMountCards(host: Node, onPaid?: () => void): () => void {
    if (!mountOn()) return () => {};
    const drain = async (): Promise<void> => {
        if (drawing && drawing.isValid) return;
        drawing = host;
        try {
            while (host.isValid && host.activeInHierarchy && hosts[hosts.length - 1]?.node === host) {
                const notice = services().session.peekMountNotice(!!onPaid);
                if (!notice) break;
                const answer = await uiConfirm(host, viewOf(notice));
                // 畫面被關掉、沒有選：留著下次再問
                if (answer === 'dismissed') break;
                services().session.dropMountNotice(notice);
                if (answer === 'confirm') await acceptMountCard(notice, onPaid);
            }
        } finally {
            if (drawing === host) drawing = null;
            // 先前被占用而擋下的最後一個 host 接手
            const top = hosts[hosts.length - 1];
            if (top && top.node !== host) top.kick();
        }
    };
    // 等呼叫端這一輪做完（存檔、換場景）再跳
    const later = (): void => { setTimeout(() => void drain(), 0); };
    hosts.push({ node: host, kick: later });
    later();
    const off = services().event.on(GAME_SESSION_EVENTS.MountNotice, later);
    return () => {
        off();
        const at = hosts.map((h) => h.node).lastIndexOf(host);
        if (at >= 0) hosts.splice(at, 1);
        // 持有者離開後無人持鎖：最上層的 host 補跳一次（R60b）
        if (!drawing?.isValid) hosts[hosts.length - 1]?.kick();
    };
}
