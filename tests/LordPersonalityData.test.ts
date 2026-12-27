/**
 * LordPersonalityData.test.ts — 天下大勢諸侯個性資料驗證（world-stage / lord-personality.json）
 * 驗收：欄位齊全、七軸 0～100 整數、每位諸侯至少兩軸 ≥75 或 ≤25、archetype 與 7 軸規則一致、
 * 諸侯鍵涵蓋 NATION_DEFS 全部勢力、口頭禪四語系皆有。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { loadWorldStageData } from '../assets/scripts/core/systems/WorldStageDirector';
import { LORD_AXES } from '../assets/scripts/core/systems/WorldStageTypes';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'lord-personality.json');
const I18N_DIR = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const AXES = ['aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution'];
/** 諸侯決策層用的四軸；天下大勢的事件權重仍只看上面七軸 */
const DECISION_AXES = ['benevolence', 'domestic', 'talent', 'grudge'];
const WORLD_ACTION_KINDS = [
    'trade', 'gift', 'diplomacy', 'summit', 'war', 'scheme', 'intel', 'assassination',
    'marriage', 'beauty_show', 'disaster', 'unrest', 'barbarian', 'domestic',
];
const ATTITUDES = ['friendly', 'neutral', 'wary', 'hostile'];
const ARCHETYPES = ['MILITARIST', 'DIPLOMAT', 'PASSIVE'];

interface LordEntry {
    rulerName: string;
    archetype: string;
    personality: Record<string, number>;
    favoriteActions: string[];
    dislikedActions: string[];
    attitudeToPlayer: string;
    catchphraseKey: string;
    personaNote: string;
}

interface LordPersonalityFile {
    version: number;
    axes: string[];
    nations: Record<string, LordEntry>;
    extraLords: Record<string, LordEntry>;
}

function loadFile(): LordPersonalityFile {
    return JSON.parse(fs.readFileSync(DATA, 'utf8')) as LordPersonalityFile;
}

/** 依 archetypeMapping 規則由七軸推得 archetype（與 JSON 內 archetypeMapping 同序） */
function deriveArchetype(p: Record<string, number>): string {
    if (p.caution >= 75 && p.aggression <= 45) return 'PASSIVE';
    if (p.aggression >= 70 && p.caution <= 50) return 'MILITARIST';
    if (p.charm >= 60 || p.honor >= 75) return 'DIPLOMAT';
    if (p.greed >= 75) return 'DIPLOMAT';
    return 'UNMAPPED';
}

function allLords(f: LordPersonalityFile): Array<[string, LordEntry]> {
    return [...Object.entries(f.nations), ...Object.entries(f.extraLords)];
}

export function createLordPersonalityDataSuite(): TestSuite {
    const suite = new TestSuite('LordPersonalityData (world-stage / lord-personality.json)');

    suite.test('檔案可讀、版本與十一軸定義正確，每家都有值', () => {
        const f = loadFile();
        assert.equals(1, f.version, 'version');
        assert.equals(AXES.concat(DECISION_AXES).join(), f.axes.join(), '軸');
        for (const [id, lord] of allLords(f)) {
            for (const a of DECISION_AXES) {
                const v = lord.personality[a];
                assert.isTrue(Number.isInteger(v) && v >= 0 && v <= 100, `${id}.${a}=${v}`);
            }
        }
    });

    suite.test('舊七軸加權行為不變：天下大勢只讀七軸，事件表沒有用到新四軸', () => {
        assert.equals(AXES.join(), LORD_AXES.join(), '天下大勢讀的軸');
        const catalog = loadWorldStageData().catalog;
        assert.isTrue(catalog.length > 0, '事件表是空的');
        for (const entry of catalog) {
            for (const a of Object.keys(entry.personalityCoef)) assert.isTrue(AXES.indexOf(a) >= 0, `${entry.id} 用到 ${a}`);
        }
    });

    suite.test('nations 鍵涵蓋 NATION_DEFS 全部勢力，且不多不少', () => {
        const f = loadFile();
        const keys = Object.keys(f.nations).sort();
        const expected = NATION_DEFS.map(n => n.id).sort();
        assert.equals(expected.join(','), keys.join(','), 'nations 鍵集合');
    });

    suite.test('每位諸侯欄位齊全、七軸為 0～100 整數', () => {
        for (const [id, lord] of allLords(loadFile())) {
            assert.isTrue(!!lord.rulerName, `${id} 缺 rulerName`);
            assert.isTrue(!!lord.personaNote, `${id} 缺 personaNote`);
            assert.isTrue(ARCHETYPES.indexOf(lord.archetype) >= 0, `${id} archetype 非法：${lord.archetype}`);
            assert.isTrue(ATTITUDES.indexOf(lord.attitudeToPlayer) >= 0, `${id} attitudeToPlayer 非法`);
            assert.isTrue(!!lord.catchphraseKey, `${id} 缺 catchphraseKey`);
            for (const a of AXES) {
                const v = lord.personality[a];
                assert.isTrue(typeof v === 'number' && Number.isInteger(v), `${id}.${a} 不是整數`);
                assert.isTrue(v >= 0 && v <= 100, `${id}.${a}=${v} 超出 0～100`);
            }
        }
    });

    suite.test('favoriteActions／dislikedActions 皆為合法 WorldActionKind，且兩者不重疊', () => {
        for (const [id, lord] of allLords(loadFile())) {
            for (const k of [...lord.favoriteActions, ...lord.dislikedActions]) {
                assert.isTrue(WORLD_ACTION_KINDS.indexOf(k) >= 0, `${id} 動作非法：${k}`);
            }
            for (const k of lord.favoriteActions) {
                assert.isTrue(lord.dislikedActions.indexOf(k) < 0, `${id} 同時喜歡與討厭 ${k}`);
            }
        }
    });

    suite.test('每位諸侯至少兩軸 ≥75 或 ≤25（鮮明特質）', () => {
        for (const [id, lord] of allLords(loadFile())) {
            const extremes = AXES.filter(a => lord.personality[a] >= 75 || lord.personality[a] <= 25);
            assert.isTrue(extremes.length >= 2, `${id} 鮮明特質不足 2 項：${extremes.join(',')}`);
        }
    });

    suite.test('archetype 與 archetypeMapping 規則一致', () => {
        for (const [id, lord] of allLords(loadFile())) {
            assert.equals(deriveArchetype(lord.personality), lord.archetype, `${id} archetype 與規則不符`);
        }
    });

    suite.test('口頭禪 catchphraseKey 在四語系 i18n 皆有非空字串', () => {
        const keys = allLords(loadFile()).map(([, l]) => l.catchphraseKey);
        for (const lang of LANGS) {
            const dict = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `LORD1.${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺口頭禪 ${k}`);
            }
        }
    });

    return suite;
}
