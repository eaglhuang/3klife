/**
 * GeneralDialogueAddress.test.ts — 日常、大廳、人生情境的讀取位址（PM 派工 12/17 1500）
 */
import { assert, TestSuite } from './TestRunner';
import { GeneralLineService, generalLineAddress } from '../assets/scripts/core/dialogue/GeneralLineService';

export function createGeneralDialogueAddressSuite(): TestSuite {
    const suite = new TestSuite('GeneralDialogueAddress（日常／大廳／人生情境讀取位址）');
    suite.test('日常與大廳同資料夾、不同鍵；人生情境另一資料夾', () => {
        assert.equals(generalLineAddress('daily', 'greet').dir, 'data/daily-lobby-1217', 'daily 夾');
        assert.equals(generalLineAddress('lobby', 'recruit').dir, 'data/daily-lobby-1217', 'lobby 夾');
        assert.equals(generalLineAddress('daily', 'greet').keys.join('.'), 'daily.greet', 'daily 鍵');
        assert.equals(generalLineAddress('lobby', 'gift_like').keys.join('.'), 'lobby.gift_like', 'lobby 鍵');
        assert.equals(generalLineAddress('events', 'injured').dir, 'data/events-1217', 'events 夾');
        assert.equals(generalLineAddress('events', 'injured').keys.join('.'), 'events.injured', 'events 鍵');
    });
    suite.test('依位址讀到句子（三類各一）', () => {
        const svc = new GeneralLineService({ locale: () => 'zh-TW', random: () => 0 });
        svc.setFile('data/daily-lobby-1217', 'g1', { generalId: 'g1', daily: { greet: ['早'] }, lobby: { recruit: ['來吧'] } });
        svc.setFile('data/events-1217', 'g1', { generalId: 'g1', events: { injured: ['痛'] } });
        const pick = (c: 'daily' | 'lobby' | 'events', k: string) => { const a = generalLineAddress(c, k); return svc.line(a.dir, 'g1', a.keys); };
        assert.equals(pick('daily', 'greet') ?? '', '早', 'daily');
        assert.equals(pick('lobby', 'recruit') ?? '', '來吧', 'lobby');
        assert.equals(pick('events', 'injured') ?? '', '痛', 'events');
        assert.isTrue(pick('events', 'married') === null, '沒有的鍵回 null，由呼叫端備援');
    });
    suite.test('讀取位址不在 data/dialogue 底下（避開禁字掃描）', () => {
        for (const c of ['daily', 'lobby', 'events'] as const) {
            const dir = generalLineAddress(c, 'x').dir;
            assert.isTrue(!dir.startsWith('data/dialogue/'), `${c} 夾不可在 data/dialogue 底下：${dir}`);
        }
    });
    return suite;
}
