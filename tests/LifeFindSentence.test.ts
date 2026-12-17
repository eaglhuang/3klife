import { TestSuite, assert } from './TestRunner';
import { findSentence } from '../assets/scripts/ui/life/cocos/LifeFindSentence';
import type { FindResultView } from '../assets/scripts/ui/life/FindPersonResolver';

export function createLifeFindSentenceSuite(): TestSuite {
    const suite = new TestSuite('LifeFindSentence');
    const t = (k: string): string => k;
    const tr = (_k: string, f: string, ...a: string[]): string => a.reduce((s, v, i) => s.replace(`{${i}}`, v), f);
    const base = { generalId: 'a', nameKey: '大喬', level: 0, friendBoost: false, locationTextKey: '', locationArgKeys: [] as string[], questionMark: false, showAvatar: false, jump: null } as unknown as FindResultView;

    suite.test('情報不夠只說在城裡，不寫他或她', () => {
        assert.equals('大喬在城裡，不知道在哪', findSentence(base, t, tr).title);
    });

    suite.test('不確定寫可能，高等級才寫接著去哪', () => {
        const maybe = { ...base, level: 2, questionMark: true, locationArgKeys: ['茶館'] } as FindResultView;
        assert.equals('可能在茶館', findSentence(maybe, t, tr).short);
        const sure = { ...base, level: 5, locationArgKeys: ['茶館'], nextSceneNameKey: '藏書閣' } as FindResultView;
        assert.equals('接著去藏書閣', findSentence(sure, t, tr).sub);
    });
    return suite;
}
