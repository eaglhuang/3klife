/**
 * ShopkeeperGeneralLines.test.ts — 進店店主對在店武將的一句：店鍵對照、讀 shopkeeper-1217 按武將分檔、
 * 讀不到退回、同一武將不連說相同句、讀後釋放、不含「洛陽」
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ShopkeeperGeneralLines, shopkeeperLineKey, shopkeeperLinePath, SHOPKEEPER_LINES_DIR } from '../assets/scripts/core/dialogue/ShopkeeperLines';

const ROOT = path.join(__dirname, '..', 'assets', 'resources');
const DIR = path.join(ROOT, 'data', 'shopkeeper-1217');

/** 讀 assets/resources 下的 JSON，並記下讀／放次數 */
function makeLoader() {
    const loaded: string[] = [];
    const released: string[] = [];
    return {
        loaded,
        released,
        loader: {
            async load(p: string): Promise<unknown | null> {
                const abs = path.join(ROOT, `${p}.json`);
                if (!fs.existsSync(abs)) return null;
                loaded.push(p);
                return JSON.parse(fs.readFileSync(abs, 'utf8'));
            },
            release(p: string): void { released.push(p); },
        },
    };
}

export function createShopkeeperGeneralLinesSuite(): TestSuite {
    const suite = new TestSuite('ShopkeeperGeneralLines（進店店主對在店武將說一句）');

    suite.test('店鍵對照：鐵匠、茶館、藥鋪、酒肆；雜貨鋪、書肆沒有店主檔', () => {
        assert.equals(shopkeeperLineKey('mkt_smithy'), 'smithy');
        assert.equals(shopkeeperLineKey('mkt_teahouse'), 'teahouse');
        assert.equals(shopkeeperLineKey('mkt_pharmacy'), 'pharmacy');
        assert.equals(shopkeeperLineKey('mkt_tavern'), 'tavern');
        assert.isTrue(shopkeeperLineKey('mkt_grocery') === null);
        assert.isTrue(shopkeeperLineKey('mkt_bookshop') === null);
    });

    suite.test('路徑：data/shopkeeper-1217/<武將>，檔案存在的武將讀得到', () => {
        assert.equals(shopkeeperLinePath('ahui-nan'), `${SHOPKEEPER_LINES_DIR}/ahui-nan`);
        assert.isTrue(fs.existsSync(path.join(DIR, 'ahui-nan.json')));
    });

    suite.test('讀到的句子來自該武將、該店的那一組；讀後釋放同一檔', async () => {
        const io = makeLoader();
        const gen = new ShopkeeperGeneralLines({ loader: io.loader, random: () => 0 });
        const text = await gen.line('ahui-nan', 'mkt_smithy');
        const file = JSON.parse(fs.readFileSync(path.join(DIR, 'ahui-nan.json'), 'utf8')) as { lines: Record<string, string[]> };
        assert.isTrue(text !== null && file.lines.smithy.includes(text), '句子應在 smithy 組內');
        assert.equals(io.loaded.length, 1);
        assert.equals(io.released.join(), io.loaded.join(), '讀與放一一對應');
    });

    suite.test('同一武將連續三句不重複（隨機數固定也不連說同一句）', async () => {
        const io = makeLoader();
        const gen = new ShopkeeperGeneralLines({ loader: io.loader, random: () => 0 });
        const got: string[] = [];
        for (let i = 0; i < 3; i++) {
            const t = await gen.line('ahui-nan', 'mkt_smithy');
            assert.isTrue(t !== null, '應有句');
            got.push(t as string);
        }
        assert.isTrue(got[0] !== got[1] && got[1] !== got[2], '相鄰兩句不同');
    });

    suite.test('退回：沒有該武將檔、沒有這家店的句、不在對照的店，都回 null', async () => {
        const io = makeLoader();
        const gen = new ShopkeeperGeneralLines({ loader: io.loader, random: () => 0 });
        assert.isTrue((await gen.line('no-such-general', 'mkt_smithy')) === null, '缺檔');
        assert.isTrue((await gen.line('ahui-nan', 'mkt_grocery')) === null, '雜貨鋪沒有店主檔');
        assert.isTrue((await gen.line('', 'mkt_smithy')) === null, '空代號');
    });

    suite.test('讀檔丟錯也退回 null，不拋出', async () => {
        const gen = new ShopkeeperGeneralLines({
            loader: { load: async () => { throw new Error('boom'); }, release: () => undefined },
            random: () => 0,
        });
        assert.isTrue((await gen.line('ahui-nan', 'mkt_tavern')) === null);
    });

    suite.test('全部武將檔都不含「洛陽」，且每檔至少有一家店的句', () => {
        const files = fs.readdirSync(DIR).filter((n) => n.endsWith('.json'));
        assert.isTrue(files.length > 0, '有店主檔');
        for (const f of files) {
            const raw = fs.readFileSync(path.join(DIR, f), 'utf8');
            assert.isTrue(!raw.includes('洛陽'), `${f} 含禁用詞`);
            const j = JSON.parse(raw) as { lines: Record<string, string[]> };
            // 各武將檔的店鍵不全（缺的店退回路人池），但每檔至少有一家店的句
            const keys = ['teahouse', 'tavern', 'smithy', 'pharmacy'].filter((k) => Array.isArray(j.lines[k]) && j.lines[k].length > 0);
            assert.isTrue(keys.length > 0, `${f} 沒有任何店的句`);
        }
    });

    return suite;
}
