/** LifeRadialMenu：圓形選單版面（固定右下、不蓋人物卡）與好感行為每季 2 次 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { findButtonSize } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { LifeStreetTopBar } from '../assets/scripts/ui/life/cocos/LifeStreetTopBar';
import { radialLayout, RADIAL_ACTIONS, RADIAL_FRIENDSHIP_ID, RADIAL_MENU_MAX_SEC } from '../assets/scripts/ui/life/LifeRadialMenuModel';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import weights from '../assets/resources/data/friendship-action-weights.json';

export function createLifeRadialMenuSuite(): TestSuite {
    const suite = new TestSuite('LifeRadialMenu (大街圓形選單)');

    suite.test('390×844 與 844×390：六顆 44～64px、不超框不互疊、在人物卡與底欄之上、固定右下', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const bottom = findButtonSize(w, h).h * 1.35;
            const card = findButtonSize(w, h).h * 1.6; // 同 LifeCityMapPanel.cardSize
            const top = h * (h > w ? 0.09 : 0.13);
            const at = (headX: number, headY: number) => radialLayout({ w, h, headX, headY, headR: 20, bottom: bottom + card, top });
            const { d, buttons } = at(0, 0);
            assert.equals(RADIAL_ACTIONS.join(), buttons.map((b) => b.id).join());
            assert.isTrue(d >= 44 && d <= 64);
            assert.equals(JSON.stringify(buttons), JSON.stringify(at(-150, 100).buttons), '位置固定');
            const cancel = buttons.filter((b) => b.id === 'cancel')[0];
            for (const b of buttons) {
                assert.isTrue(b.x - d / 2 >= -w / 2 && b.x + d / 2 <= w / 2, `超框 ${w} ${b.id}`);
                assert.isTrue(b.y + h / 2 - d / 2 >= bottom + card, `蓋到人物卡 ${w} ${b.id}`);
                assert.isTrue(b.y + d / 2 <= h / 2 - top, `蓋到頂欄 ${w} ${b.id}`);
                assert.isTrue(b.x <= cancel.x && b.y >= cancel.y && b.x > -w / 2 + w * 0.4, '整組在右下');
                for (const o of buttons) if (o !== b) assert.isTrue(Math.max(Math.abs(b.x - o.x), Math.abs(b.y - o.y)) >= d, '按鈕重疊');
            }
        }
    });

    suite.test('城市地圖開著時舊大街標題列藏起來，關掉再顯示', () => {
        // cc 測試替身建不出整列，只掛 root 與返回鈕層（backHost 建構時必定存在）驗開關行為
        const root = { active: true };
        const backHost = { active: true };
        const bar = Object.assign(Object.create(LifeStreetTopBar.prototype), { root, backHost }) as LifeStreetTopBar;
        bar.setVisible(false);
        assert.isFalse(root.active);
        assert.isFalse(backHost.active, '返回鈕層也要一起藏');
        bar.setVisible(true);
        assert.isTrue(root.active);
        assert.isTrue(backHost.active, '返回鈕層也要一起顯示');
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('() => this.topBar?.setVisible(true));') >= 0);
        assert.isTrue(src.indexOf('this.topBar?.setVisible(false);') >= 0);
    });

    suite.test('別人在演劇情時，點旁人仍跳選單；參與者、三選一、小劇場才擋', () => {
        const story = Object.assign(Object.create(LifeStoryHost.prototype), {
            perf: {}, perfLife: { actor: 'a', target: 'b' }, lordPending: null, theater: null,
        }) as unknown as { blocksMenu(id: string): boolean; perf: unknown; lordPending: unknown; theater: unknown };
        const blocked = (id: string) => story.blocksMenu(id);
        assert.isFalse(blocked('c'), '旁人被別人的演出擋掉');
        assert.isTrue(blocked('a'));
        assert.isTrue(blocked('b'));
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        const body = src.slice(src.indexOf('private ringBlocked('), src.indexOf('private ringFigure('));
        assert.isTrue(body.indexOf('this.story?.blocksMenu(a.id)') >= 0 && body.indexOf('isPerforming') < 0, '圓鈕不可用全場演出判斷');
        story.perf = null;
        assert.isFalse(blocked('a'));
        story.lordPending = {};
        assert.isTrue(blocked('c'));
        story.lordPending = null;
        story.theater = {};
        assert.isTrue(blocked('c'));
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
