'use strict';
// node --test tests/V66SmallPiecesSkip.test.cjs
// 產生器重跑不覆寫既有正式格 res_grain／res_gold／res_silver（PROG-2-12786）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');

const tool = require('../tools_node/gen-v66-small-pieces.js');
const KEEP = ['res_grain', 'res_gold', 'res_silver'];
const PREFIX = 'v66_flow_atlas';

test('三格仍在清單內（尺寸不變，裝箱版面不動），且原本為占位', () => {
    for (const n of KEEP) {
        const p = tool.PIECES.find((x) => x.name === n);
        assert.ok(p, n);
        assert.strictEqual(p.w, 64);
        assert.strictEqual(p.h, 64);
    }
});

test('已有正式格時重跑：該格像素保留（不蓋回占位），且不標 placeholder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v66-skip-'));
    try {
        const SW = tool.SHEET_W, SH = tool.SHEET_H;
        const FX = 476, FY = 134, FW = 132, FH = 132;
        const REAL = [12, 200, 34, 255];
        const sheet = new PNG({ width: SW, height: SH });
        for (let i = 0; i < SW * SH; i++) {
            sheet.data.set(REAL, i * 4);
        }
        fs.writeFileSync(path.join(dir, `${PREFIX}_1.png`), PNG.sync.write(sheet));
        const frames = {
            res_grain: { sheet: `${PREFIX}_1.png`, x: FX, y: FY, w: FW, h: FH },
        };
        fs.writeFileSync(path.join(dir, `${PREFIX}.json`), JSON.stringify({ frames }));

        assert.strictEqual(tool.run(['node', 'gen', '--out', dir]), 0);

        const out = PNG.sync.read(fs.readFileSync(path.join(dir, `${PREFIX}_1.png`)));
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, `${PREFIX}.json`), 'utf8'));
        const f = manifest.frames.res_grain;
        assert.ok(f, 'res_grain 仍在 manifest');
        assert.strictEqual(f.placeholder, undefined, '不標占位');
        // 取格中心一點，應為原正式色（未被占位色 d8c08a 覆寫）
        const cx = f.x + Math.floor(f.w / 2), cy = f.y + Math.floor(f.h / 2);
        const o = (cy * out.width + cx) * 4;
        assert.deepStrictEqual([...out.data.subarray(o, o + 4)], REAL);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(dir + '.meta', { force: true });
    }
});

test('無既有正式格時：三格仍以占位產生（行為不變）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v66-fresh-'));
    try {
        assert.strictEqual(tool.run(['node', 'gen', '--out', dir]), 0);
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, `${PREFIX}.json`), 'utf8'));
        for (const n of KEEP) {
            assert.strictEqual(manifest.frames[n].placeholder, true, n);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(dir + '.meta', { force: true });
    }
});
