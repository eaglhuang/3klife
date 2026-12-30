/**
 * WeatherItemRewardTable — 天氣道具只從事件／任務獎勵取得（總 PM 裁決：市集不賣、不接精元）
 *
 * 檢查三件事：
 * 1. 獎勵套件（reward-config.json）裡有祈風令／祈雨符，且掛在既有的任務／事件套件上；
 * 2. 市集與商店清單（market-goods、life-market-sell、life-shop-games）裡沒有天氣道具；
 * 3. 道具設定（item-config.json）有兩筆天氣道具，類別為消耗品。
 *
 * Unity 對照：像檢查 ScriptableObject 的掉落表有引用這個道具、商店的 Shop Table 沒有它。
 */
import { ITEM_WEATHER_RAIN, ITEM_WEATHER_WIND } from '../assets/scripts/core/systems/PlayerInventory';
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');

function readJson(name: string): any {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8'));
}

/** 套件裡所有道具效果的 itemId */
function bundleItemIds(bundle: { effects?: Array<{ kind?: string; itemId?: string }> }): string[] {
    return (bundle.effects ?? []).filter((e) => e.kind === 'item' && typeof e.itemId === 'string').map((e) => e.itemId as string);
}

const WEATHER_IDS = [ITEM_WEATHER_WIND, ITEM_WEATHER_RAIN];

export function createWeatherItemRewardTableSuite(): TestSuite {
    const suite = new TestSuite('WeatherItemRewardTable (天氣道具只走事件／任務獎勵)');

    suite.test('獎勵表：祈風令掛在 Y1 首勝任務套件，祈雨符掛在百人斬里程碑套件', () => {
        const bundles: any[] = readJson('reward-config.json').bundles;
        const y1 = bundles.find((b) => b.id === 'BUNDLE_Y1_GOAL_FIRST_BATTLE');
        const milestone = bundles.find((b) => b.id === 'BUNDLE_MILESTONE_KILL_100');
        assert.isTrue(!!y1, 'Y1 首勝套件存在');
        assert.isTrue(!!milestone, '百人斬里程碑套件存在');
        assert.isTrue(bundleItemIds(y1).indexOf(ITEM_WEATHER_WIND) >= 0, '祈風令在 Y1 首勝套件');
        assert.isTrue(bundleItemIds(milestone).indexOf(ITEM_WEATHER_RAIN) >= 0, '祈雨符在百人斬里程碑套件');
    });

    suite.test('獎勵表：天氣道具只出現在任務／事件套件（sources 為 year1Goal 或 milestone）', () => {
        const bundles: any[] = readJson('reward-config.json').bundles;
        const allowedSources = ['year1Goal', 'milestone'];
        for (const b of bundles) {
            const ids = bundleItemIds(b);
            if (!WEATHER_IDS.some((id) => ids.indexOf(id) >= 0)) continue;
            const sources: string[] = b.sources ?? [];
            assert.isTrue(sources.some((s) => allowedSources.indexOf(s) >= 0), `${b.id} 的來源應為任務或事件`);
        }
    });

    suite.test('市集：天氣道具不在市集商品、雜貨鋪收購表、商店遊戲獎勵裡', () => {
        const files = ['market-goods-provisional.json', 'life-market-sell.json', 'life-shop-games.json'];
        for (const f of files) {
            const text: string = fs.readFileSync(path.join(DATA_DIR, f), 'utf8');
            for (const id of WEATHER_IDS) {
                assert.isTrue(text.indexOf(id) < 0, `${f} 不應含 ${id}`);
            }
        }
        const shopBundles: any[] = readJson('reward-config.json').bundles.filter((b: any) => (b.sources ?? []).indexOf('life_shop_game') >= 0);
        for (const b of shopBundles) {
            const ids = bundleItemIds(b);
            assert.isTrue(!WEATHER_IDS.some((id) => ids.indexOf(id) >= 0), `${b.id} 不應含天氣道具`);
        }
    });

    suite.test('道具設定：item-config 有兩筆天氣道具，類別為消耗品、堆疊不限', () => {
        const items: any[] = readJson('item-config.json').items;
        for (const id of WEATHER_IDS) {
            const entry = items.find((i) => i.id === id);
            assert.isTrue(!!entry, `${id} 在 item-config 有定義`);
            assert.equals('consumable', entry.kind);
            assert.equals('stackable', entry.stack.mode);
        }
    });

    return suite;
}
