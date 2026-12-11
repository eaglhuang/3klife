/**
 * 戰場玩家可見文字 i18n 第六批（PROG-2-11111）
 *
 * 鎖定：新鍵四語系齊全、佔位符一致、繁中不出現禁用字；軍師 HUD 前綴（環境、危害、缺少）、
 * 格子增益顯示名、左側虎符卡卡名與副標題在傳入 tr 時走翻譯，不傳時維持繁中原文；呼叫端有接線。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { strategistHudLogLine, type StrategistHudInput } from '../assets/scripts/core/systems/StrategistHud';
import { tileBuffNameOf } from '../assets/scripts/battle/shared/TileBuffBadge';
import { localizeTallyCardLabels } from '../assets/scripts/battle/shared/TallyCardLabels';

const NEW_KEYS = [
    'battle.hud.env',
    'battle.hud.hazard',
    'battle.hud.missing',
    'battle.tile_buff.rule.atk_mul',
    'battle.tile_buff.rule.hp_mul',
    'battle.tile_buff.rule.atk_div',
    'battle.tile_buff.rule.hp_div',
    'battle.tally_card.name.tiger-tally-cavalry-shock',
    'battle.tally_card.sub.tiger-tally-cavalry-shock',
    'battle.tally_card.name.tiger-tally-infantry-wall',
    'battle.tally_card.sub.tiger-tally-infantry-wall',
    'battle.tally_card.name.tiger-tally-shield-line',
    'battle.tally_card.sub.tiger-tally-shield-line',
    'battle.tally_card.name.tiger-tally-archer-volley',
    'battle.tally_card.sub.tiger-tally-archer-volley',
    'battle.tally_card.name.tiger-tally-bai-ma',
    'battle.tally_card.sub.tiger-tally-bai-ma',
    'battle.tally_card.name.tiger-tally-xiao-ji-fu',
    'battle.tally_card.sub.tiger-tally-xiao-ji-fu',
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

/** 測試用翻譯：查得到鍵就用 en 字典，查不到退回繁中預設 */
function enTr(key: string, zh: string, ...args: (string | number)[]): string {
    const text = locale('en')[key] ?? zh;
    return text.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
}

function hudInput(overrides: Partial<StrategistHudInput> = {}): StrategistHudInput {
    return {
        hazardsThisTurn: [],
        interactiveObjects: [],
        salvage: { stone: 0, wood: 0, supply: 0, intel: 0, weaponMaterial: 0, instructorExp: 0 },
        missingCounters: [],
        ...overrides,
    };
}

export function createBattleI18nBatch6Suite(): TestSuite {
    const suite = new TestSuite('BattleI18nBatch6（戰場文字 i18n 第六批，PROG-2-11111）');

    suite.test('第六批新鍵四語系齊全，且佔位符一致', () => {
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

    suite.test('軍師 HUD 日誌句：不傳 tr 時前綴維持繁中原句', () => {
        const line = strategistHudLogLine(hudInput({ hazardsThisTurn: ['火場延燒'], environmentBonus: '雨天 -10%', missingCounters: ['破城', '反隱'] }));
        assert.equals('軍師：環境 雨天 -10%\n危害 火場延燒\n缺少破城、反隱', line);
    });

    suite.test('軍師 HUD 日誌句：傳入 tr 時前綴與缺口走翻譯', () => {
        const line = strategistHudLogLine(hudInput({ hazardsThisTurn: ['Fire spreading'], environmentBonus: 'Rain -10%', missingCounters: ['Siege', 'Anti-Ambush'] }), enTr);
        assert.equals('軍師：Terrain Rain -10%\nHazard Fire spreading\nMissing Siege, Anti-Ambush', line);
    });

    suite.test('格子增益顯示名：有規則 id 走翻譯，沒有就用原文', () => {
        assert.equals('攻擊 / 3', tileBuffNameOf('atk-div', 3, '攻擊 / 3'));
        assert.equals('ATK / 3', tileBuffNameOf('atk-div', 3, '攻擊 / 3', enTr));
        assert.equals('HP x 5', tileBuffNameOf('hp-mul', 5, '生命 x 5', enTr));
        assert.equals('舊存檔原文', tileBuffNameOf(undefined, 2, '舊存檔原文', enTr));
    });

    suite.test('左側虎符卡：卡名與副標題有 tacticId 時走翻譯，沒有就保留原文', () => {
        const cards = [
            { tacticId: 'tiger-tally-cavalry-shock', unitName: '虎豹騎', unitSub: '重騎兵', atk: 40 },
            { tacticId: 'tiger-tally-unknown', unitName: '未知卡', unitSub: '未知', atk: 1 },
            { unitName: '無 id', unitSub: '原文', atk: 2 },
        ];
        const localized = localizeTallyCardLabels(cards, enTr);
        assert.equals('Tiger Cavalry', localized[0].unitName);
        assert.equals('Heavy Cavalry', localized[0].unitSub);
        assert.equals(40, localized[0].atk);
        assert.equals('未知卡', localized[1].unitName);
        assert.equals('無 id', localized[2].unitName);
        assert.equals(cards[0].unitName, '虎豹騎', '原陣列不被改寫');
    });

    suite.test('呼叫端接線：HUD、格子增益、虎符手牌、兵種名都走翻譯', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes('strategistHudViewOf(hudInput, state.wisdomMeter, hlTranslate)'));
        assert.isTrue(bridge.includes('tileBuffNameOf(data.ruleId, data.factor, data.buffText, hlTranslate)'));
        assert.isTrue(bridge.includes('hlTranslate(troopLabelKey(type), troopFallbackName(type))'));

        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.isTrue(scene.includes('setCards(localizeTallyCardLabels(handLoadout.cards, battleTr))'));
        const flow = read('assets/scripts/battle/views/BattleSceneFlow.ts');
        assert.isTrue(flow.includes('setCards(localizeTallyCardLabels(handLoadout.cards, battleTr))'));

        const renderer = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(renderer.includes('battleTr(troopLabelKey(type), troopFallbackName(type))'));

        const lifecycle = read('assets/scripts/battle/runtime/BattleTileBuffLifecycleManager.ts');
        assert.isTrue(lifecycle.includes('ruleId: rule.id,'));
        assert.isTrue(lifecycle.includes('ruleId: buff.ruleId,'));
    });

    return suite;
}
