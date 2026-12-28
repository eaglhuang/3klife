// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1；使用者 2026-12-09 裁定「跳過即預設荊州」
/**
 * PlayerOriginOpening — 開局出身面板的接線（不改 LobbyScene 本體）。
 *
 * - 選定：只寫 playerOriginId，存檔後回呼接開場；禮物不在這裡發（後面的 startNewGame 會洗掉），改由宿命開局的 onNewGame 發。
 * - 跳過：寫 null（根據地退回荊州），不發禮物。
 * - LobbyScene 只需在 _finishIntro 呼叫 openPlayerOriginPick 一行（待 PROG-2-11371 解鎖後接上）。
 *
 * Unity 對照：角色建立完成後的一次性發放，發放內容查表、發放動作集中在一處。
 */
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { giftForPlayerOrigin } from '../../core/systems/PlayerOriginPick';
import { PlayerOriginPanel } from './PlayerOriginPanel';

/** 發放開局禮物：銀兩（wallet.earn）、道具（item.grant）、糧草（grain.grant）一律走共用 API。 */
export async function grantPlayerOriginGift(originId: string | null, api: Pick<ReturnType<typeof services>['api'], 'cmd'> = services().api): Promise<void> {
    const gift = giftForPlayerOrigin(originId);
    if (!gift) return;
    // 三樣一起落盤，不會只拿到一半
    await withSavesHeld(services().session, async () => {
        if (gift.silver > 0) await api.cmd('wallet.earn', { currency: 'silver', amount: gift.silver, reason: 'origin-gift' });
        for (const item of gift.items) {
            await api.cmd('item.grant', { itemId: item.itemId, qty: item.count, source: 'REWARD', sourceRef: 'origin-gift' });
        }
        if (gift.grain > 0) await api.cmd('grain.grant', { amount: gift.grain, reason: 'origin-gift' });
    });
}

/** 掛出出身面板；選定或跳過後寫入、存檔，再呼叫 done（禮物等新局開好才發）。 */
export function openPlayerOriginPick(parent: Node, done: () => void): PlayerOriginPanel {
    const session = services().session;
    const panel = new PlayerOriginPanel(parent, (key: string) => services().i18n.t(key), (originId) => {
        session.setPlayerOriginId(originId);
        void Promise.resolve()
            .then(() => session.save())
            .catch(() => undefined)
            .then(done);
    });
    panel.root.setSiblingIndex(parent.children.length - 1);
    return panel;
}
