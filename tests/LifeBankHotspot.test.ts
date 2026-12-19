/**
 * LifeBankHotspot — 錢莊室內掌櫃熱點：旗標開時該場景有熱點，旗標關時無；資料檔有 bank_counter 熱點
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { bankHotspotsIn, BankHotspot } from '../assets/scripts/ui/life/BankHotspotModel';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

export function createLifeBankHotspotSuite(): TestSuite {
    const suite = new TestSuite('LifeBankHotspot（錢莊熱點）');

    const counter: BankHotspot = { id: 'bank_counter', sceneId: 'mkt_bank', x: 0.36, y: 0.36, w: 0.44, h: 0.26 };

    suite.test('旗標開：錢莊場景有熱點', () => {
        const list = bankHotspotsIn({ enabled: true, hotspots: [counter] }, 'mkt_bank');
        assert.equals(list.length, 1);
        assert.equals(list[0].id, 'bank_counter');
    });

    suite.test('旗標關：沒有熱點（畫面與原本一樣）', () => {
        assert.equals(bankHotspotsIn({ enabled: false, hotspots: [counter] }, 'mkt_bank').length, 0);
    });

    suite.test('其他場景不會拿到錢莊熱點', () => {
        assert.equals(bankHotspotsIn({ enabled: true, hotspots: [counter] }, 'mkt_smithy').length, 0);
    });

    suite.test('資料檔的熱點配在 mkt_bank，座標在 0～1 之間', () => {
        const file = JSON.parse(fs.readFileSync(path.join(DATA, 'life-bank-exchange.json'), 'utf8')) as { enabled: boolean; hotspots?: BankHotspot[] };
        const list = bankHotspotsIn({ enabled: true, hotspots: file.hotspots }, 'mkt_bank');
        assert.equals(list.length, 1);
        for (const h of list) {
            assert.isTrue(h.x >= 0 && h.x + h.w <= 1 && h.y >= 0 && h.y + h.h <= 1);
        }
    });

    return suite;
}
