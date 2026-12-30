/**
 * LordMarriageProposal.test.ts — 諸侯姻親提議（PROG-2-11363）headless 測試
 *
 * 驗證：重信／好排場與邦交決定機率（有上限）、擲骰落空回 null、候選人只從名冊取、
 * 合法性過濾、事件結構（kind marriage、involvesPlayer、答應 +10／婉拒 -10 的邦交效果）、
 * 季度接入 WorldStageDirector（依個性軸、陣亡勢力不擲）、四語 key 齊全。
 */
import { TestSuite, assert } from './TestRunner';
import {
    LORD_MARRIAGE_RULES, applyMarriageChoice, lordMarriageChance, marriageRandomFor, rollLordMarriageProposal,
} from '../assets/scripts/core/systems/LordMarriageProposal';
import { rollSeasonLordMarriages, type WorldStageData } from '../assets/scripts/core/systems/WorldStageDirector';
import type { NationState } from '../assets/scripts/core/systems/RivalNations';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const always = (value: number) => () => value;
const base = { season: 3, nationId: 'wei', lordName: '曹操', candidates: ['夏侯惇', '荀彧'], axes: {}, relation: 0 };
const nation = (id: string, relation: number, fallen = false): NationState => ({ id, troops: 1000, territories: 1, relation, allied: false, atWar: false, fallen });

export function createLordMarriageProposalSuite(): TestSuite {
    const suite = new TestSuite('LordMarriageProposal (諸侯姻親 PROG-2-11363)');

    suite.test('機率：基礎值；重信與好排場依軸值加成；邦交只算正值；上限 maxChance', () => {
        const rules = LORD_MARRIAGE_RULES;
        assert.equals(rules.baseChance, lordMarriageChance({}, 0), '沒有個性與邦交＝基礎值');
        assert.isTrue(lordMarriageChance({ honor: 80 }, 0) > lordMarriageChance({ honor: 10 }, 0), '重信高者機率較高');
        assert.isTrue(lordMarriageChance({ charm: 80 }, 0) > lordMarriageChance({ charm: 10 }, 0), '好排場高者機率較高');
        assert.equals(lordMarriageChance({}, 0), lordMarriageChance({}, -80), '負邦交不降機率');
        assert.isTrue(lordMarriageChance({}, 50) > lordMarriageChance({}, 0), '正邦交提高機率');
        assert.equals(rules.maxChance, lordMarriageChance({ honor: 100, charm: 100 }, 100), '超過上限時封頂');
    });

    suite.test('擲骰落空回 null；擲中且有候選才產生事件', () => {
        assert.equals(null, rollLordMarriageProposal({ ...base, random: always(0.99) }), '擲骰落空');
        assert.isTrue(rollLordMarriageProposal({ ...base, random: always(0) }) !== null, '擲中應產生事件');
    });

    suite.test('候選只從名冊取；名冊為空回 null；合法性過濾掉不合法的人', () => {
        assert.equals(null, rollLordMarriageProposal({ ...base, candidates: [], random: always(0) }), '名冊空');
        const event = rollLordMarriageProposal({ ...base, isLegalMatch: (c) => c !== '夏侯惇', random: always(0) });
        assert.isTrue(event !== null && event.message.includes('荀彧'), '夏侯惇不合法，只剩荀彧');
        assert.equals(null, rollLordMarriageProposal({ ...base, isLegalMatch: () => false, random: always(0) }), '全部不合法回 null');
    });

    suite.test('事件結構：kind marriage、involvesPlayer、兩個選項；答應 +10、婉拒 -10 記在該國邦交', () => {
        const event = rollLordMarriageProposal({ ...base, random: always(0) });
        assert.equals('marriage', event?.kind);
        assert.equals(true, event?.involvesPlayer);
        assert.equals('player', event?.targetNationId);
        const choices = event?.playerChoices ?? [];
        assert.equals(2, choices.length);
        assert.equals('accept', choices[0].id);
        assert.equals('decline', choices[1].id);
        assert.equals(LORD_MARRIAGE_RULES.responseRelation.accept, choices[0].effects[0].delta);
        assert.equals(LORD_MARRIAGE_RULES.responseRelation.decline, choices[1].effects[0].delta);
        assert.equals('wei', choices[0].effects[0].factionId);
        assert.equals('relation', choices[0].effects[0].stat);
        assert.equals(30, applyMarriageChoice(20, 'accept'), '答應 20+10');
        assert.equals(10, applyMarriageChoice(20, 'decline'), '婉拒 20-10');
        assert.equals(100, applyMarriageChoice(98, 'accept'), '封頂 100');
    });

    suite.test('季度接入：陣亡勢力不擲；同季同勢力結果固定；個性軸高時機率較高', () => {
        const personality = (honor: number, charm: number) => ({ nationId: 'wei', rulerName: '曹操', axes: { honor, charm } } as unknown as WorldStageData['personalities'][string]);
        const generals = { wei: { lord: '曹操', main: ['夏侯惇'], minor: [] } };
        const data = (honor: number, charm: number): WorldStageData => ({
            tuning: {} as WorldStageData['tuning'], catalog: [], personalities: { wei: personality(honor, charm) }, generals,
        });
        assert.equals(0, rollSeasonLordMarriages(3, [nation('wei', 100, true)], data(100, 100)).length, '陣亡勢力不擲');
        const first = rollSeasonLordMarriages(3, [nation('wei', 100)], data(100, 100));
        const again = rollSeasonLordMarriages(3, [nation('wei', 100)], data(100, 100));
        assert.equals(JSON.stringify(first), JSON.stringify(again), '同季同勢力結果固定');
        assert.isTrue(lordMarriageChance({ honor: 100, charm: 100 }, 100) > lordMarriageChance({ honor: 0, charm: 0 }, -100), '個性軸高者機率較高');
        assert.isTrue(marriageRandomFor(3, 'wei')() === marriageRandomFor(3, 'wei')(), '同季同勢力亂數流固定');
    });

    suite.test('四語文字 key 在 parts 檔齊全', () => {
        const keys = ['lordMarriage.title', 'lordMarriage.body', 'lordMarriage.accept', 'lordMarriage.decline'];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const data = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/parts/LMAR.${lang}.json`), 'utf8')) as Record<string, string>;
            for (const key of keys) assert.isTrue(typeof data[key] === 'string' && data[key].length > 0, `${lang} 缺 ${key}`);
        }
    });

    return suite;
}
