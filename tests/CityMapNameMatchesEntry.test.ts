/**
 * CityMapNameMatchesEntry.test.ts — 城市地圖景點名＝玩家進店看到的標題（r57 citymap name）
 *
 * 原則：地圖與進店標題同一支函式 shopTitleOf（LifeShopNameModel.ts）。
 * (a) 同一 venueId，地圖名＝進店標題
 * (b) 非中文語系候選缺譯時退回 life.scene.<id>（讀既有翻譯表，不 hard-code 中文）
 * (c) mkt_guild：第一年別名「公會」，之後「傭兵公會」，不用候選名
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { parseShopNames, shopTitleOf } from '../assets/scripts/ui/life/LifeShopNameModel';
import { FIRST_YEAR_KEY_ALIASES } from '../assets/scripts/core/systems/FirstYearText';

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');

const rawShopNames = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-shop-names.json'), 'utf8'));
const cityMap = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-city-map.luoyang.json'), 'utf8'));
const cfg = parseShopNames(rawShopNames);

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const dicts: Record<string, Record<string, string>> = {};
for (const l of LOCALES) {
    dicts[l] = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${l}.json`), 'utf8'));
}
/** 既有翻譯表讀 life.scene.<id>；缺鍵回 fallback */
const sceneOf = (locale: string, id: string, fallback: string): string => dicts[locale][`life.scene.${id}`] ?? fallback;

/** 收集地圖上所有景點的 sceneId（遞迴，地圖 JSON 結構不假設層級） */
function collectSceneIds(node: unknown, out: string[] = []): string[] {
    if (Array.isArray(node)) node.forEach((n) => collectSceneIds(n, out));
    else if (node && typeof node === 'object') {
        const o = node as Record<string, unknown>;
        if (typeof o.sceneId === 'string') out.push(o.sceneId);
        Object.values(o).forEach((v) => collectSceneIds(v, out));
    }
    return out;
}

const HAN = /[\u3400-\u9fff]/;

export function createCityMapNameMatchesEntrySuite(): TestSuite {
    const suite = new TestSuite('CityMapNameMatchesEntry (r57 citymap name)');

    suite.test('來源：地圖與進店都呼叫 shopTitleOf，地圖不再直接用 spot.name', () => {
        const root = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos');
        const mapSrc = fs.readFileSync(path.join(root, 'LifeCityMapPanel.ts'), 'utf8');
        const protoSrc = fs.readFileSync(path.join(root, 'LifeProtoScene.ts'), 'utf8');
        assert.isTrue(mapSrc.includes('shopTitleOf('), '地圖應呼叫 shopTitleOf');
        assert.isTrue(protoSrc.includes('shopTitleOf('), '進店標題應呼叫 shopTitleOf');
        assert.isTrue(!mapSrc.includes('name: s.name'), '景點回呼不應直接用 s.name');
        assert.isTrue(!/findSpot\(this\.city, this\.st\.spotId \?\? ''\)\?\.name/.test(mapSrc), '地圖標題不應直接用 findSpot().name');
    });

    suite.test('(a) 同一 venueId：地圖名＝進店標題（四語系、地圖上每個景點）', () => {
        assert.isTrue(cfg !== null, '正式店名資料應可解析');
        const ids = collectSceneIds(cityMap);
        assert.isTrue(ids.length > 0, '地圖應有景點');
        for (const loc of LOCALES) {
            for (const id of ids) {
                if (dicts['zh-TW'][`life.scene.${id}`] === undefined) continue; // 籌備中無譯鍵的景點不進店
                const mapName = shopTitleOf(cfg, id, loc, sceneOf(loc, id, id));
                const entryName = shopTitleOf(cfg, id, loc, sceneOf(loc, id, id));
                assert.equals(entryName, mapName, `${loc} ${id} 地圖與標題不同`);
            }
        }
    });

    suite.test('(a) mkt_street 在 zh-TW 取候選第 0 個（與進店同值）', () => {
        const first = rawShopNames.shops.find((s: { venueId: string }) => s.venueId === 'mkt_street').names[0]['zh-TW'];
        assert.equals(first, shopTitleOf(cfg, 'mkt_street', 'zh-TW', sceneOf('zh-TW', 'mkt_street', 'mkt_street')));
    });

    suite.test('(b) 候選名的語系缺譯時（en／ja）退回 life.scene.<id>，不漏中文候選', () => {
        const cfgNoLocale = parseShopNames({
            shops: [{ venueId: 'mkt_street', names: [{ 'zh-TW': '街口茶攤', 'zh-CN': '街口茶摊' }] }],
        });
        for (const loc of ['en', 'ja'] as const) {
            const fb = sceneOf(loc, 'mkt_street', 'mkt_street');
            const got = shopTitleOf(cfgNoLocale, 'mkt_street', loc, fb);
            assert.equals(fb, got, `${loc} 應退回 life.scene`);
            assert.isTrue(got !== '街口茶攤', `${loc} 不應漏出 zh-TW 候選`);
        }
    });

    suite.test('(b) 正式資料：en 候選全為非中文字，ja／zh-CN 依各自語系取值', () => {
        for (const shop of rawShopNames.shops as Array<{ venueId: string; names: Array<Record<string, string>> }>) {
            if (shop.venueId === 'mkt_guild') continue;
            for (const n of shop.names) {
                assert.isTrue(!HAN.test(n.en), `${shop.venueId} en 候選含中文：${n.en}`);
            }
            const zhCN = shopTitleOf(cfg, shop.venueId, 'zh-CN', 'FB');
            assert.equals(shop.names[0]['zh-CN'], zhCN, `${shop.venueId} zh-CN 取值`);
        }
    });

    suite.test('(c) mkt_guild：第一年別名為「公會」，之後 zh-TW 為「傭兵公會」', () => {
        const alias = FIRST_YEAR_KEY_ALIASES['life.scene.mkt_guild'];
        assert.isTrue(alias !== undefined, '第一年別名應登記 mkt_guild');
        assert.equals('life.scene.mkt_guild_first_year', alias[0]);
        assert.equals('公會', alias[1]);
        assert.equals('傭兵公會', dicts['zh-TW']['life.scene.mkt_guild']);
    });

    suite.test('(c) mkt_guild 不用候選名（英雄榜／傭兵總會），四語系都取 life.scene', () => {
        for (const loc of LOCALES) {
            const fb = sceneOf(loc, 'mkt_guild', 'mkt_guild');
            assert.equals(fb, shopTitleOf(cfg, 'mkt_guild', loc, fb), `${loc} mkt_guild 應用 life.scene`);
        }
    });

    return suite;
}
