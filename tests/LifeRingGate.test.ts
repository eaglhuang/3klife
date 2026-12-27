import { TestSuite, assert } from './TestRunner';
import { isRingBlocked, RingGateInput } from '../assets/scripts/ui/life/LifeRingGate';

const FREE: RingGateInput = {
    viewActive: true, onStreet: true, giftOpen: false, marriageOpen: false, encounterBusy: false,
    storyBlocks: false, storyHeld: false, grabbed: false, working: false, escorting: false,
};

export function createLifeRingGateSuite(): TestSuite {
    const suite = new TestSuite('LifeRingGate (生活圈環形選單守門)');
    suite.test('一般大街上的人可以開選單', () => {
        assert.isFalse(isRingBlocked(FREE));
    });
    suite.test('身上有泡泡、走路、互動中的人不擋（輸入結構沒有這些欄位）', () => {
        const keys = Object.keys(FREE);
        for (const k of ['bubble', 'walking', 'interacting', 'chatting']) assert.isFalse(keys.includes(k));
        assert.isFalse(isRingBlocked({ ...FREE }));
    });
    const blockers: Array<[string, Partial<RingGateInput>]> = [
        ['節點隱藏', { viewActive: false }],
        ['不在大街', { onStreet: false }],
        ['送禮面板開著', { giftOpen: true }],
        ['結婚頁開著', { marriageOpen: true }],
        ['路人事件忙碌', { encounterBusy: true }],
        ['劇情要求擋選單', { storyBlocks: true }],
        ['劇情暫停中', { storyHeld: true }],
        ['被拖曳', { grabbed: true }],
        ['打工演出中', { working: true }],
        ['帶路中', { escorting: true }],
    ];
    for (const [name, patch] of blockers) {
        suite.test(`${name} 時擋下`, () => {
            assert.isTrue(isRingBlocked({ ...FREE, ...patch }));
        });
    }
    return suite;
}
