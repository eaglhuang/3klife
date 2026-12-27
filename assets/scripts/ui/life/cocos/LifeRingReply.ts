/** LifeRingReply — 說話後回一句（兩選項）或結束；共用按鈕 */
import { Node } from 'cc';
import { mountUiButton } from '../../kit/UiButton';
import { uiNode } from '../../kit/UiKitNodes';
import { RING_ZH } from './LifeRingData';

export type RingReplyPick = 'agree' | 'tease' | 'end';

/** y＝按鈕列中心（parent 座標，水平置中） */
export function openRingReply(parent: Node, y: number, unit: number, onPick: (pick: RingReplyPick) => void): Node {
    const root = uiNode(parent, 'LifeRingReply');
    const picks: ReadonlyArray<[RingReplyPick, string]> = [['agree', 'life.ring.reply_agree'], ['tease', 'life.ring.reply_tease'], ['end', 'life.ring.end']];
    picks.forEach(([pick, key], i) => {
        const btn = mountUiButton(root, { id: `life.ring.${pick}`, role: pick === 'end' ? 'secondary' : 'primary', text: { key, zhTW: RING_ZH[key] } }, () => onPick(pick));
        btn.place((i - 1) * 112 * unit, y, 104 * unit, 56 * unit);
    });
    return root;
}
