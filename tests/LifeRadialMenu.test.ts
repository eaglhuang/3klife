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
        // cc 測試替身建不出整列，只掛一個 root 驗開關行為
        const root = { active: true };
        const bar = Object.assign(Object.create(LifeStreetTopBar.prototype), { root }) as LifeStreetTopBar;
        bar.setVisible(false);
        assert.isFalse(root.active);
        bar.setVisible(true);
        assert.isTrue(root.active);
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('() => this.topBar?.setVisible(true));') >= 0);
        assert.isTrue(src.indexOf('this.topBar?.setVisible(false);') >= 0);
    });

    suite.test('別人在演劇情時，點旁人仍跳圓鈕；參與者、三選一、小劇場才擋', () => {
        const story = Object.assign(Object.create(LifeStoryHost.prototype), {
            perf: {}, perfLife: { actor: 'a', target: 'b' }, lordPending: null, theater: null,
        }) as unknown as { blocksMenu(id: string): boolean; perf: unknown; lordPending: unknown; theater: unknown };
        const blocked = (id: string) => story.blocksMenu(id);
        assert.isFalse(blocked('c'), '旁人被別人的演出擋掉');
        assert.isTrue(blocked('a'));
        assert.isTrue(blocked('b'));
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        const body = src.slice(src.indexOf('private radialBlocked('), src.indexOf('private openRadial('));
        assert.isTrue(body.indexOf('this.story?.blocksMenu(a.id)') >= 0 && body.indexOf('isPerforming') < 0, '圓鈕不可用全場演出判斷');
        story.perf = null;
        assert.isFalse(blocked('a'));
        story.lordPending = {};
        assert.isTrue(blocked('c'));
        story.lordPending = null;
        story.theater = {};
        assert.isTrue(blocked('c'));
    });

    suite.test('別人在演劇情時點大街的人：圓鈕節點存在', () => {
        // require：不讓型別檢查順著大場景檔一路編下去
        const { LifeProtoScene } = require('../assets/scripts/ui/life/cocos/LifeProtoScene');
        const { LifeStoryHost } = require('../assets/scripts/ui/life/cocos/LifeStoryHost');
        const cc = require('cc');
        const { Node } = cc;
        // cc 測試替身缺的畫面方法補空函式
        const noop = () => undefined;
        const added: Array<() => void> = [];
        const add = (proto: Record<string, unknown>, names: string) => { for (const n of names.split(' ')) if (!proto[n]) { proto[n] = noop; added.push(() => { delete proto[n]; }); } };
        add(cc.UITransform.prototype, 'setAnchorPoint setContentSize');
        add(cc.Graphics.prototype, 'clear rect roundRect circle ellipse moveTo lineTo bezierCurveTo quadraticCurveTo arc close fill stroke');
        add(Node.prototype, 'setPosition on off');
        add(Node.prototype, 'destroy');
        if (!Node.prototype.addChild) { Node.prototype.addChild = function (this: { children: unknown[] }, c: { parent: unknown }) { c.parent = this; this.children.push(c); }; added.push(() => { delete Node.prototype.addChild; }); }
        try {
            const story = Object.assign(Object.create(LifeStoryHost.prototype), {
                perf: {}, perfLife: { actor: 'a', target: 'b' }, lordPending: null, theater: null,
            });
            const node = new Node('Scene');
            const scene = Object.assign(Object.create(LifeProtoScene.prototype), {
                node, w: 390, h: 844, panX: 0, radial: null, practiceSceneId: 'mkt_street', talk: null, marriagePage: null,
                streetEncounter: null, story, storyHold: {}, grabbedActor: null, workActing: null, escortActor: null,
                bodyH: () => 80, isBigHeadStreet: () => true, tr: (k: string) => k,
            });
            assert.isTrue(scene.openRadial({ id: 'c', view: { root: { active: true } }, walker: { x: 0, y: 0 } }));
            const menu = node.children.filter((n: { name: string }) => n.name === 'LifeRadialMenu')[0];
            assert.isTrue(!!menu && menu.children.some((n: { name: string }) => n.name === 'Radial_chat'));
            scene.radial.close();
        } finally {
            for (const undo of added) undo();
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
