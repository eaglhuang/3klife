'use strict';
// node --test tests/street-atlas-astc.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tool = require('../tools_node/street-atlas-astc.js');

/** 最小 PNG 檔頭（只需 IHDR 的 bit depth／color type 供判斷）。 */
function pngHeader(colorType) {
    const b = Buffer.alloc(33);
    b.writeUInt32BE(0x89504e47, 0);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'latin1');
    b.writeUInt32BE(8, 16);
    b.writeUInt32BE(8, 20);
    b[24] = 8;
    b[25] = colorType;
    return b;
}

function makeRoot(colorTypes) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'street-astc-'));
    const dir = path.join(root, tool.SHEET_DIR_REL);
    fs.mkdirSync(dir, { recursive: true });
    const sheets = colorTypes.map((_, i) => ({ file: `street_atlas_${i + 1}.png`, size: 2048, images: 1, usedPct: 1 }));
    fs.writeFileSync(path.join(dir, 'street_atlas.json'), JSON.stringify({ sheetSize: 2048, pad: 2, group: 'street', sheets, frames: {} }));
    colorTypes.forEach((ct, i) => {
        const png = path.join(dir, `street_atlas_${i + 1}.png`);
        fs.writeFileSync(png, pngHeader(ct));
        const meta = {
            ver: '1.0.27', importer: 'image', imported: true, uuid: `u${i}`, files: ['.json', '.png'],
            subMetas: { abc: { importer: 'texture', userData: { mipfilter: 'linear' } } },
            userData: { type: 'sprite', packable: false },
        };
        fs.writeFileSync(`${png}.meta`, JSON.stringify(meta, null, 2) + '\n');
    });
    return root;
}

test('PNG 透明度判斷：RGBA(6) 與灰階 alpha(4) 為 true；RGB(2) 為 false', () => {
    assert.strictEqual(tool.pngHasAlpha(pngHeader(6)), true);
    assert.strictEqual(tool.pngHasAlpha(pngHeader(4)), true);
    assert.strictEqual(tool.pngHasAlpha(pngHeader(2)), false);
    assert.strictEqual(tool.presetIdOf(true), 'astc6x6-alpha');
    assert.strictEqual(tool.presetIdOf(false), 'astc6x6-opaque');
});

test('乾跑（write=false）不改任何 .meta', () => {
    const root = makeRoot([6, 6, 2]);
    const metaFile = path.join(root, tool.SHEET_DIR_REL, 'street_atlas_1.png.meta');
    const before = fs.readFileSync(metaFile, 'utf8');
    const { rows, problems } = tool.run({ root, write: false });
    assert.deepStrictEqual(problems, []);
    assert.strictEqual(rows.length, 3);
    assert.strictEqual(rows[0].preset, 'astc6x6-alpha');
    assert.strictEqual(rows[2].preset, 'astc6x6-opaque');
    assert.ok(rows.every((r) => r.changed));
    assert.strictEqual(fs.readFileSync(metaFile, 'utf8'), before);
});

test('寫入後：透明圖 alpha 預設＋fixAlpha；mipfilter 為 none；重跑冪等', () => {
    const root = makeRoot([6, 6, 2]);
    const dir = path.join(root, tool.SHEET_DIR_REL);
    tool.run({ root, write: true });
    const m1 = JSON.parse(fs.readFileSync(path.join(dir, 'street_atlas_1.png.meta'), 'utf8'));
    assert.deepStrictEqual(m1.userData.compressSettings, { useCompressTexture: true, presetId: 'astc6x6-alpha' });
    assert.strictEqual(m1.userData.fixAlphaTransparencyArtifacts, true);
    assert.strictEqual(m1.subMetas.abc.userData.mipfilter, 'none');
    assert.strictEqual(m1.userData.packable, false, '其他 userData 欄位保留');
    const m3 = JSON.parse(fs.readFileSync(path.join(dir, 'street_atlas_3.png.meta'), 'utf8'));
    assert.deepStrictEqual(m3.userData.compressSettings, { useCompressTexture: true, presetId: 'astc6x6-opaque' });
    assert.strictEqual(m3.userData.fixAlphaTransparencyArtifacts, undefined, '不透明圖不開 fixAlpha');
    const again = tool.run({ root, write: true });
    assert.ok(again.rows.every((r) => !r.changed), '第二次執行應無變動');
});

test('缺 meta 列為問題，不寫入', () => {
    const root = makeRoot([6]);
    fs.unlinkSync(path.join(root, tool.SHEET_DIR_REL, 'street_atlas_1.png.meta'));
    const { rows, problems } = tool.run({ root, write: true });
    assert.strictEqual(rows.length, 0);
    assert.strictEqual(problems.length, 1);
});
