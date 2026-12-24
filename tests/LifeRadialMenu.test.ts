/** LifeRadialMenu：圓形選單版面（直拿 412／橫拿 892 不超框、不蓋到頭）與好感行為每季 2 次 */
import { assert, TestSuite } from './TestRunner';
import { radialLayout, RADIAL_ACTIONS, RADIAL_FRIENDSHIP_ID, RADIAL_MENU_MAX_SEC } from '../assets/scripts/ui/life/LifeRadialMenuModel';
import weights from '../assets/resources/data/friendship-action-weights.json';

export function createLifeRadialMenuSuite(): TestSuite {
    const suite = new TestSuite('LifeRadialMenu (大街圓形選單)');

    suite.test('直拿與橫拿、任意位置：五顆鈕不超框、互不重疊、不蓋到頭', () => {
        for (const [w, h] of [[412, 892], [892, 412]]) {
            for (let headX = -w / 2; headX <= w / 2; headX += 20) {
                for (let headY = -h / 2; headY <= h / 2; headY += 20) {
                    const headR = 30;
                    const { d, buttons } = radialLayout({ w, h, headX, headY, headR, bottom: h * 0.16, top: h * 0.14 });
                    assert.equals(RADIAL_ACTIONS.join(), buttons.map((b) => b.id).join());
                    assert.isTrue(d >= 70, '按鈕要大');
                    for (const b of buttons) {
                        assert.isTrue(Math.abs(b.x) + d / 2 <= w / 2 && Math.abs(b.y) + d / 2 <= h / 2, `超框 ${w} ${headX},${headY} ${b.id}`);
                        assert.isTrue(Math.hypot(b.x - headX, b.y - headY) >= headR + d / 2, `蓋到頭 ${b.id}`);
                        for (const o of buttons) if (o !== b) assert.isTrue(Math.hypot(b.x - o.x, b.y - o.y) >= d, '按鈕重疊');
                    }
                }
            }
        }
    });

    suite.test('一起吃飯／切磋用既有行為、每季上限 2；選單時間小於 15 秒', () => {
        const actions = (weights as unknown as { actions: Array<{ actionId: string; perSeasonCap: number }> }).actions;
        for (const id of [RADIAL_FRIENDSHIP_ID.eat, RADIAL_FRIENDSHIP_ID.spar]) {
            assert.equals(2, actions.find((a) => a.actionId === id)?.perSeasonCap);
        }
        assert.isTrue(RADIAL_MENU_MAX_SEC + 3 <= 15);
    });

    return suite;
}
