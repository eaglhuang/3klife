/**
 * LifeTeaLeafLayout.test.ts — 泡茶茶葉鈕排版（純函式）：直向、橫向都在卡內、不重疊、高度不縮。
 */
import { assert, TestSuite } from './TestRunner';
import { teaLeafGrid, TEA_LEAF_MIN_H, type TeaLeafBox } from '../assets/scripts/ui/life/LifeTeaLeafLayout';

function checkCard(cw: number, ch: number, boxes: TeaLeafBox[]): void {
    assert.equals(8, boxes.length, '8 顆茶葉都要排出來');
    for (const b of boxes) {
        assert.isTrue(b.x >= 0 && b.y >= 0, '按鈕左下角不可出卡');
        assert.isTrue(b.x + b.w <= cw + 1e-6 && b.y + b.h <= ch + 1e-6, '按鈕右上角不可出卡');
        assert.isTrue(b.h >= ch * TEA_LEAF_MIN_H - 1e-6, '按鈕高度不可小於原本最小值');
    }
    for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const c = boxes[j];
            const overlap = a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
            assert.isFalse(overlap, `第 ${i} 與第 ${j} 顆重疊`);
        }
    }
}

export function createLifeTeaLeafLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeTeaLeafLayout (泡茶茶葉鈕換行排版)');

    suite.test('直向（卡片窄高）：8 顆換兩列，都在卡內、不重疊、高度不縮', () => {
        const cw = 360;
        const ch = 520;
        const boxes = teaLeafGrid(cw, ch, 8);
        checkCard(cw, ch, boxes);
        assert.isTrue(boxes[4].y < boxes[0].y, '第 5 顆應在第二列（較低）');
    });

    suite.test('橫向（卡片寬扁）：8 顆換兩列，都在卡內、不重疊、高度不縮', () => {
        const cw = 640;
        const ch = 340;
        const boxes = teaLeafGrid(cw, ch, 8);
        checkCard(cw, ch, boxes);
        assert.isTrue(boxes[4].y < boxes[0].y, '第 5 顆應在第二列（較低）');
    });

    return suite;
}
