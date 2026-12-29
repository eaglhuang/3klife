/**
 * 統兵評價彈窗：返回一律在右上。彈窗自己不要左下的返回鈕（popup.back），右上的 × 即為返回。共用的 kit 不動。
 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { createCommandRatingView, commandRows } from '../assets/scripts/ui/components/CommandRatingPanel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const find = (root: Node, name: string): Node | null =>
    (root.name === name ? root : root.children.reduce<Node | null>((hit, c) => hit ?? find(c, name), null));

const rider = { id: 'g1', templateId: 'GEN_G1', name: '甲', gender: '男', age: 45, str: 90, int: 60, lea: 90, pol: 60, cha: 60, luk: 50, troopAptitude: { CAVALRY: 'S', ARCHER: 'D' } } as unknown as GeneralConfig;

export function createCommandRatingBackCornerSuite(): TestSuite {
    const suite = new TestSuite('統兵評價返回鍵在右上');
    suite.test('彈窗沒有左下的返回鈕（popup.back 不出現）', () => withNodes(() => {
        const host = new Node('Canvas');
        host.addComponent(UITransform).setContentSize(1280, 720);
        const panel = new Node('panel'); panel.parent = host; panel.addComponent(UITransform).setContentSize(1280, 720);
        const stats = new Node('stats'); stats.parent = panel; stats.addComponent(UITransform).setContentSize(810, 96); stats.setPosition(0, 0, 0);
        const handle = createCommandRatingView(() => host, () => undefined);
        handle.show(stats, { name: '甲', rows: commandRows(rider, [], { weather: 'clear' }), current: 'cavalry' });
        (panel.children.find((c) => c.name === 'UiButton:commandRating.chip') ?? find(panel, 'UiButton:commandRating.chip'))!.emit(Node.EventType.TOUCH_START);
        find(panel, 'UiButton:commandRating.chip')!.emit(Node.EventType.TOUCH_END);
        const popup = find(host, 'UiPopup:sortie.commandRating')!;
        const back = find(popup, 'UiButton:popup.back');
        assert.isTrue(back === null || back.active === false, '不應有左下的返回鈕');
        assert.isTrue(find(popup, 'Close') !== null, '右上的 × 應保留');
        handle.close();
    }));
    return suite;
}
