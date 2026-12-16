/**
 * GeneralRingAvatarModel.test.ts — 大頭彩圈：圖集切格、顏色數量、數字寫法（PROG-2-12384）
 *
 * Unity 對照：檢查 Sprite Atlas 的切圖沒有超出圖片。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { RING_COLORS, RING_FRAME, RING_SHEET_PATH, ringFrameRect, ringGainText } from '../assets/scripts/ui/core/GeneralRingAvatarModel';

export function createGeneralRingAvatarModelSuite(): TestSuite {
    const suite = new TestSuite('GeneralRingAvatarModel（大頭彩圈 PROG-2-12384）');

    suite.test('每一格都在圖片範圍內且不重疊', () => {
        const png = fs.readFileSync(path.join(__dirname, '../assets/resources', `${RING_SHEET_PATH}.png`));
        const width = png.readUInt32BE(16);
        const height = png.readUInt32BE(20);
        const seen = new Set<string>();
        for (let i = 0; i <= RING_FRAME.hand; i++) {
            const cell = ringFrameRect(i);
            assert.isTrue(cell.x + cell.width <= width && cell.y + cell.height <= height, `第 ${i} 格超出圖片`);
            seen.add(`${cell.x},${cell.y}`);
        }
        assert.equals(RING_FRAME.hand + 1, seen.size);
        assert.equals(6, RING_COLORS.length, '沒有人＋五級');
    });

    suite.test('數字帶正負號', () => {
        assert.equals('+96,+0,−10', [96, 0, -10].map(ringGainText).join(','));
    });

    return suite;
}
