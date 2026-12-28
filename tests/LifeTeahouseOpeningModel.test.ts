import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { FRESH_FIRST_VISIT_HINT } from '../assets/scripts/ui/life/LifeFirstVisitHint';
import { buildTeahouseOpening, finishTeahouseOpening, shouldPlayTeahouseOpening } from '../assets/scripts/ui/life/LifeTeahouseOpeningModel';
import type { TeahouseLinesFile } from '../assets/scripts/ui/life/LifeTeahouseOpeningModel';

const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue', 'lines-1210-teahouse.json'), 'utf8')) as TeahouseLinesFile;

export function createLifeTeahouseOpeningModelSuite(): TestSuite {
    const suite = new TestSuite('LifeTeahouseOpeningModel (PROG-2-11948)');
    suite.test('腳本順序：阿米、店家、茶客，四語系都有字', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const s = buildTeahouseOpening(file, loc, () => 0.3);
            assert.equals('amei,shopkeeper,patron', s.map((l) => l.speaker).join(','));
            assert.isTrue(s.every((l) => l.text.length > 0));
        }
    });
    suite.test('語系缺字退回 zh-TW', () => {
        const s = buildTeahouseOpening(file, 'xx', () => 0);
        assert.equals(3, s.length);
    });
    suite.test('只演一次：新玩家演，播完後標已看過（不再跳首訪提示）', () => {
        assert.isTrue(shouldPlayTeahouseOpening({ ...FRESH_FIRST_VISIT_HINT }));
        const done = finishTeahouseOpening({ ...FRESH_FIRST_VISIT_HINT });
        assert.isTrue(done.seen);
        assert.isFalse(shouldPlayTeahouseOpening(done));
    });
    return suite;
}
