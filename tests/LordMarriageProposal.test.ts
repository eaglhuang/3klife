/**
 * LordMarriageProposal.test.ts — 諸侯姻親提議（PROG-2-11363）headless 測試
 *
 * 驗證：個性與邦交決定機率（有上限）、擲骰落空回 null、候選人只從名冊取且排除君主、
 * 同宗候選被擋（讀 ClanMarriageRule）、WorldEvent 結構與答應／婉拒的邦交增減、四語 key 齊全。
 */
import { TestSuite, assert } from './TestRunner';
import {
    LORD_MARRIAGE_RULES, applyMarriageChoice, lordMarriageChance, rollLordMarriageProposal,
} from '../assets/scripts/core/systems/LordMarriageProposal';
import type { Pedigree } from '../assets/scripts/core/services/BloodlineGraph';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const always = (value: number) => () => value;

export function createLordMarriageProposalSuite(): TestSuite {
    const suite = new TestSuite('LordMarriageProposal (諸侯姻親 PROG-2-11363)');
    const base = { nationId: 'wei', lordId: 'cao-cao', season: 3, candidates: ['xiahou-dun', 'zhang-liao'] };

    suite.test('機率：基礎值；好排場與重信加成；邦交只算正值；上限 maxChance', () => {
        const rules = LORD_MARRIAGE_RULES;
        assert.equals(rules.baseChance, lordMarriageChance([], 0), '無個性無邦交＝基礎值');
        assert.isTrue(lordMarriageChance(['showy'], 0) > lordMarriageChance([], 0), '好排場提高機率');
        assert.isTrue(lordMarriageChance(['trust'], 0) > lordMarriageChance([], 0), '重信提高機率');
        assert.equals(lordMarriageChance([], 0), lordMarriageChance([], -80), '負邦交不降機率');
        assert.isTrue(lordMarriageChance([], 50) > lordMarriageChance([], 0), '正邦交提高機率');
        assert.equals(rules.maxChance, lordMarriageChance(['trust', 'showy'], 100), '超過上限時封頂');
    });

    suite.test('擲骰落空回 null；擲中且有候選才產生事件', () => {
        assert.equals(null, rollLordMarriageProposal({ ...base, traits: [], relation: 0, random: always(0.99) }), '擲骰落空');
        const event = rollLordMarriageProposal({ ...base, traits: [], relation: 0, random: always(0) });
        assert.isTrue(event !== null, '擲中應產生事件');
    });

    suite.test('候選只從名冊取、排除君主自己；名冊為空回 null', () => {
        const event = rollLordMarriageProposal({ ...base, candidates: ['cao-cao', 'xiahou-dun'], traits: [], relation: 0, random: always(0) });
        assert.equals('xiahou-dun', event?.candidateId, '君主不能是候選人');
        assert.equals(null, rollLordMarriageProposal({ ...base, candidates: [], traits: [], relation: 0, random: always(0) }), '名冊空');
    });

    suite.test('同宗候選由 ClanMarriageRule 擋下（同父系祖先）', () => {
        const pedigrees: Record<string, Pedigree> = {
            'cao-cao': { F: 'cao-song' } as unknown as Pedigree,
            'xiahou-dun': { F: 'cao-song' } as unknown as Pedigree,
            'zhang-liao': {} as unknown as Pedigree,
        };
        const lookup = { getPedigree: (uid: string) => pedigrees[uid] ?? ({} as Pedigree) };
        const event = rollLordMarriageProposal({ ...base, traits: [], relation: 0, random: always(0), pedigrees: lookup });
        assert.equals('zhang-liao', event?.candidateId, '同宗的夏侯惇要被擋，只剩張遼');
    });

    suite.test('WorldEvent 結構：kind marriage、involvesPlayer、答應 +10、婉拒 -10', () => {
        const event = rollLordMarriageProposal({ ...base, traits: [], relation: 0, random: always(0) });
        assert.equals('marriage', event?.kind);
        assert.equals(true, event?.involvesPlayer);
        assert.equals(2, event?.choices.length);
        assert.equals('accept', event?.choices[0].id);
        assert.equals('decline', event?.choices[1].id);
        assert.equals(LORD_MARRIAGE_RULES.responseRelation.accept, event?.choices[0].relationDelta);
        assert.equals(LORD_MARRIAGE_RULES.responseRelation.decline, event?.choices[1].relationDelta);
        assert.equals(30, applyMarriageChoice(20, event!, 'accept'), '答應 20+10');
        assert.equals(10, applyMarriageChoice(20, event!, 'decline'), '婉拒 20-10');
        assert.equals(100, applyMarriageChoice(98, event!, 'accept'), '封頂 100');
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
