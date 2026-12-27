// @spec-source → 派工單 2026-12-27：街坊陳伯、阿米改用正式頭像（GeneralArt 頭像目錄）
import { TestSuite, assert } from './TestRunner';
import { residentHeadPath, residentOccupation } from '../assets/scripts/ui/life/StreetResidents';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import manifest from '../assets/resources/data/general-art-manifest.json';

/** 讀 8 位元 RGBA 的正方形 PNG，回傳各點的透明度 */
function alphaOf(file: string): { size: number; at(x: number, y: number): number } {
    const buf = fs.readFileSync(file);
    const size = buf.readUInt32BE(16);
    const idat: Buffer[] = [];
    for (let p = 8; p < buf.length; p += buf.readUInt32BE(p) + 12) {
        if (buf.toString('ascii', p + 4, p + 8) === 'IDAT') idat.push(buf.slice(p + 8, p + 8 + buf.readUInt32BE(p)));
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = size * 4;
    const out = Buffer.alloc(stride * size);
    for (let y = 0; y < size; y++) {
        const filter = raw[y * (stride + 1)];
        for (let i = 0; i < stride; i++) {
            const a = i >= 4 ? out[y * stride + i - 4] : 0;
            const b = y > 0 ? out[(y - 1) * stride + i] : 0;
            const c = i >= 4 && y > 0 ? out[(y - 1) * stride + i - 4] : 0;
            const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
            const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            const add = [0, a, b, (a + b) >> 1, paeth][filter];
            out[y * stride + i] = (raw[y * (stride + 1) + 1 + i] + add) & 255;
        }
    }
    return { size, at: (x, y) => out[y * stride + x * 4 + 3] };
}

export function createStreetResidentHeadArtSuite(): TestSuite {
    const suite = new TestSuite('StreetResidentHeadArt（陳伯、阿米正式頭像）');

    suite.test('陳伯、阿米走正式頭像目錄（texture 子資源）', () => {
        assert.equals('sprites/generals/avatars/npc_01_avatar/texture', residentHeadPath('npc_01'));
        assert.equals('sprites/generals/avatars/npc_02_avatar/texture', residentHeadPath('npc_02'));
    });

    suite.test('其他街坊仍用職業大頭，不受影響', () => {
        assert.isTrue(residentHeadPath('npc_05')?.indexOf('life/street/npc_qheads/') === 0);
        assert.isTrue((residentHeadPath('npc_20') ?? '').indexOf('npc_qheads/scholar') >= 0);
    });

    suite.test('女性街坊用女性大頭，台詞職業不變', () => {
        for (const id of ['npc_21', 'npc_28', 'npc_32', 'npc_38']) {
            assert.isTrue((residentHeadPath(id) ?? '').indexOf('npc_qheads/teahouse_owner') >= 0, id);
            assert.equals('street_vendor', residentOccupation(id));
        }
    });

    suite.test('石大嫂、林嫂、許婆各用專屬大頭，不重複、圖檔存在', () => {
        const want: [string, string][] = [['npc_12', 'vendor_auntie'], ['npc_03', 'laundry_woman'], ['npc_09', 'old_granny']];
        for (const [id, name] of want) {
            assert.equals(`life/street/npc_qheads/${name}/texture`, residentHeadPath(id));
            assert.equals('street_vendor', residentOccupation(id));
            assert.isTrue(fs.existsSync(path.join(__dirname, '..', 'assets', 'resources', 'life', 'street', 'npc_qheads', `${name}.png.meta`)), name);
        }
    });

    suite.test('正式頭像已登錄在武將圖清單（avatar 種類）', () => {
        const avatar: string[] = (manifest as any).kinds.avatar;
        assert.isTrue(avatar.indexOf('npc_01') >= 0);
        assert.isTrue(avatar.indexOf('npc_02') >= 0);
    });

    // 大頭是圓形頭框；不透明的白底會露成白方塊
    suite.test('陳伯、阿米頭像四角透明、中心不透明', () => {
        for (const id of ['npc_01', 'npc_02']) {
            const a = alphaOf(path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals', 'avatars', `${id}_avatar.png`));
            const e = a.size - 1;
            for (const [x, y] of [[0, 0], [e, 0], [0, e], [e, e]]) assert.equals(0, a.at(x, y), `${id} ${x},${y}`);
            assert.equals(255, a.at(a.size >> 1, a.size >> 1), id);
        }
    });

    return suite;
}
