// @spec-source → 武將台詞系統（PROG-2-9964）；大廳初見（PROG-2-11371）
/**
 * FirstMeetLobby.test.ts — 大廳第一次看見武將播一次初見台詞：同一武將只顯示一次、已見過不顯示。純邏輯，不依賴 cc。
 */
import { TestSuite, assert } from './TestRunner';
import { seeGeneralFirstMet, type FirstMeetSessionLike } from '../assets/scripts/core/dialogue/FirstMeetLobby';
import type { RecruitLineSource } from '../assets/scripts/core/dialogue/RecruitLineSpeech';

function fakeSession(initial: string[] = []): FirstMeetSessionLike & { marked: string[] } {
    const ids = [...initial];
    const marked: string[] = [];
    return {
        marked,
        get firstMeetGeneralIds() { return ids; },
        async markGeneralFirstMet(id: string) {
            if (ids.includes(id)) return false;
            ids.push(id);
            marked.push(id);
            return true;
        },
    };
}

function fakeSource(lines: Record<string, string>): RecruitLineSource {
    return {
        async ensure() { return true; },
        pick(generalId) {
            const text = lines[generalId];
            return text ? { text, lineId: `recruit:first_meet_protagonist:${generalId}` } : null;
        },
    };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function createFirstMeetLobbySuite(): TestSuite {
    const suite = new TestSuite('FirstMeetLobby (大廳初見台詞 PROG-2-11371)');

    suite.test('同一武將只顯示一次', async () => {
        const session = fakeSession();
        const shown: string[] = [];
        const deps = {
            session,
            source: fakeSource({ cao_cao: '你好。' }),
            show: (text: string) => shown.push(text),
            isAlive: () => true,
        };
        assert.isTrue(seeGeneralFirstMet(deps, 'cao_cao'));
        assert.isFalse(seeGeneralFirstMet(deps, 'cao_cao'));
        await tick();
        assert.isFalse(seeGeneralFirstMet(deps, 'cao_cao'));
        await tick();
        assert.equals('你好。', shown.join('|'));
        assert.equals('cao_cao', session.marked.join(','));
    });

    suite.test('點小人與開詳情共用同一紀錄，只播一次', async () => {
        const session = fakeSession();
        const shown: string[] = [];
        const deps = { session, source: fakeSource({ guan_yu: '雲長。' }), show: (t: string) => shown.push(t), isAlive: () => true };
        assert.isTrue(seeGeneralFirstMet(deps, 'guan_yu'));
        assert.isFalse(seeGeneralFirstMet({ ...deps }, 'guan_yu'));
        await tick();
        assert.equals('雲長。', shown.join('|'));
    });

    suite.test('已在存檔初見名單的武將不顯示', async () => {
        const session = fakeSession(['liu_bei']);
        const shown: string[] = [];
        const deps = { session, source: fakeSource({ liu_bei: '玄德。' }), show: (t: string) => shown.push(t), isAlive: () => true };
        assert.isFalse(seeGeneralFirstMet(deps, 'liu_bei'));
        await tick();
        assert.equals('', shown.join('|'));
    });

    suite.test('場景已銷毀或取不到句子時不顯示', async () => {
        const session = fakeSession();
        const shown: string[] = [];
        const dead = { session, source: fakeSource({ sun_quan: '孫權。' }), show: (t: string) => shown.push(t), isAlive: () => false };
        seeGeneralFirstMet(dead, 'sun_quan');
        await tick();
        const noLine = { session, source: fakeSource({}), show: (t: string) => shown.push(t), isAlive: () => true };
        seeGeneralFirstMet(noLine, 'zhou_yu');
        await tick();
        assert.equals('', shown.join('|'));
    });

    return suite;
}
