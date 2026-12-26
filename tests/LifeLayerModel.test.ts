/** LifeLayerModel — 第一、二層：區清單、開關、不走動的站位、整句狀態 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { LIFE_GRAY_DISTRICTS, activityTone, doingText, enterableDistricts, inDistrict, MOOD_EMOTE, paletteToneKey, placePins, placeSignature } from '../assets/scripts/ui/life/LifeLayerModel';
import type { LayerPerson, LifeDistrict } from '../assets/scripts/ui/life/LifeLayerModel';

const DISTRICTS = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-districts.json'), 'utf8')) as { districts: LifeDistrict[] }).districts;
const who = (id: string, sceneId: string): LayerPerson => ({ id, realId: id, name: id, female: false, sceneId, place: sceneId, activity: 'idle', avatar: null });

export function createLifeLayerModelSuite(): TestSuite {
    const suite = new TestSuite('LifeLayerModel');

    suite.test('開關預設關：沒正式底圖的後山、河邊進不去；打開才進得去', () => {
        assert.isFalse(LIFE_GRAY_DISTRICTS);
        assert.equals('market,military,residence', enterableDistricts(DISTRICTS).map((d) => d.id).join());
        assert.equals('market,military,residence,back_hill,riverside', enterableDistricts(DISTRICTS, true).map((d) => d.id).join());
    });

    suite.test('工坊算市井區；河邊景點只算河邊', () => {
        assert.isTrue(inDistrict(DISTRICTS[0], 'craft_loom'));
        assert.isTrue(inDistrict(DISTRICTS[4], 'out_ferry'));
        assert.isFalse(inDistrict(DISTRICTS[0], 'out_ferry'));
    });

    suite.test('第一層站位：名單順序不影響位置，換地點才變，都在區塊內', () => {
        const zones = [{ id: 'mkt', x: 0, y: 0, w: 300, h: 200 }, { id: 'gov', x: 0, y: 300, w: 300, h: 200 }];
        const a = [who('a', 'mkt_inn'), who('b', 'mkt_bank'), who('c', 'gov_hall')];
        const first = placePins(a, zones, 60);
        const again = placePins(a.slice().reverse(), zones, 60);
        const key = (l: typeof first): string => l.map((p) => `${p.person.id}:${p.x},${p.y}`).sort().join();
        assert.equals(key(first), key(again));
        assert.equals(3, first.length);
        assert.isTrue(first.every((p) => p.x > 0 && p.x < 300));
        assert.equals(placeSignature(a), placeSignature(a.slice().reverse()));
        assert.isFalse(placeSignature(a) === placeSignature([who('a', 'gov_hall'), a[1], a[2]]));
    });

    suite.test('正在做什麼是整句帶地點參數；不認得的活動算閒晃', () => {
        const tr = (k: string, ...args: string[]): string => ({ 'life.layers.doing.drink': '在{0}喝酒', 'life.layers.doing.idle': '在{0}閒晃' } as Record<string, string>)[k].replace('{0}', args[0]);
        assert.equals('在酒樓喝酒', doingText('drink', '酒樓', tr));
        assert.equals('在酒樓閒晃', doingText('???', '酒樓', tr));
    });

    suite.test('第二層長街：市井與酒樓區的店都點得到（大街本身除外），點擊範圍在地圖內', () => {
        const read = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', f), 'utf8')) as T;
        const street = read<{ width: number; height: number; shops: { spot: string | null; x: number; base: number; w: number; h: number }[] }>('life-market-street.json');
        const city = read<{ spots: { id: string; district: string }[] }>('life-city-map.luoyang.json');
        const want = city.spots.filter((v) => (v.district === 'market' || v.district === 'commerce') && v.id !== 'mkt_street').map((v) => v.id);
        const have = street.shops.map((v) => v.spot);
        assert.equals('', want.filter((id) => have.indexOf(id) < 0).join());
        assert.isTrue(street.shops.every((v) => v.x - v.w / 2 >= 0 && v.x + v.w / 2 <= street.width && v.base >= 0 && v.base + v.h <= street.height));
    });

    suite.test('狀態卡：五種心情都有表情圖，每種活動都有色票五維色', () => {
        for (const m of ['warm', 'cold', 'angry', 'drunk', 'neutral'] as const) assert.isTrue(!!MOOD_EMOTE[m]);
        const palette = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'ui-palette.json'), 'utf8')) as { styles: { D: { toneKeys: Record<string, string>; 五維: Record<string, string> } } };
        for (const a of ['sleep', 'train', 'drink', 'read', 'tea', 'idle', 'quarrel', 'reconcile', '???']) assert.isTrue(!!palette.styles.D.五維[paletteToneKey(activityTone(a), palette.styles.D.toneKeys)]);
    });

    return suite;
}
