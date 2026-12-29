/**
 * CityMapDistrictName.test.ts — 城市地圖分區名走翻譯鍵（r57 citymap district name）
 *
 * (a) 有 life.citymap.district.<id> 鍵 → 回鍵值（zh-TW 預期值讀 PROG 請求檔，不寫死中文）
 * (b) 無鍵（或空字串）→ 退回城市地圖 json 的 name
 * (c) 面板原始碼不再直接用 district.name 字面當分區標題
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LifeCityMapPanel } from '../assets/scripts/ui/life/cocos/LifeCityMapPanel';

const ROOT = path.join(__dirname, '..');
const PROG_PATH = process.env.PROG_R57_JSON
    || '/tmp/claude-0/s/016821230907/scratchpad/prog-tmp2/i18n-requests/PROG-r57-city-map-names.json';
const PROG = JSON.parse(fs.readFileSync(PROG_PATH, 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
const ZH_TW: Record<string, string> = {};
for (const r of PROG.requests) {
    if (r.key.startsWith('life.citymap.district.')) ZH_TW[r.key] = r.zhTW;
}

const cityJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-city-map.luoyang.json'), 'utf8'),
) as { districts: Array<{ id: string; name: string }> };
const PANEL_SRC = fs.readFileSync(
    path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeCityMapPanel.ts'), 'utf8',
);

/** 只建立 tr／districtTitleOf 所需的欄位，不建 Component（不碰 cc 節點） */
function panelWith(t: (key: string) => string): any {
    const p: any = Object.create(LifeCityMapPanel.prototype);
    p.t = t;
    return p;
}

export function createCityMapDistrictNameSuite(): TestSuite {
    const suite = new TestSuite('CityMapDistrictName');

    suite.test('PROG 請求檔含 12 個分區名鍵', () => {
        assert.equals(12, Object.keys(ZH_TW).length, 'life.citymap.district.* 鍵數');
        for (const d of cityJson.districts) {
            assert.isTrue(ZH_TW[`life.citymap.district.${d.id}`] !== undefined, `PROG 缺 ${d.id}`);
        }
    });

    suite.test('(a) 有鍵：回傳 life.citymap.district.<id> 的 zh-TW 值', () => {
        const p = panelWith((k) => ZH_TW[k] ?? k);
        for (const d of cityJson.districts) {
            assert.equals(ZH_TW[`life.citymap.district.${d.id}`], p.districtTitleOf(d), `分區 ${d.id}`);
        }
    });

    suite.test('(b) 無鍵：退回城市地圖 json 的 name', () => {
        const p = panelWith((k) => k);
        for (const d of cityJson.districts) {
            assert.equals(d.name, p.districtTitleOf(d), `分區 ${d.id}`);
        }
    });

    suite.test('(b) 鍵值為空字串：也退回 json 的 name', () => {
        const p = panelWith(() => '');
        for (const d of cityJson.districts) {
            assert.equals(d.name, p.districtTitleOf(d), `分區 ${d.id}`);
        }
    });

    suite.test('(c) 面板不再直接用 district.name 字面當分區標題', () => {
        assert.isFalse(/\bdistrict\??\.name\b/.test(PANEL_SRC), 'LifeCityMapPanel.ts 仍直接用 district.name');
        assert.isTrue(PANEL_SRC.includes('this.districtTitleOf(district)'), '分區標題應走 districtTitleOf');
    });

    return suite;
}
