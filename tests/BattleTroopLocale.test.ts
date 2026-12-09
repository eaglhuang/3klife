/**
 * BattleTroopLocale.test.ts — 戰報兵種名與固定戰報句走 i18n（四語系）
 *
 * 兵種名對應 battle.troop.*；堡壘受損、英靈附體、極速決戰不可用、戰場特定動作等固定句
 * 的鍵需在 zh-TW / zh-CN / en / ja 都有譯文，英文戰報不得殘留中文。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TroopType, Faction } from '../assets/scripts/core/config/Constants';
import { troopLabelKey, troopFallbackName } from '../assets/scripts/battle/shared/TroopLabel';
import { fortressDamagedLogLine } from '../assets/scripts/battle/views/BattleUIBridge';
import { TALLY_UNIT_NAME_KEYS, battleGeneralDisplayName, battleUnitLabel, tileBuffRuleLabel } from '../assets/scripts/battle/shared/BattleLogLabel';
import { battleCellLabel } from '../assets/scripts/battle/shared/BattleDamageSourceLabel';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const CJK = /[一-鿿]/;

const ALL_TYPES: TroopType[] = [
    TroopType.Cavalry, TroopType.Infantry, TroopType.Shield, TroopType.Archer,
    TroopType.Pikeman, TroopType.Engineer, TroopType.Medic, TroopType.Navy,
];

const NEW_LOG_KEYS = [
    'battle.log.fortress_damaged_enemy',
    'battle.log.fortress_damaged_player',
    'battle.log.ancestral_spirit',
    'battle.log.turbo_unavailable',
    'battle.log.special_actions',
];

function loadLocale(locale: string): Record<string, string> {
    const raw = fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${locale}.json`), 'utf8');
    return JSON.parse(raw) as Record<string, string>;
}

export function createBattleTroopLocaleSuite(): TestSuite {
    const suite = new TestSuite('BattleTroopLocale');

    suite.test('兵種鍵：每個兵種都有對應 battle.troop.* 鍵，且四語系都有非空譯文', () => {
        const keys = new Set<string>();
        for (const type of ALL_TYPES) {
            const key = troopLabelKey(type);
            assert.isTrue(key.startsWith('battle.troop.'), `鍵格式錯誤：${key}`);
            keys.add(key);
        }
        for (const locale of LOCALES) {
            const dict = loadLocale(locale);
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
            }
        }
    });

    suite.test('兵種繁中預設名與改前一致（鍵缺譯時的退路）', () => {
        assert.equals('步兵', troopFallbackName(TroopType.Infantry));
        assert.equals('盾兵', troopFallbackName(TroopType.Shield));
        assert.equals('長槍兵', troopFallbackName(TroopType.Pikeman));
        assert.equals('醫護兵', troopFallbackName(TroopType.Medic));
    });

    suite.test('英文戰報的兵種名不含中文', () => {
        const en = loadLocale('en');
        for (const type of ALL_TYPES) {
            const text = en[troopLabelKey(type)];
            assert.isFalse(CJK.test(text), `en ${troopLabelKey(type)} 仍是中文：${text}`);
        }
    });

    suite.test('固定戰報句：新鍵四語系都有譯文，英文不含中文', () => {
        for (const locale of LOCALES) {
            const dict = loadLocale(locale);
            for (const key of NEW_LOG_KEYS) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
            }
        }
        const en = loadLocale('en');
        for (const key of NEW_LOG_KEYS) {
            assert.isFalse(CJK.test(en[key]), `en ${key} 仍是中文：${en[key]}`);
        }
        assert.isTrue(en['battle.log.ancestral_spirit'].includes('50%'));
    });

    suite.test('堡壘受損戰報經注入的 tr 取鍵並代入剩餘血量', () => {
        const calls: Array<{ key: string; args: (string | number)[] }> = [];
        const tr = (key: string, fallback: string, ...args: (string | number)[]): string => {
            calls.push({ key, args });
            return `${key}|${args.join(',')}`;
        };
        const enemy = fortressDamagedLogLine(Faction.Enemy, 12.4, tr);
        const player = fortressDamagedLogLine(Faction.Player, -3, tr);
        assert.equals('battle.log.fortress_damaged_enemy|12', enemy);
        assert.equals('battle.log.fortress_damaged_player|0', player);
        assert.equals('battle.log.fortress_damaged_enemy', calls[0].key);
        assert.equals('battle.log.fortress_damaged_player', calls[1].key);
    });

    suite.test('戰報回合字：執行回合推進與回合切換標示四語系有譯文，英日不含中文且日文不與繁中相同', () => {
        const en = loadLocale('en');
        const ja = loadLocale('ja');
        const zhTW = loadLocale('zh-TW');
        const keys = ['battle.log.turn_advance', 'battle.log.phase_player', 'battle.log.phase_waiting'];
        for (const key of keys) {
            for (const locale of LOCALES) {
                const dict = loadLocale(locale);
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
            }
            assert.isFalse(CJK.test(en[key]), `en ${key} 仍是中文：${en[key]}`);
            assert.isTrue(ja[key] !== zhTW[key], `ja ${key} 不可與繁中相同：${ja[key]}`);
        }
    });

    suite.test('戰報單位名：兵種原名或空白走兵種譯文，虎符部隊名走名稱表，武將名原樣', () => {
        const en = loadLocale('en');
        const tr = (key: string, zh: string): string => en[key] ?? zh;
        assert.equals('Infantry', battleUnitLabel(TroopType.Infantry, '步兵', tr));
        assert.equals('Infantry', battleUnitLabel(TroopType.Infantry, undefined, tr));
        assert.equals('Infantry', battleUnitLabel(TroopType.Infantry, '  ', tr));
        assert.equals(en['battle.tally_unit.bing_zhou_lang_qi'], battleUnitLabel(TroopType.Cavalry, '并州狼騎', tr));
        assert.equals('呂布', battleUnitLabel(TroopType.Infantry, '呂布', tr));
    });

    suite.test('武將名譯文走 life.find.name.<id>：英日有譯文、鍵缺原樣回傳', () => {
        const en = loadLocale('en');
        const ja = loadLocale('ja');
        const tr = (key: string, zh: string): string => en[key] ?? zh;
        assert.equals('Lu Bu', battleGeneralDisplayName('lu-bu', '呂布', tr));
        assert.equals('Guan Yu', battleGeneralDisplayName('guan-yu', '關羽', tr));
        assert.equals('呂布', battleGeneralDisplayName('lu-bu', '呂布', (key, zh) => ja[key] ?? zh));
        assert.equals('関羽', battleGeneralDisplayName('guan-yu', '關羽', (key, zh) => ja[key] ?? zh));
        assert.equals('某將', battleGeneralDisplayName('no-such-general', '某將', tr));
        assert.equals('某將', battleGeneralDisplayName(undefined, '某將', tr));
        for (const locale of LOCALES) {
            const dict = loadLocale(locale);
            assert.isTrue(typeof dict['life.find.name.lubu'] === 'string' && dict['life.find.name.lubu'].length > 0, `${locale} 缺 life.find.name.lubu`);
        }
        assert.isFalse(CJK.test(en['life.find.name.lubu']), 'en 呂布譯文仍含中文');
    });

    suite.test('TigerTally 卡面與委任吐司改走譯文（原始碼守門）', () => {
        const composite = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        const bridge = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(composite.includes('battleUnitLabel(data.unitType, data.unitName, battleTr)'), '卡面單位名未走 battleUnitLabel');
        assert.isFalse(/name:\s*data\.unitName\b/.test(composite), '快覽仍直接用 data.unitName');
        assert.isTrue(bridge.includes("battleGeneralDisplayName(general.id, general.name, hlTranslate)"), '委任吐司武將名未走譯文');
    });

    suite.test('虎符部隊名表涵蓋規格表所有 unitName，四語系有譯文，英文不含中文', () => {
        const spec = fs.readFileSync(path.join(ROOT, 'assets/scripts/core/config/TigerTallySpecTactics.ts'), 'utf8');
        const names = Array.from(spec.matchAll(/unitName: '([^']+)'/g), (m) => m[1]);
        assert.isTrue(names.length > 0, '規格表讀不到 unitName');
        const en = loadLocale('en');
        const ja = loadLocale('ja');
        const zhTW = loadLocale('zh-TW');
        for (const name of names) {
            const key = TALLY_UNIT_NAME_KEYS[name];
            assert.isTrue(typeof key === 'string' && key.startsWith('battle.tally_unit.'), `名稱表缺 ${name}`);
            for (const locale of LOCALES) {
                const dict = loadLocale(locale);
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
            }
            assert.isFalse(CJK.test(en[key]), `en ${key} 仍是中文：${en[key]}`);
            assert.isTrue(ja[key] !== zhTW[key], `ja ${key} 不可與繁中相同：${ja[key]}`);
        }
    });

    suite.test('戰報增益字與格子寫法經注入的 tr 取譯文', () => {
        const en = loadLocale('en');
        const tr = (key: string, zh: string, ...args: (string | number)[]): string => {
            const base = en[key] ?? zh;
            return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
        };
        assert.equals('ATK x 3', tileBuffRuleLabel('attack', 'mul', 3, tr));
        assert.equals('HP ÷ 5', tileBuffRuleLabel('hp', 'div', 5, tr));
        assert.equals('Lane 1, cell 2', battleCellLabel(0, 2, tr));
    });

    return suite;
}
