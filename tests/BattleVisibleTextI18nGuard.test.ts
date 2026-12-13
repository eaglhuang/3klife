/**
 * 戰場可見文字 i18n 守門（PROG-2-11478，接續 PROG-2-11500）
 *
 * 鎖住四件事：
 * 1. 新增的固定戰報／吐司／圖示鍵四語系齊全、佔位符一致，en／ja 不回退成繁中原文。
 * 2. 戰場 View 層的 showToast／appendLog／append 呼叫不再直接塞中文字面值（單引號、雙引號、樣板字串皆掃）。
 *    白名單只列「已知、尚未改」的呼叫；改掉一筆就從白名單拿掉，白名單不得新增。（PROG-2-11500 後白名單已清空）
 * 3. 剋制戰鬥句與虎符部隊名的「繁中原文 → 鍵」對照表，每一句都能在 en／ja 找到真譯文。
 * 4. TallyCardCatalog 的部隊名都有對應的部隊名鍵，卡面才能跟語系走。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { TALLY_UNIT_NAME_KEYS, battleGlyphLabel, troopCounterLineLabel, vitalityBlockedLineLabel } from '../assets/scripts/battle/shared/BattleLogLabel';
import { STATUS_ICON_DEFS } from '../assets/scripts/battle/shared/UnitStatusIcons';
import { VITALITY_EXHAUSTED_LINE } from '../assets/scripts/battle/runtime/BattleSkillDispatcher';
import { ultimateVitalityLowLine } from '../assets/scripts/core/systems/UltimateScriptLines';
import { localizeTallyCard } from '../assets/scripts/battle/shared/TallyCardLabel';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { buildEnvScoutLines } from '../assets/scripts/ui/core/EnvScoutPresenter';
import { buildBattlefieldRecon } from '../assets/scripts/core/systems/BattlefieldRecon';
import { environmentBonusText } from '../assets/scripts/core/systems/EnvironmentBonus';
import { buildSupportSlotView } from '../assets/scripts/core/systems/BattleSupportRow';
import { TerrainType, Weather } from '../assets/scripts/shared/CommonEnums';
import type { TallyCardData } from '../assets/scripts/shared/TallyCardContract';

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const VIEWS_DIR = path.join(ROOT, 'assets/scripts/battle/views');
const TALLY_CATALOG = path.join(ROOT, 'assets/scripts/core/config/TallyCardCatalog.ts');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

const NEW_KEYS = [
    'battle.log.tactic_condition_blocked',
    'battle.log.ultimate_used',
    'battle.log.retreat_blocked',
    'battle.log.food_empty',
    'battle.log.sortie_pool_exhausted',
    'battle.delegate.off',
    'battle.delegate.on',
    'battle.log.wisdom_surge',
    'battle.enemy_thinking',
    'battle.aptitude.grade.S',
    'battle.aptitude.grade.A',
    'battle.aptitude.grade.B',
    'battle.aptitude.grade.C',
    'battle.aptitude.grade.D',
    // PROG-2-11500：極速決戰、精力、俘虜、【】摘要、圖示字、剋制戰報模板
    'battle.log.turbo_no_uses',
    'battle.log.vitality_settle',
    'battle.log.vitality_settle_ep',
    'battle.log.prisoner_line',
    'battle.pow.persuade',
    'battle.pow.recruit',
    'battle.pow.imprison',
    'battle.pow.release',
    'battle.log.gambit_bracket',
    'battle.glyph.attack',
    'battle.glyph.hp',
    'battle.glyph.troops',
    'battle.glyph.food',
    // PROG-2-11570：頭頂狀態圖示字、精力耗盡理由（BattleSkillDispatcher）
    'battle.glyph.stun',
    'battle.glyph.rooted',
    'battle.glyph.controlled',
    'battle.glyph.poison',
    'battle.glyph.burn',
    'battle.glyph.weak',
    'battle.glyph.fear',
    'battle.glyph.slow',
    'battle.glyph.no_shoot',
    'battle.glyph.defense',
    'battle.glyph.accuracy',
    'battle.glyph.morale',
    'battle.glyph.invincible',
    'battle.glyph.shield',
    'battle.glyph.haste',
    'battle.glyph.crit',
    'battle.glyph.kin',
    'battle.glyph.summoned',
    'battle.glyph.counter',
    'battle.log.vitality_exhausted',
    'battle.log.ultimate_vitality_low',
    'battle.troop_counter.cavalry_shield',
    'battle.troop_counter.shield_archer',
    'battle.troop_counter.archer_infantry',
    'battle.troop_counter.infantry_cavalry',
    'battle.troop_counter.pike_cavalry',
    'battle.troop_counter.chevaux_stall',
    'battle.troop_counter.deep_raid',
    'battle.troop_counter.high_ground',
];

/** 已知尚未改為 i18n 的戰場吐司／戰報字面值（只能減少，不能新增）；PROG-2-11500 後已清空 */
const KNOWN_UNLOCALIZED_CALLS: readonly string[] = [];

/** 日文與繁中同形的合法譯文（「普通」、圖示字、【】括號在日文照用），不算回退 */
const JA_SAME_AS_ZH_OK: readonly string[] = [
    'battle.aptitude.grade.B',
    'battle.glyph.attack',
    'battle.glyph.hp',
    'battle.glyph.troops',
    'battle.glyph.food',
    'battle.log.gambit_bracket',
];

/** 剋制戰鬥句的繁中原文（與 TroopCounterScripts／BattleCombatResolver 的模板一致） */
const TROOP_COUNTER_SAMPLES: readonly string[] = [
    '騎兵衝鋒盾陣——盾兵陣腳大亂！',
    '盾兵頂矢推進——弓兵箭雨失效！',
    '弓兵箭雨覆壓——步兵難以近身！',
    '步兵貼身搏殺——長矛施展不開！',
    '步兵嚴陣以待，騎兵衝鋒被長矛陣擋下！',
    '【拒馬槍陣】騎兵衝鋒被槍陣擋下，反受 12 傷害，停滯 1 回合',
    '【縱深突襲】騎兵衝散弓兵，造成 30 傷害，弓兵下回合無法射擊',
    '【高地射程】弓兵居高臨下，造成 8 傷害',
];

function locale(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8')) as Record<string, string>;
}

/** 分檔 BTLSTATUS（PROG-2-11599）：戰場殘留中文改走鍵的新字串 */
function btlStatus(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'parts', `BTLSTATUS.${lang}.json`), 'utf8')) as Record<string, string>;
}

/** 以「主檔＋BTLSTATUS 分檔」組出的翻譯函式（與執行期合併後相同：主檔優先） */
function trFor(lang: string): (key: string, fallback: string, ...args: (string | number)[]) => string {
    const dict = { ...btlStatus(lang), ...locale(lang) };
    return (key, fallback, ...args) => (dict[key] ?? fallback).replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
}

const CJK_ANY = /[\u3040-\u30ff\u3400-\u9fff]/;
/** ja 與 zh-TW 同形可接受的鍵尾（人名、陣營、虎符名與格式模板，日文本來就是同一寫法） */
const JA_SAME_OK_SUFFIX = ['.origin', '.faction', '.sub'];
const JA_SAME_OK_KEYS = ['battle.scout.terrain_line', 'battle.unitinfo.ability_line', 'battle.unitinfo.lore_join'];

function placeholders(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).sort().join(',');
}

const CALL_WITH_CJK = /\b(showToast|appendLog|append)\(\s*(['"`])([^'"`]*)\2/;

function scanViewFiles(): string[] {
    const hits: string[] = [];
    for (const file of fs.readdirSync(VIEWS_DIR).filter((f) => f.endsWith('.ts'))) {
        const lines = fs.readFileSync(path.join(VIEWS_DIR, file), 'utf8').split(/\r?\n/);
        lines.forEach((line, i) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
            const m = CALL_WITH_CJK.exec(line);
            if (!m || !/[一-鿿]/.test(m[3])) return;
            hits.push(`${file}:${i + 1}: ${trimmed}`);
        });
    }
    return hits;
}

/** 讀出 TallyCardCatalog 的部隊名（每張卡 entry 的頂層 name，縮排 6 格） */
function tallyCatalogNames(): string[] {
    const src = fs.readFileSync(TALLY_CATALOG, 'utf8');
    const names: string[] = [];
    for (const m of src.matchAll(/^ {6}name: '([^']+)',/gm)) names.push(m[1]);
    return names;
}

export function createBattleVisibleTextI18nGuardSuite(): TestSuite {
    const suite = new TestSuite('BattleVisibleTextI18nGuard（戰場可見文字 i18n 守門 PROG-2-11478／11500）');

    suite.test('新增的戰場固定字串鍵四語系齊全，佔位符一致，en／ja 不回退繁中', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            for (const lang of LANGS) {
                const value = locale(lang)[key];
                assert.isTrue(typeof value === 'string' && value.length > 0, `${lang} 缺少 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(value), `${lang} ${key} 佔位符不一致`);
            }
            assert.isTrue(locale('en')[key] !== zh[key], `en ${key} 仍是繁中原文`);
            if (!JA_SAME_AS_ZH_OK.includes(key)) {
                assert.isTrue(locale('ja')[key] !== zh[key], `ja ${key} 仍是繁中原文`);
            }
        }
    });

    suite.test('戰場 View 吐司／戰報呼叫不新增寫死中文字面值（白名單外）', () => {
        const offenders = scanViewFiles().filter((hit) => !KNOWN_UNLOCALIZED_CALLS.some((w) => hit.includes(w)));
        assert.equals(0, offenders.length, `戰場 View 仍有寫死中文的吐司／戰報：\n${offenders.join('\n')}`);
    });

    suite.test('剋制戰鬥句都經鍵取值，en／ja 有真譯文（不退回繁中原句）', () => {
        const en = locale('en');
        const ja = locale('ja');
        const keyTr = (key: string): string => key;
        for (const line of TROOP_COUNTER_SAMPLES) {
            const key = troopCounterLineLabel(line, keyTr);
            assert.isTrue(key.startsWith('battle.troop_counter.'), `剋制句未走鍵：${line}`);
            assert.isTrue(!!en[key] && !/[一-鿿]/.test(en[key]), `en ${key} 缺譯或含中文`);
            assert.isTrue(!!ja[key] && ja[key] !== locale('zh-TW')[key], `ja ${key} 缺譯或仍是繁中`);
        }
    });

    suite.test('頭頂／地格狀態圖示字（STATUS_ICON_DEFS）全部走鍵，en 無中文、ja 非繁中原字（攻命同形除外）', () => {
        const zh = locale('zh-TW');
        const en = locale('en');
        const ja = locale('ja');
        const keyTr = (key: string): string => key;
        for (const glyph of new Set(Object.values(STATUS_ICON_DEFS).map((d) => d.glyph))) {
            const key = battleGlyphLabel(glyph, keyTr);
            assert.isTrue(key.startsWith('battle.glyph.'), `狀態圖示「${glyph}」未走鍵`);
            assert.isTrue(!!en[key] && !/[一-鿿]/.test(en[key]), `en ${key} 缺譯或含中文`);
            assert.isTrue(!!ja[key], `ja ${key} 缺譯`);
            if (!JA_SAME_AS_ZH_OK.includes(key)) {
                assert.isTrue(ja[key] !== zh[key], `ja ${key} 仍是繁中原字`);
            }
        }
    });

    suite.test('精力耗盡理由句走鍵：固定句與「○○精力不足」模板都能取到四語', () => {
        const zh = locale('zh-TW');
        const en = locale('en');
        const ja = locale('ja');
        const keyTr = (key: string): string => key;
        // 固定句：字面值與 zh-TW 鍵一致，en／ja 有真譯文
        assert.equals(VITALITY_EXHAUSTED_LINE, zh['battle.log.vitality_exhausted'], 'zh-TW 鍵值須與 dispatcher 固定句一致');
        assert.isTrue(!!en['battle.log.vitality_exhausted'] && !/[一-鿿]/.test(en['battle.log.vitality_exhausted']), 'en vitality_exhausted 缺譯或含中文');
        assert.isTrue(ja['battle.log.vitality_exhausted'] !== zh['battle.log.vitality_exhausted'], 'ja vitality_exhausted 仍是繁中');
        // 模板：奧義精力不足句 → 鍵（帶武將名）
        const line = ultimateVitalityLowLine('呂布');
        assert.equals('battle.log.ultimate_vitality_low', vitalityBlockedLineLabel(line, keyTr));
        assert.equals('無關的戰報句', vitalityBlockedLineLabel('無關的戰報句', keyTr), '無關戰報句原樣返回');
        assert.equals(placeholders(zh['battle.log.ultimate_vitality_low']), '{0}', 'zh-TW 模板佔位符應為 {0}');
        assert.isTrue(!!en['battle.log.ultimate_vitality_low'] && !/[一-鿿]/.test(en['battle.log.ultimate_vitality_low']), 'en 模板缺譯或含中文');
        assert.isTrue(ja['battle.log.ultimate_vitality_low'] !== zh['battle.log.ultimate_vitality_low'], 'ja 模板仍是繁中');
    });

    suite.test('TallyCardCatalog 的部隊名都能經 TALLY_UNIT_NAME_KEYS 取到 en／ja 譯文', () => {
        const en = locale('en');
        const ja = locale('ja');
        const missing: string[] = [];
        for (const name of tallyCatalogNames()) {
            const key = TALLY_UNIT_NAME_KEYS[name];
            if (!key) {
                missing.push(`${name}: 無名稱鍵對照`);
                continue;
            }
            if (!en[key] || !ja[key]) missing.push(`${name}: ${key} 缺 en 或 ja`);
        }
        assert.equals(0, missing.length, `卡目錄部隊名未走鍵：\n${missing.join('\n')}`);
    });

    suite.test('BTLSTATUS 分檔：四語鍵集合一致、佔位符一致，en 無中文、ja 非繁中原字（人名／陣營／虎符名／格式模板除外）', () => {
        const zh = btlStatus('zh-TW');
        const keys = Object.keys(zh);
        assert.isTrue(keys.length > 150, 'BTLSTATUS 鍵數過少');
        for (const lang of ['zh-CN', 'en', 'ja']) {
            const dict = btlStatus(lang);
            assert.equals(keys.join(','), Object.keys(dict).join(','), `${lang} 鍵集合與 zh-TW 不同`);
            for (const key of keys) {
                assert.equals(placeholders(zh[key]), placeholders(dict[key]), `${lang} ${key} 佔位符不一致`);
            }
        }
        const en = btlStatus('en');
        const ja = btlStatus('ja');
        for (const key of keys) {
            assert.isTrue(!CJK_ANY.test(en[key]), `en ${key} 含中文：${en[key]}`);
            const sameOk = JA_SAME_OK_KEYS.includes(key) || JA_SAME_OK_SUFFIX.some((suffix) => key.endsWith(suffix));
            if (!sameOk) assert.isTrue(ja[key] !== zh[key], `ja ${key} 仍是繁中原字`);
        }
    });

    suite.test('主檔與 BTLSTATUS 分檔不得有重複鍵（主檔優先會把分檔蓋掉）', () => {
        const parts = Object.keys(btlStatus('zh-TW'));
        for (const lang of LANGS) {
            const main = locale(lang);
            const dup = parts.filter((k) => k in main);
            assert.equals(0, dup.length, `${lang} 主檔與分檔重複：${dup.slice(0, 5).join(', ')}`);
        }
    });

    suite.test('虎符卡文字：zh-TW 分檔與目錄原文一致（不走樣）、en 無中文、ja 有真譯文', () => {
        const catalog = Array.from(buildTallyCardCatalog().values());
        assert.isTrue(catalog.length >= 40, '目錄卡數異常');
        const fieldsOf = (c: TallyCardData): string[] => [
            c.unitName, c.unitSub, c.desc,
            ...(c.traitDetails ?? []).flatMap((d) => [d.label, d.detail ?? '']),
            ...(c.abilityDetails ?? []).flatMap((d) => [d.name, d.detail ?? '']),
            ...c.abilities, ...c.traits,
            c.source?.faction ?? '', c.source?.origin ?? '', c.source?.sourceType ?? '', c.source?.obtainHint ?? '',
            c.lore?.title ?? '', c.lore?.summary ?? '', c.lore?.body ?? '',
        ];
        const zhTr = trFor('zh-TW');
        const enTr = trFor('en');
        const jaTr = trFor('ja');
        for (const card of catalog) {
            const zhCard = localizeTallyCard(card, zhTr);
            assert.equals(JSON.stringify(fieldsOf(card)), JSON.stringify(fieldsOf(zhCard)), `${card.tacticId} zh-TW 分檔與目錄原文不一致`);
            for (const text of fieldsOf(localizeTallyCard(card, enTr))) {
                assert.isTrue(!CJK_ANY.test(text), `${card.tacticId} en 殘留中文：${text}`);
            }
            const jaCard = localizeTallyCard(card, jaTr);
            assert.isTrue(jaCard.desc !== card.desc, `${card.tacticId} ja desc 仍是繁中`);
        }
    });

    suite.test('虎符卡文字：只回顯示副本，不改目錄原資料（特性字串仍供戰鬥比對）', () => {
        const card = buildTallyCardCatalog().get('tiger-tally-cavalry-shock')!;
        const before = JSON.stringify(card.traits);
        const loc = localizeTallyCard(card, trFor('en'));
        assert.equals(before, JSON.stringify(card.traits), '原卡 traits 被改動');
        assert.isTrue(loc !== card && loc.traits[0] === 'Charge', 'en 特性名未譯');
        assert.equals(card.unitSub, localizeTallyCard({ ...card, tacticId: undefined }, trFor('en')).unitSub, '無 tacticId 不處理');
    });

    suite.test('環境偵察地形／天氣行：en／ja 走鍵、無中文；zh-TW 與舊字串一致', () => {
        const terrain = [[TerrainType.Mountain, TerrainType.Plain], [TerrainType.River, TerrainType.Plain]];
        const recon = buildBattlefieldRecon({
            terrain,
            schedule: [{ turnStart: 2, turnEnd: 3, weather: Weather.Rain }],
            forecastTurns: 4,
        });
        const zh = buildEnvScoutLines(recon, trFor('zh-TW'));
        assert.equals('地形 2×2：平原 2、水域 1、山地 1', zh.terrainLine);
        assert.equals('天氣預報（4 回合）：晴天、雨天、雨天、晴天；變化於第2、4回合', zh.weatherLine);
        const en = buildEnvScoutLines(recon, trFor('en'));
        assert.equals('Terrain 2x2: Plains 2, Water 1, Mountains 1', en.terrainLine);
        assert.equals('Weather forecast (4 turns): Clear, Rain, Rain, Clear; changes on turn 2, 4', en.weatherLine);
        const ja = buildEnvScoutLines(recon, trFor('ja'));
        assert.isTrue(ja.weatherLine.includes('天気予報') && ja.weatherLine.includes('ターン'), `ja 天氣行：${ja.weatherLine}`);
    });

    suite.test('環境加成摘要的分隔符可注入（en 用逗號）', () => {
        const text = environmentBonusText([{ label: 'Rain', grade: 'S' }, { label: 'Mountains', grade: 'D' }], ', ');
        assert.equals('Rain +20%, Mountains -25%', text);
        assert.equals('雨天 +20%、山地 -25%', environmentBonusText([{ label: '雨天', grade: 'S' }, { label: '山地', grade: 'D' }]));
    });

    suite.test('軍師／副官槽位的武將名走 life.find.name 鍵，缺鍵退回原名', () => {
        const en = locale('en');
        const t = (key: string): string => en[key] ?? key;
        const view = buildSupportSlotView(t, { role: 'strategist', general: { id: 'lu-bu', name: '呂布' } as never });
        assert.equals('Lu Bu', view.name);
        const unknown = buildSupportSlotView(t, { role: 'strategist', general: { id: 'no-such-general', name: '無名氏' } as never });
        assert.equals('無名氏', unknown.name);
    });

    suite.test('閃避飄字與兵種資訊面板連接符走鍵', () => {
        for (const lang of LANGS) {
            const dict = btlStatus(lang);
            for (const key of ['battle.float.miss', 'battle.unitinfo.ability_line', 'battle.unitinfo.lore_join']) {
                assert.isTrue(!!dict[key], `${lang} 缺 ${key}`);
            }
        }
        assert.equals('Miss', btlStatus('en')['battle.float.miss']);
        assert.equals('回避', btlStatus('ja')['battle.float.miss']);
    });

    return suite;
}
