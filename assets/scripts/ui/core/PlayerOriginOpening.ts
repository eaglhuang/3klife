// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1；使用者 2026-12-09 裁定「跳過即預設荊州」
/**
 * PlayerOriginOpening — 開局出身面板的接線（不改 LobbyScene 本體）。
 *
 * - 選定：寫 playerOriginId，依出身發開局小禮物，存檔後才回呼接開場。
 * - 跳過：寫 null（根據地退回荊州），不發禮物。
 * - LobbyScene 只需在 _finishIntro 呼叫 openPlayerOriginPick 一行（待 PROG-2-11371 解鎖後接上）。
 *
 * Unity 對照：角色建立完成後的一次性發放，發放內容查表、發放動作集中在一處。
 */
import { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { giftForPlayerOrigin } from '../../core/systems/PlayerOriginPick';
import { PlayerOriginPanel } from './PlayerOriginPanel';

/** 發放開局禮物：銀兩入家族帳本、道具走 addItem。糧草目前只存資料，尚無入帳介面，暫不發。 */
export async function grantPlayerOriginGift(originId: string | null): Promise<void> {
    const gift = giftForPlayerOrigin(originId);
    if (!gift) return;
    const session = services().session;
    if (gift.silver > 0) session.silverLedger.creditSilver(gift.silver);
    for (const item of gift.items) {
        await session.addItem(item.itemId, item.count);
    }
}

/** 掛出出身面板；選定或跳過後寫入、發禮物、存檔，再呼叫 done。 */
export function openPlayerOriginPick(parent: Node, done: () => void): PlayerOriginPanel {
    const session = services().session;
    const panel = new PlayerOriginPanel(parent, (key: string) => services().i18n.t(key), (originId) => {
        session.setPlayerOriginId(originId);
        void grantPlayerOriginGift(originId)
            .then(() => session.save())
            .catch(() => undefined)
            .then(done);
    });
    panel.root.setSiblingIndex(parent.children.length - 1);
    return panel;
}
