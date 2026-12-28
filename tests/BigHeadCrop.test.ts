/** 大頭裁切（tools_node/bighead-crop.js，以臉為準）測試：臉比例斷言、下巴露出、裁切輸出、殘影清理。 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { TestSuite } from './TestRunner';

const bh = require('../tools_node/bighead-crop.js');
const { PNG } = require('pngjs');

const SRC_W = 577;
const SRC_H = 1250;

function makeSyntheticSource(): any {
    const png = new PNG({ width: SRC_W, height: SRC_H });
    png.data.fill(0);
    // 臉：不透明橢圓（中心 288,420；半徑 120×150）
    for (let y = 0; y < SRC_H; y++) {
        for (let x = 0; x < SRC_W; x++) {
            const dx = (x - 288) / 120;
            const dy = (y - 420) / 150;
            if (dx * dx + dy * dy <= 1) {
                const j = (y * SRC_W + x) * 4;
                png.data[j] = 200; png.data[j + 1] = 150; png.data[j + 2] = 120; png.data[j + 3] = 255;
            }
        }
    }
    // 去背殘影：邊緣外的半透明雜點
    const specks: Array<[number, number, number]> = [[100, 100, 60], [101, 100, 10], [480, 900, 40]];
    for (const [x, y, a] of specks) {
        const j = (y * SRC_W + x) * 4;
        png.data[j] = 255; png.data[j + 1] = 255; png.data[j + 2] = 255; png.data[j + 3] = a;
    }
    return png;
}

function loadFacesOrThrow(): any {
    const cfg = bh.loadFaces();
    if (!cfg || !cfg.rules || !cfg.generals) throw new Error('bighead-faces.json 結構錯誤');
    return cfg;
}

export function createBigHeadCropSuite(): TestSuite {
    const suite = new TestSuite('大頭裁切');

    suite.test('臉座標 JSON：六位武將都有完整欄位', () => {
        const cfg = loadFacesOrThrow();
        const ids = ['lu_bu', 'guan_yu', 'ma_chao', 'zhao_yun', 'dian_wei', 'zhang_fei'];
        for (const id of ids) {
            const f = cfg.generals[id];
            if (!f) throw new Error(`缺 ${id}`);
            for (const k of ['faceCx', 'eyeX', 'eyeY', 'chinY', 'faceW']) {
                if (typeof f[k] !== 'number' || !isFinite(f[k])) throw new Error(`${id}.${k} 不是數字`);
            }
            if (typeof f.src !== 'string' || f.src.length === 0) throw new Error(`${id}.src 缺`);
        }
    });

    suite.test('臉寬佔方框 55～60%', () => {
        const cfg = loadFacesOrThrow();
        for (const id of Object.keys(cfg.generals)) {
            const p = bh.planBox(cfg.generals[id], SRC_W, SRC_H, cfg.rules);
            if (p.faceRatio < 0.55 || p.faceRatio > 0.6) throw new Error(`${id} 臉寬比 ${p.faceRatio.toFixed(3)}`);
        }
    });

    suite.test('眼睛落在方框高度 50～55%', () => {
        const cfg = loadFacesOrThrow();
        for (const id of Object.keys(cfg.generals)) {
            const p = bh.planBox(cfg.generals[id], SRC_W, SRC_H, cfg.rules);
            if (p.eyeRatio < 0.5 || p.eyeRatio > 0.55) throw new Error(`${id} 眼睛比 ${p.eyeRatio.toFixed(3)}`);
        }
    });

    suite.test('下巴露出：在眼睛下方，且不超過方框 95%', () => {
        const cfg = loadFacesOrThrow();
        for (const id of Object.keys(cfg.generals)) {
            const p = bh.planBox(cfg.generals[id], SRC_W, SRC_H, cfg.rules);
            if (!(p.chinRatio > p.eyeRatio && p.chinRatio <= p.chinMax)) {
                throw new Error(`${id} 下巴比 ${p.chinRatio.toFixed(3)}（應在 ${p.eyeRatio.toFixed(3)}～${p.chinMax}）`);
            }
        }
    });

    suite.test('框夾回圖內：臉靠左邊時框不出界', () => {
        const p = bh.planBox({ faceCx: 10, eyeY: 400, chinY: 500, faceW: 200 }, SRC_W, SRC_H, {});
        if (p.x0 < 0 || p.x0 + p.side > SRC_W) throw new Error(`x0=${p.x0} side=${p.side}`);
        if (!p.clamped.x) throw new Error('應標記 clamped.x');
    });

    suite.test('合成臉裁出 256×256，殘影清理後半透明殘留趨近零', () => {
        const src = makeSyntheticSource();
        const r = bh.cropHead(src, { faceCx: 288, eyeY: 420, chinY: 560, faceW: 240 }, { size: 256, rules: {} });
        if (r.png.width !== 256 || r.png.height !== 256) throw new Error(`尺寸 ${r.png.width}x${r.png.height}`);
        if (r.semi.after > 0.01) throw new Error(`殘留 ${r.semi.after}`);
        if (r.clean.erode < 1) throw new Error('應有邊緣內縮');
    });

    suite.test('輸出檔存在：寫出 PNG 並可讀回 256×256', () => {
        const file = path.join(os.tmpdir(), `bighead-crop-test-${process.pid}.png`);
        try {
            const r = bh.cropHead(makeSyntheticSource(), { faceCx: 288, eyeY: 420, chinY: 560, faceW: 240 }, { size: 256 });
            bh.writePng(r.png, file);
            if (!fs.existsSync(file)) throw new Error('輸出檔不存在');
            const back = bh.readPngFromSource(file);
            if (back.width !== 256 || back.height !== 256) throw new Error(`讀回尺寸 ${back.width}x${back.height}`);
        } finally {
            if (fs.existsSync(file)) fs.unlinkSync(file);
        }
    });

    return suite;
}
