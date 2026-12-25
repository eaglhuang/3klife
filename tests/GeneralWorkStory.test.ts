import { TestSuite, assert } from './TestRunner';
import { GENERAL_WORK } from '../assets/scripts/core/life/work/GeneralShift';
import { jobEventOf, seasonWorkStoryLines } from '../assets/scripts/core/life/work/GeneralWorkStory';

const suite = new TestSuite('GeneralWorkStory');

suite.test('27 種工作都抽得到小事件，且同季同日同人固定', () => {
    for (const jobId of Object.keys(GENERAL_WORK.jobs)) {
        const event = jobEventOf(jobId, 'guan-yu', 3, 5);
        assert.isTrue(!!event && event.job === GENERAL_WORK.jobNames[jobId], jobId);
        assert.equals(event?.id, jobEventOf(jobId, 'guan-yu', 3, 5)?.id);
    }
});

suite.test('季末紀事每人一行；在外與名冊外不列', () => {
    const ids = Object.keys(GENERAL_WORK.assignments).slice(0, 3);
    const lines = seasonWorkStoryLines([
        { id: ids[0], name: 'A', away: 'none', age: 30 },
        { id: ids[1], name: 'B', away: 'academy', age: 30 },
        { id: ids[2], name: 'C', away: 'away', age: 30 },
        { id: 'nobody', name: 'D', away: 'none', age: 30 },
    ], 2);
    assert.equals(2, lines.length);
    assert.isTrue(lines[0].indexOf('A') === 0 && lines[1].indexOf('B') === 0);
});

export function createGeneralWorkStorySuite(): TestSuite {
    return suite;
}
