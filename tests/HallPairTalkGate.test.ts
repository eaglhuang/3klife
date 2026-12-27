// @spec-source → 大廳舞台互聊：上方開著面板、開場中不說（PROG-2-11395）
import * as fs from 'fs';
import * as path from 'path';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

function makeCrowd(): { crowd: any; asked: string[]; pending: Array<() => void> } {
    const { HallStageCrowd } = require('../assets/scripts/ui/components/HallStageCrowd');
    const asked: string[] = [];
    const pending: Array<() => void> = [];
    const crowd: any = new HallStageCrowd();
    crowd.talkAnchorOf = (id: string) => { asked.push(id); return { isValid: true, parent: { getComponent: () => true, parent: null }, getComponent: () => null }; };
    crowd.scheduleOnce = (fn: () => void) => pending.push(fn);
    return { crowd, asked, pending };
}

export function createHallPairTalkGateSuite(): TestSuite {
    const suite = new TestSuite('HallPairTalkGate (舞台互聊讓路)');

    suite.test('不適合開口時：不說、不找頭像、不排回話', () => {
        const { crowd, asked, pending } = makeCrowd();
        crowd.canPairTalk = () => false;
        assert.isFalse(crowd._startPairTalk('cao-cao', 'guo-jia', 2.5));
        assert.equals(0, asked.length);
        assert.equals(0, pending.length);
    });

    suite.test('第一句說出後才開面板：回話不出來', () => {
        const { crowd, asked, pending } = makeCrowd();
        const real = services().dialogue;
        const pick = { first: 'cao-cao', second: 'guo-jia', text: '甲', reply: '乙', relation: '同僚', lineId: 'x' };
        Object.defineProperty(services(), 'dialogue', { value: { pairDialogueSource: () => ({ ensure: async () => true, pick: () => pick }) }, configurable: true });
        try {
            let open = true;
            crowd.canPairTalk = () => open;
            assert.isTrue(crowd._startPairTalk('cao-cao', 'guo-jia', 2.5));
            open = false;
            pending.forEach((fn) => fn());
            assert.equals('cao-cao', asked.join('|'), '回話時不該再找乙的頭像');
        } finally {
            Object.defineProperty(services(), 'dialogue', { value: real, configurable: true });
        }
    });

    suite.test('大廳接線：舞台互聊用跟單人開口同一個條件', () => {
        assert.isTrue(/canPairTalk: \(\) => this\._canLobbyTalk\(\)/.test(read('assets/scripts/ui/scenes/LobbyScene.ts')));
        assert.isTrue(/crowd\.canPairTalk = input\.canPairTalk \?\? null/.test(read('assets/scripts/ui/core/LobbyHallScreenBinder.ts')));
    });

    return suite;
}
