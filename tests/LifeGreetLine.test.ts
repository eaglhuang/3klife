/**
 * LifeGreetLine.test.ts — 大街點人打招呼：心情×好感×近事挑句（純函式）
 *
 * 鎖住：喝醉＞吵架未和好＞好感（熱情／冷淡／普通）的心情順序；
 * 句子順序（心情專屬譯文 → 往事 → 好感段句）；沒有可用句就回 null（呼叫端退回原句）；
 * 不會把 i18n key（life.*）或空字串當成台詞。
 */
import { assert, TestSuite } from './TestRunner';
import { emptyLifeStory, type LifeStoryState } from '../assets/scripts/core/life/LifeStorySave';
import { greetMoodKeyOf, greetMoodOf, greetStoryFlagsOf, pickGreetText, usableGreetText, type GreetLineSources, type GreetMood } from '../assets/scripts/core/life/LifeGreetLine';

function sources(over: Partial<Record<'mood' | 'recall' | 'affinity', string | null>> = {}): GreetLineSources {
    return {
        moodLine: () => (over.mood === undefined ? null : over.mood),
        recallLine: () => (over.recall === undefined ? null : over.recall),
        affinityLine: () => (over.affinity === undefined ? null : over.affinity),
    };
}

export function createLifeGreetLineSuite(): TestSuite {
    const suite = new TestSuite('LifeGreetLine（大街點人打招呼台詞）');

    suite.test('心情：喝醉最優先，其次吵架未和好', () => {
        assert.equals('drunk', greetMoodOf({ friendship: 90, quarrelPending: true, drunk: true }));
        assert.equals('angry', greetMoodOf({ friendship: 90, quarrelPending: true, drunk: false }));
        assert.equals('angry', greetMoodOf({ friendship: -90, quarrelPending: true, drunk: false }));
    });

    suite.test('心情：高好感熱情、低好感冷淡、中間普通（門檻含端點）', () => {
        assert.equals('warm', greetMoodOf({ friendship: 60, quarrelPending: false, drunk: false }));
        assert.equals('warm', greetMoodOf({ friendship: 100, quarrelPending: false, drunk: false }));
        assert.equals('cold', greetMoodOf({ friendship: -20, quarrelPending: false, drunk: false }));
        assert.equals('cold', greetMoodOf({ friendship: -100, quarrelPending: false, drunk: false }));
        assert.equals('neutral', greetMoodOf({ friendship: 59, quarrelPending: false, drunk: false }));
        assert.equals('neutral', greetMoodOf({ friendship: -19, quarrelPending: false, drunk: false }));
    });

    suite.test('心情：好感不是有限數字時視為普通，不亂給熱情或冷淡', () => {
        assert.equals('neutral', greetMoodOf({ friendship: Number.NaN, quarrelPending: false, drunk: false }));
    });

    suite.test('心情專屬 key 只有非普通才有，且是 life.greet_mood.*', () => {
        assert.equals(null, greetMoodKeyOf('neutral'));
        const warm: GreetMood = 'warm';
        assert.equals('life.greet_mood.warm', greetMoodKeyOf(warm) as string);
        assert.equals('life.greet_mood.drunk', greetMoodKeyOf('drunk') as string);
    });

    suite.test('句子：有心情專屬譯文就用它（非普通心情）', () => {
        const out = pickGreetText('warm', sources({ mood: '哎呀，你來啦！', recall: '上次的事', affinity: '你好' }));
        assert.equals('哎呀，你來啦！', out as string);
    });

    suite.test('句子：普通心情不看心情譯文，改用往事句', () => {
        const out = pickGreetText('neutral', sources({ mood: '不該用', recall: '上次那件事', affinity: '你好' }));
        assert.equals('上次那件事', out as string);
    });

    suite.test('句子：沒有心情譯文、沒有往事，就用好感段句', () => {
        const out = pickGreetText('cold', sources({ affinity: '  路過的話就走你的路。  ' }));
        assert.equals('路過的話就走你的路。', out as string);
    });

    suite.test('句子：全部沒有就回 null（呼叫端退回原句，不空泡泡）', () => {
        assert.equals(null, pickGreetText('neutral', sources()));
        assert.equals(null, pickGreetText('angry', sources()));
    });

    suite.test('句子：i18n key、空白字串都不算台詞，會往下退', () => {
        assert.equals(null, usableGreetText('life.greet_mood.warm'));
        assert.equals(null, usableGreetText('   '));
        assert.equals(null, usableGreetText(undefined));
        const out = pickGreetText('warm', sources({ mood: 'life.greet_mood.warm', recall: '  ', affinity: '好久不見' }));
        assert.equals('好久不見', out as string);
    });

    suite.test('存檔旗標：吵架後沒和好（pairs 最近一件是 quarrel）→ quarrelPending', () => {
        const story: LifeStoryState = emptyLifeStory();
        story.pairs['a|b'] = [{ kind: 'quarrel', outcome: 'fail', season: 1, actorIsFirst: true, ruleId: 'r' }];
        assert.isTrue(greetStoryFlagsOf(story, 'a').quarrelPending);
        assert.isTrue(greetStoryFlagsOf(story, 'b').quarrelPending);
        assert.isFalse(greetStoryFlagsOf(story, 'c').quarrelPending, '無關的人不算');
    });

    suite.test('存檔旗標：之後已和好（最近一件是 reconcile）→ 不算吵架未和好', () => {
        const story: LifeStoryState = emptyLifeStory();
        story.pairs['a|b'] = [
            { kind: 'quarrel', outcome: 'fail', season: 1, actorIsFirst: true, ruleId: 'r' },
            { kind: 'reconcile', outcome: 'success', season: 2, actorIsFirst: true, ruleId: 'r' },
        ];
        assert.isFalse(greetStoryFlagsOf(story, 'a').quarrelPending);
    });

    suite.test('存檔旗標：最近大事有該武將喝醉 → drunk；讀不到就全 false', () => {
        const story: LifeStoryState = emptyLifeStory();
        story.big = [{ kind: 'drunk', outcome: 'success', actorId: 'a', targetId: null, sceneId: 's', season: 1, slotSeq: 1, reason: 'x', causeIndex: null, ruleId: 'r' }];
        assert.isTrue(greetStoryFlagsOf(story, 'a').drunk);
        assert.isFalse(greetStoryFlagsOf(story, 'b').drunk);
        const none = greetStoryFlagsOf(null, 'a');
        assert.isFalse(none.quarrelPending);
        assert.isFalse(none.drunk);
    });

    return suite;
}
