/**
 * StreetAtlasIndex.test.ts — 大街介面圖集：清單、圖集尺寸 ≤2048、索引查詢、釋放呼叫。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    STREET_ATLAS_TAG,
    releaseStreetAtlas,
    streetAtlasFrameOf,
    streetAtlasSheetPaths,
    type StreetAtlasManifest,
} from '../assets/scripts/ui/life/StreetAtlasIndex';

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'street');

function loadManifest(): StreetAtlasManifest {
    return JSON.parse(fs.readFileSync(path.join(DIR, 'street_atlas.json'), 'utf8')) as StreetAtlasManifest;
}

function pngSize(file: string): { w: number; h: number } {
    const buf = fs.readFileSync(file);
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

export function createStreetAtlasSuite(): TestSuite {
    const suite = new TestSuite('StreetAtlasIndex');

    suite.test('清單：大街 group，圖集 3 張，每張 2048×2048 且實體檔存在', () => {
        const m = loadManifest();
        assert.equals(m.group, 'street', 'group 應為 street');
        assert.equals(m.sheetSize, 2048, 'sheetSize 應為 2048');
        assert.equals(m.sheets.length, 3, '圖集張數應為 3');
        for (const s of m.sheets) {
            const file = path.join(DIR, s.file);
            assert.isTrue(fs.existsSync(file), `缺圖集檔 ${s.file}`);
            const { w, h } = pngSize(file);
            assert.isTrue(w <= 2048 && h <= 2048, `${s.file} 尺寸 ${w}×${h} 超過 2048`);
            assert.isTrue(s.usedPct > 0 && s.usedPct <= 100, `${s.file} 使用率異常`);
        }
    });

    suite.test('frames：每個矩形在圖集內、指向存在的圖集、同張內不重疊', () => {
        const m = loadManifest();
        const sheetNames = new Set(m.sheets.map((s) => s.file));
        const byPage = new Map<string, Array<{ x: number; y: number; w: number; h: number }>>();
        for (const [rel, f] of Object.entries(m.frames)) {
            assert.isTrue(sheetNames.has(f.sheet), `${rel} 指向不存在的圖集 ${f.sheet}`);
            assert.isTrue(f.x >= 0 && f.y >= 0 && f.x + f.w <= m.sheetSize && f.y + f.h <= m.sheetSize, `${rel} 越界`);
            const list = byPage.get(f.sheet) ?? [];
            list.push(f);
            byPage.set(f.sheet, list);
        }
        for (const list of byPage.values()) {
            for (let i = 0; i < list.length; i++) {
                for (let j = i + 1; j < list.length; j++) {
                    const a = list[i];
                    const b = list[j];
                    const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
                    assert.isTrue(!hit, '同張圖集的矩形重疊');
                }
            }
        }
    });

    suite.test('索引查詢：命中回傳矩形，未命中（含武將頭像以外的非大街路徑）回傳 null', () => {
        const m = loadManifest();
        const rel = 'assets/resources/life/skill-art/archery.png';
        const hit = streetAtlasFrameOf(m, rel);
        assert.isTrue(hit !== null, 'archery 應命中圖集');
        assert.equals(hit!.w, 512, 'archery 寬應為 512');
        assert.isTrue(streetAtlasFrameOf(m, rel.replace(/\//g, '\\')) !== null, '反斜線路徑也應命中');
        assert.isTrue(streetAtlasFrameOf(m, 'assets/resources/life/scenes/city_map_paper.jpg') === null, 'jpg 不進圖集，應未命中');
        assert.isTrue(streetAtlasFrameOf(m, 'assets/resources/sprites/generals/qhead/x_qhead.png') === null, '武將頭像不進圖集');
    });

    suite.test('圖集載入路徑：不含副檔名，位於 ui-atlas/street 下', () => {
        const paths = streetAtlasSheetPaths(loadManifest());
        assert.equals(paths.length, 3, '路徑數應為 3');
        for (const p of paths) {
            assert.isTrue(p.startsWith('ui-atlas/street/street_atlas_') && !/\.png$/.test(p), `路徑格式錯誤：${p}`);
        }
    });

    suite.test('離開大街：releaseByTag 帶大街標籤與 autoReleaseTexture，且不銷毀', () => {
        const calls: Array<{ tag: string; opts: unknown }> = [];
        const fake = { releaseByTag: (tag: string, opts?: unknown) => { calls.push({ tag, opts }); } };
        releaseStreetAtlas(fake);
        assert.equals(calls.length, 1, '應呼叫一次 releaseByTag');
        assert.equals(calls[0].tag, STREET_ATLAS_TAG, '標籤應為大街圖集標籤');
        assert.equals(JSON.stringify(calls[0].opts), JSON.stringify({ autoReleaseTexture: true }), '應只帶 autoReleaseTexture');
    });

    return suite;
}
