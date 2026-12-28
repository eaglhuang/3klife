import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { shopEntryItems } from '../assets/scripts/ui/life/LifeShopEntryKinds';
import { layoutBottomRow, layoutFindButton, rectsOverlap } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const ids = (granary?: boolean): string[] =>
    (shopEntryItems({ venueId: 'mkt_grocery', hasPerson: true, hasArt: true, practiceSpotIds: [], granary }) ?? []).map((x) => x.id);

export function createLifeGranaryBoardEntrySuite(): TestSuite {
    const suite = new TestSuite('LifeGranaryBoardEntry 糧倉清單與市集行情鈕位置');

    suite.test('糧倉開時清單順序同場景按鈕；預設不列', () => {
        const on = ids(true);
        assert.equals(on.indexOf('market_sell') + 1, on.indexOf('granary'));
        assert.equals(on.indexOf('granary') + 1, on.indexOf('listing_board'));
        assert.equals(-1, ids(false).indexOf('granary'));
    });

    suite.test('玩家大街底部四顆鈕不重疊、不出畫面', () => {
        for (const [w, h] of [[844, 390], [390, 844], [1920, 1080], [720, 1280]]) {
            const p = h > w;
            const rels = p ? [0.36, 0.3, 0.36, 0.3] : [0.17, 0.105, 0.12, 0.105];
            const all = [layoutFindButton(w, h, []), ...layoutBottomRow(w, h, rels).others];
            all.forEach((a, i) => {
                assert.isTrue(a.x >= -w / 2 && a.x + a.w <= w / 2 && a.w > 0, `${w}x${h} #${i} 在畫面內`);
                for (const b of all.slice(i + 1)) assert.isFalse(rectsOverlap(a, b), `${w}x${h} 重疊`);
            });
        }
    });

    suite.test('場景有把行情鈕排進玩家那一列', () => {
        const scene = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');
        assert.isTrue(/this\.btnMarketBoard\?\.place\(boardRect\.x/.test(scene));
    });

    return suite;
}
