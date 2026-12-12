import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { parseFamousHorseData } from '../assets/scripts/core/systems/riding/FamousHorseEvents';
import { allHorseFacts, beginHorseQuest, stepHorseQuest } from '../assets/scripts/ui/life/LifeHorseEventModel';

const data = parseFamousHorseData(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'riding', 'famous-horses.json'), 'utf8')));

export function createLifeHorseEventModelSuite(): TestSuite {
    const suite = new TestSuite('LifeHorseEventModel (PROG-2-11944)');
    suite.test('沒有事實就沒有線索，不能直接買名駒', () => {
        assert.equals('none', beginHorseQuest(data, [], 3, new Set()).status);
    });
    suite.test('騎術夠：走完偵察、試煉、收服（roll 0 必收服）', () => {
        let s = beginHorseQuest(data, allHorseFacts(data), 3, new Set());
        assert.equals('running', s.status);
        const n = s.horse!.event.steps.length;
        for (let i = 0; i < n; i++) s = stepHorseQuest(s, () => 0);
        assert.equals('captured', s.status);
    });
    suite.test('已擁有的馬被跳過；全擁有則無線索', () => {
        const owned = new Set(data.horses.map((h) => h.id));
        assert.equals('none', beginHorseQuest(data, allHorseFacts(data), 3, owned).status);
    });
    suite.test('騎術不足：無法開始並帶原因', () => {
        const s = beginHorseQuest(data, allHorseFacts(data), 0, new Set());
        assert.equals('none', s.status);
        assert.equals('rider_tier_too_low', s.reason);
    });
    suite.test('收服失敗連續達保底次數後必收服', () => {
        let s = beginHorseQuest(data, allHorseFacts(data), 3, new Set());
        let progress = { ...s.progress!, failStreak: s.horse!.event.capture.pityEvery };
        s = { ...s, progress, step: s.horse!.event.steps[s.horse!.event.steps.length - 1] };
        s = stepHorseQuest(s, () => 0.999);
        assert.equals('captured', s.status);
    });
    return suite;
}
