/**
 * LifeVenueNametag — 店內名牌避讓純函式測試
 *
 * 驗證：沒重疊不動；兩張名牌重疊時後者往上錯開（留間距）；名牌不被泡泡矩形蓋住；
 * 輸出順序與輸入相同、每人都有一筆；名牌很多也會結束。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { separateNametags, type NametagRect } from '../assets/scripts/ui/life/LifeVenueSlots';

const GAP = 4;

function yOf(out: { id: string; y: number }[], id: string): number {
    return out.find((o) => o.id === id)!.y;
}

export function createLifeVenueNametagSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueNametag (店內名牌避讓)');

    suite.test('沒重疊：位置不變', () => {
        const boxes: NametagRect[] = [
            { id: 'a', x: 0, y: 100, w: 40, h: 20 },
            { id: 'b', x: 100, y: 100, w: 40, h: 20 },
        ];
        const out = separateNametags(boxes, [], GAP);
        assert.equals(100, yOf(out, 'a'));
        assert.equals(100, yOf(out, 'b'));
    });

    suite.test('兩張重疊：後者往上錯開到前者頂端加間距', () => {
        const boxes: NametagRect[] = [
            { id: 'a', x: 0, y: 100, w: 40, h: 20 },
            { id: 'b', x: 10, y: 105, w: 40, h: 20 },
        ];
        const out = separateNametags(boxes, [], GAP);
        assert.equals(100, yOf(out, 'a'));
        assert.equals(100 + 20 + GAP, yOf(out, 'b'));
    });

    suite.test('被說話泡泡蓋住時往上避開泡泡', () => {
        const boxes: NametagRect[] = [{ id: 'a', x: 0, y: 100, w: 40, h: 20 }];
        const bubbles: NametagRect[] = [{ id: 'bub', x: -10, y: 90, w: 80, h: 40 }];
        const out = separateNametags(boxes, bubbles, GAP);
        assert.equals(90 + 40 + GAP, yOf(out, 'a'));
    });

    suite.test('輸出順序與輸入相同，每人一筆', () => {
        const boxes: NametagRect[] = [
            { id: 'c', x: 0, y: 0, w: 10, h: 10 },
            { id: 'a', x: 50, y: 0, w: 10, h: 10 },
            { id: 'b', x: 100, y: 0, w: 10, h: 10 },
        ];
        const out = separateNametags(boxes, [], GAP);
        assert.equals(3, out.length);
        assert.equals('c', out[0].id);
        assert.equals('a', out[1].id);
        assert.equals('b', out[2].id);
    });

    suite.test('多張疊在同一點也會結束，且互不重疊', () => {
        const boxes: NametagRect[] = [];
        for (let i = 0; i < 12; i++) boxes.push({ id: `p${i}`, x: 0, y: 0, w: 40, h: 20 });
        const out = separateNametags(boxes, [], GAP);
        assert.equals(12, out.length);
        for (let i = 0; i < out.length; i++) {
            for (let j = i + 1; j < out.length; j++) {
                const a = out[i];
                const b = out[j];
                const sep = a.y + 20 <= b.y || b.y + 20 <= a.y;
                assert.isTrue(sep, `p${i} 與 p${j} 重疊`);
            }
        }
    });

    return suite;
}
