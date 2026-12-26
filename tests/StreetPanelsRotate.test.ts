import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { rotateStreetPages, STREET_PROGRESS_PANELS, streetHoldsRotation, StreetPageNode } from '../assets/scripts/ui/life/StreetPanelsRotate';
import { markSelfRedrawing, redrawsOnResize } from '../assets/scripts/ui/core/SelfRedrawingScreens';

const PAGES = ['LifeWorksPanel', 'LifeFindPage', 'LifeProfilePage', 'GroceryShopPanel', 'LifeWorkSendPage', 'LifeStable', 'LifeMarketSell', 'LifeListingBoard', 'LifeCityMapPanel'];

interface Fake extends StreetPageNode { active: boolean; isValid: boolean; size: string }

function street(): { children: Fake[]; add(name: string, size: string, active?: boolean): Fake } {
    const children: Fake[] = [];
    const add = (name: string, size: string, active = true): Fake => {
        const node: Fake = {
            name, size, active, isValid: true,
            removeFromParent: () => { const i = children.indexOf(node); if (i >= 0) children.splice(i, 1); },
            destroy: () => true,
        };
        children.push(node);
        return node;
    };
    return { children, add };
}

export function createStreetPanelsRotateSuite(): TestSuite {
    const suite = new TestSuite('大街子頁轉向');

    for (const name of PAGES) {
        suite.test(`${name} 開著轉五次：只有一份、尺寸跟著方向`, () => {
            const s = street();
            let size = '橫';
            const closers: Record<string, () => void> = {};
            const open = (): void => {
                if (s.children.some((c) => c.name === name)) return;
                s.add(name, size);
                closers[name] = () => undefined;
            };
            open();
            for (let i = 0; i < 5; i++) {
                size = size === '橫' ? '直' : '橫';
                rotateStreetPages(s.children, closers, { [name]: open });
                assert.equals(1, s.children.length);
                assert.equals(size, s.children[0].size);
            }
        });
    }

    suite.test('疊著兩頁：重開後上下順序不變', () => {
        const s = street();
        s.add('LifeWorksPanel', '橫');
        s.add('LifeMarketSell', '橫');
        const re = (n: string) => () => { s.add(n, '直'); };
        rotateStreetPages(s.children, {}, { LifeWorksPanel: re('LifeWorksPanel'), LifeMarketSell: re('LifeMarketSell') });
        assert.equals('LifeWorksPanel:直,LifeMarketSell:直', s.children.map((c) => `${c.name}:${c.size}`).join(','));
    });

    suite.test('有進度的面板開著時不放行轉向，關掉就放行，收起的舊尺寸節點丟掉', () => {
        for (const name of STREET_PROGRESS_PANELS) {
            const s = street();
            const root = {};
            markSelfRedrawing(root, () => !streetHoldsRotation(s.children));
            const node = s.add(name, '橫');
            assert.isFalse(redrawsOnResize(root), name);
            node.active = false;
            assert.isTrue(redrawsOnResize(root), name);
            rotateStreetPages(s.children, {}, {});
            assert.equals(0, s.children.length, name);
        }
    });

    suite.test('大街每個可重開的子頁都有登記重開方法', () => {
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        for (const key of ['\'LifeWorksPanel\'', '\'LifeFindPage\'', 'LIFE_PROFILE_PAGE', '\'GroceryShopPanel\'', '\'LifeWorkSendPage\'', 'STABLE_PANEL', 'MARKET_SELL_PANEL', 'LISTING_BOARD_PANEL', '\'LifeCityMapPanel\'']) {
            assert.contains(src, `this.pageReopeners[${key}] = `, key);
        }
    });

    return suite;
}
