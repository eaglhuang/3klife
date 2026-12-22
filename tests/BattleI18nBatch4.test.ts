/**
 * 戰場玩家可見文字 i18n 第四批（PROG-2-11105）
 *
 * 鎖定：新增鍵四語系齊全、佔位符數量一致、純邏輯檔預設回繁中、傳入 tr 時走翻譯、呼叫端有接線。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { tileBuffPickupLogLine, tileBuffDeltaText } from '../assets/scripts/battle/shared/TileBuffBadge';

const NEW_KEYS = [
    'battle.scene.preparing',
    'battle.hazard.fire_spread',
    'battle.hazard.deep_water',
    'battle.hazard.water_push',
    'battle.hazard.ambush_trap',
    'battle.tile_buff.tone_buff',
    'battle.tile_buff.tone_debuff',
    'battle.tile_buff.pickup_line',
    'battle.tile_buff.delta_attack',
    'battle.tile_buff.delta_hp',
    'battle.tactic_summary.label',
    'battle.tactic_summary.count',
    'battle.tactic_summary.empty',
    'battle.tactic_summary.list',
];

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

function read(relative: string): string {
    return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
}

function locale(lang: string): Record<string, string> {
    return JSON.parse(read(`assets/resources/i18n/${lang}.json`));
}

function placeholders(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).sort().join(',');
}

export function createBattleI18nBatch4Suite(): TestSuite {
    const suite = new TestSuite('BattleI18nBatch4（戰場文字 i18n 第四批，PROG-2-11105）');

    suite.test('第四批新鍵四語系齊全，且佔位符一致', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            for (const lang of LANGS) {
                const value = locale(lang)[key];
                assert.isTrue(typeof value === 'string' && value.length > 0, `${lang} 缺少 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(value), `${lang} ${key} 佔位符不一致`);
            }
        }
    });

    suite.test('繁中新鍵不出現「AI」或「系統」', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            assert.isFalse(/AI|系統/.test(zh[key]), `${key} 含禁用字`);
        }
    });

    suite.test('吃到 buff 格的戰報：不傳 tr 時回繁中原句', () => {
        assert.equals(
            '我方吃到增益：攻擊 x 3 攻擊 +40',
            tileBuffPickupLogLine({ isPlayer: true, buffText: '攻擊 x 3', attackDelta: 40, hpDelta: 0 }),
        );
        assert.equals(
            '敵方吃到減益：生命 / 5 生命 -96',
            tileBuffPickupLogLine({ isPlayer: false, buffText: '生命 / 5', attackDelta: 0, hpDelta: -96 }),
        );
        assert.equals('攻擊 +40 生命 -96', tileBuffDeltaText(40, -96));
        assert.equals('', tileBuffDeltaText(0, 0));
    });

    suite.test('吃到 buff 格的戰報：傳入 tr 時走翻譯鍵', () => {
        const seen: string[] = [];
        const tr = (key: string, zh: string, ...args: (string | number)[]): string => {
            seen.push(key);
            return zh.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
        };
        const line = tileBuffPickupLogLine({ isPlayer: true, buffText: '攻擊 x 3', attackDelta: 40, hpDelta: 0, tr });
        assert.equals('我方吃到增益：攻擊 x 3 攻擊 +40', line);
        assert.isTrue(seen.includes('battle.tile_buff.pickup_line'));
        assert.isTrue(seen.includes('battle.tile_buff.tone_buff'));
        assert.isTrue(seen.includes('battle.tile_buff.delta_attack'));
        assert.isTrue(seen.includes('battle.log.side.ours'));
    });

    suite.test('呼叫端接線：參謀場地標籤、吃到 buff 戰報與計謀摘要都走翻譯', () => {
        const hud = read('assets/scripts/battle/shared/StrategistHudSource.ts');
        assert.isTrue(hud.includes("hazards.add(tr('battle.hazard.fire_spread'"));
        assert.isFalse(hud.includes("hazards.add('火場延燒')"));

        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes('services().session.intel, hlTranslate, sortieStrategist);'));
        assert.isTrue(bridge.includes('hpDelta: data.hpDelta, tr: hlTranslate }'));

        const loader = read('assets/scripts/battle/views/BattleSceneLoader.ts');
        assert.isTrue(loader.includes("battleTr('battle.tactic_summary.list'"));
        assert.isFalse(loader.includes("label: '計謀',"));

        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.isTrue(scene.includes("SceneLoadProgress.begin(battleTr('battle.scene.preparing', '正在準備戰鬥'), 7);"));
    });

    return suite;
}
