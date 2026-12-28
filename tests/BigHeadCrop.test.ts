/** 大頭裁切腳本（tools_node/bighead-crop.js）最小測試：裁出尺寸正確、輸出檔存在 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { TestSuite } from './TestRunner';

const bh = require('../tools_node/bighead-crop.js');

export function createBigHeadCropSuite(): TestSuite {
    const suite = new TestSuite('大頭裁切');

    suite.test('裁出尺寸正確：馬超 Q 版圖裁成 256×256', () => {
        const r = bh.cropHead(bh.readPng(bh.resolveSource('ma_chao')), { size: 256 });
        if (r.png.width !== 256 || r.png.height !== 256) {
            throw new Error(`尺寸 ${r.png.width}x${r.png.height}`);
        }
    });

    suite.test('輸出檔存在：寫出 PNG 並可讀回 256×256', () => {
        const file = path.join(os.tmpdir(), `bighead-crop-test-${process.pid}.png`);
        try {
            const r = bh.cropHead(bh.readPng(bh.resolveSource('guan_yu')), { size: 256 });
            bh.writePng(r.png, file);
            if (!fs.existsSync(file)) throw new Error('輸出檔不存在');
            const back = bh.readPng(file);
            if (back.width !== 256 || back.height !== 256) throw new Error(`讀回尺寸 ${back.width}x${back.height}`);
        } finally {
            if (fs.existsSync(file)) fs.unlinkSync(file);
        }
    });

    return suite;
}
