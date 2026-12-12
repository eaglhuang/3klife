/**
 * AcademyChronicleText.test.ts — 學府紀事內部鍵名轉玩家可讀文字（chron）
 */
import fs from 'fs';
import path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    chronicleDetailText,
    chronicleLineText,
    chronicleTitleText,
    humanizeChronicleKeys,
} from '../assets/scripts/ui/core/AcademyChronicleText';

const NEW_KEYS = [
    'ui.apt.terrain:water',
    'ui.apt.terrain:mountain',
    'ui.apt.terrain:forest',
    'ui.academy.chronicle.unknown',
];

export function createAcademyChronicleTextSuite(): TestSuite {
    const suite = new TestSuite('AcademyChronicleText (chron)');

    suite.test('舊存檔的先祖遺風紀事：地形鍵與屬性鍵換成中文，不外露 terrain:', () => {
        const old = { title: '期中先祖遺風覺醒', description: 'LEA +3、適性提升(terrain:water)', turn: 12 };
        const detail = chronicleDetailText(old);
        assert.equals('統率 +3、適性提升(水域地形)', detail);
        assert.equals(false, chronicleLineText(old).includes('terrain'));
    });

    suite.test('印記與未知內部 id：印記走名稱，未知鍵換成通用文字', () => {
        assert.equals('承襲先祖門風 江東水師印記', humanizeChronicleKeys('承襲先祖門風 mark_jiangdong_navy'));
        assert.equals('領悟 一項新學問', humanizeChronicleKeys('領悟 some_tactic_xyz'));
        assert.equals('完成發明 一項新學問', humanizeChronicleKeys('完成發明 CRAFT:gear_wheel'));
        assert.equals('一項新學問 (3★)', humanizeChronicleKeys('some_mark_x (3★)'));
    });

    suite.test('機緣習得紀事：連字號戰法 id 不外露，查不到名稱退回「一門戰法」', () => {
        const entry = { title: '機遇習得', description: 'ui.academy.chronicle.desc.opportunity_granted', descArgs: ['tactic-insp-empty-fort'], turn: 13 };
        const bare = chronicleDetailText(entry);
        assert.equals(false, bare.includes('tactic-'));
        assert.equals(true, bare.includes('一門戰法'));
        const named = chronicleDetailText(entry, undefined, (id) => (id === 'tactic-insp-empty-fort' ? '空城計' : undefined));
        assert.equals(true, named.includes('空城計'));
        assert.equals('一門戰法', humanizeChronicleKeys('tactic-tpl-guo-jia-foresight'));
    });

    suite.test('沒有內文或中文內文原樣輸出；標題只清鍵名', () => {
        assert.equals('修業圓滿', chronicleDetailText({ title: '大考結業', description: '修業圓滿', turn: 36 }));
        assert.equals('期中考評', chronicleLineText({ title: '期中考評', turn: 12 }));
        assert.equals('弱冠加冠禮', chronicleTitleText({ title: '弱冠加冠禮', turn: 24 }));
    });

    suite.test('語系表有值時走語系，不用中文退回', () => {
        const lookup = (key: string): string => (key === 'ui.apt.terrain:water' ? 'Water terrain' : key);
        assert.equals('Water terrain', humanizeChronicleKeys('terrain:water', lookup));
    });

    suite.test('四語系皆含新增的地形與未知鍵', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/i18n/${loc}.json`), 'utf8'));
            for (const key of NEW_KEYS) {
                assert.isTrue(typeof data[key] === 'string' && data[key].length > 0, `${loc} 應含 ${key}`);
            }
        }
    });

    return suite;
}
