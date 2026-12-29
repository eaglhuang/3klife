/**
 * 裝備圖 tag 借用（CharacterDs3）：換 30 件不同裝備圖 → 關頁後，借用數要回到開頁前。
 * 假引擎：真的跑 ds3Icon 與真的 ResourceManager 借用計數；不代表真 Cocos 的記憶體。
 */
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const TAG = 'CharacterDs3';
const N = 30;

export function createDs3IconBorrowCloseSuite(): TestSuite {
    const suite = new TestSuite('裝備圖借用：關頁後歸還');

    const pathOf = (i: number): string => `ui/gear-test/ds3_close_${i}`;

    /** 目前 CharacterDs3 標籤下、這次測試用到的路徑借用總數 */
    const borrowTotal = (): number => {
        const res = require('../assets/scripts/core/managers/ServiceLoader').services().resource;
        let sum = 0;
        for (let i = 0; i < N; i++) sum += res.tagBorrowCount(TAG, pathOf(i));
        return sum;
    };

    suite.test('換 30 件不同裝備圖再關頁：借用數回到開頁前', () => {
        const { Node } = require('cc');
        const kit = require('../assets/scripts/ui/components/character-ds3/Ds3NodeLookup');
        const before = borrowTotal();
        const hosts: any[] = [];
        for (let i = 0; i < N; i++) {
            const host = new Node(`slot${i}`);
            hosts.push(host);
            kit.ds3Icon(host, pathOf(i), 40, 0, 0);
        }
        const opened = borrowTotal();
        assert.equals(before + N, opened, '換圖後每件都應借一次');
        // 關頁：頁被銷毀時整批歸還
        kit.ds3ReleaseIcons(hosts);
        const afterClose = borrowTotal();
        assert.isTrue(afterClose === before, `關頁後借用數應回到 ${before}，實際 ${afterClose}`);
    });

    suite.test('關頁歸還後重開：同一格會重新借一次（不拿已還的圖）', () => {
        const { Node } = require('cc');
        const kit = require('../assets/scripts/ui/components/character-ds3/Ds3NodeLookup');
        const before = borrowTotal();
        const host = new Node('reopen');
        kit.ds3Icon(host, pathOf(0), 40, 0, 0);
        kit.ds3ReleaseIcons([host]);
        kit.ds3Icon(host, pathOf(0), 40, 0, 0);
        assert.equals(before + 1, borrowTotal(), '重開後應再借一次');
        kit.ds3ReleaseIcons([host]);
        assert.equals(before, borrowTotal());
    });

    return suite;
}
