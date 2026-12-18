/**
 * LifeStorytellerListen — 學堂說書（學府）的聽書規則：技能 id 必須存在於技能目錄，經驗與每季上限為正
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

export function createLifeStorytellerListenSuite(): TestSuite {
    const suite = new TestSuite('LifeStorytellerListen（學堂說書聽書規則）');

    suite.test('學府（edu_academy）有聽書規則，技能指向說書說唱 storytelling', () => {
        const rules = (JSON.parse(fs.readFileSync(path.join(DATA, 'life-storyteller-listen.json'), 'utf8')) as {
            venues: Record<string, { skillId: string; exp: number; perSeasonLimit: number }>;
        }).venues;
        const rule = rules.edu_academy;
        assert.isTrue(!!rule, '缺少 edu_academy 規則');
        assert.equals(rule.skillId, 'storytelling');
        assert.isTrue(rule.exp > 0, 'exp 必須為正');
        assert.isTrue(Number.isInteger(rule.perSeasonLimit) && rule.perSeasonLimit > 0, 'perSeasonLimit 必須為正整數');
    });

    suite.test('規則的技能 id 在技能目錄中存在', () => {
        const catalog = fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8');
        assert.isTrue(catalog.includes('"id": "storytelling"'), '技能目錄缺 storytelling');
    });

    return suite;
}
