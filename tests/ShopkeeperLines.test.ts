/**
 * ShopkeeperLines.test.ts — 進店店主開口（PROG-2-12457 第二批）：職業對照、同一店主不重複、離開釋放
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PasserbyLineService, passerbyLinePath } from '../assets/scripts/core/dialogue/PasserbyLineService';
import { shopkeeperOccupation, shopkeeperSpeaker } from '../assets/scripts/core/dialogue/ShopkeeperLines';

const DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue', 'npc-pool');

export function createShopkeeperLinesSuite(): TestSuite {
    const suite = new TestSuite('ShopkeeperLines（進店店主開口；PROG-2-12457）');

    suite.test('店家對照：鐵匠、茶館、藥鋪、酒肆；書肆用 student；雜貨鋪不說話', () => {
        assert.equals(shopkeeperOccupation('mkt_smithy'), 'blacksmith');
        assert.equals(shopkeeperOccupation('mkt_teahouse'), 'teahouse_keeper');
        assert.equals(shopkeeperOccupation('mkt_pharmacy'), 'herb_shop');
        assert.equals(shopkeeperOccupation('mkt_tavern'), 'tavern_owner');
        assert.equals(shopkeeperOccupation('mkt_bookshop'), 'student');
        assert.isTrue(shopkeeperOccupation('mkt_grocery') === null);
        assert.isTrue(shopkeeperSpeaker('mkt_grocery') === null);
    });

    suite.test('對照的職業都有 zh-TW 台詞檔', () => {
        for (const venue of ['mkt_smithy', 'mkt_teahouse', 'mkt_pharmacy', 'mkt_tavern', 'mkt_bookshop']) {
            const occ = shopkeeperOccupation(venue) as string;
            assert.isTrue(fs.existsSync(path.join(DIR, 'zh-TW', `${occ}.json`)));
        }
    });

    suite.test('同一店主連續三句不重複；close 後釋放台詞檔', async () => {
        const loaded: string[] = [];
        const released: string[] = [];
        const loader = {
            load: async (p: string) => {
                loaded.push(p);
                const occ = path.basename(p);
                return JSON.parse(fs.readFileSync(path.join(DIR, 'zh-TW', `${occ}.json`), 'utf8'));
            },
            release: (p: string) => { released.push(p); },
        };
        const svc = new PasserbyLineService({ loader, locale: () => 'zh-TW', random: () => 0, recentLimit: 3, maxLoaded: 2 });
        svc.open();
        const who = shopkeeperSpeaker('mkt_teahouse');
        assert.isTrue(who !== null);
        const got: string[] = [];
        for (let i = 0; i < 3; i++) {
            const line = await svc.line(who!, 'greet', 'normal');
            assert.isTrue(line !== null && line.length > 0);
            got.push(line as string);
        }
        assert.isTrue(new Set(got).size === got.length);
        svc.close();
        assert.isTrue(released.includes(passerbyLinePath('zh-TW', 'teahouse_keeper')));
    });

    suite.test('同店進出十次：每次進店店主的話都和上一句不同', async () => {
        const loader = {
            load: async (p: string) => JSON.parse(fs.readFileSync(path.join(DIR, 'zh-TW', path.basename(p) + '.json'), 'utf8')),
            release: (_p: string) => undefined,
        };
        const svc = new PasserbyLineService({ loader, locale: () => 'zh-TW', recentLimit: 3, maxLoaded: 2 });
        const who = shopkeeperSpeaker('mkt_smithy')!;
        let prev: string | null = null;
        for (let visit = 0; visit < 10; visit++) {
            svc.open();
            const line = await svc.line(who, 'greet', 'normal');
            assert.isTrue(line !== null && line.length > 0);
            assert.isTrue(line !== prev);
            prev = line;
            svc.close();
        }
    });

    return suite;
}
