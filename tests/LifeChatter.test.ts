/**
 * LifeChatter.test.ts — 打工／練習後冒一句場景台詞的挑句與節奏。
 */
import { TestSuite, assert } from './TestRunner';
import { CHATTER_LINE_SEC, CHATTER_PENDING_SEC, LifeChatter, sceneLineText, type LifeChatterHost } from '../assets/scripts/core/life/LifeChatter';

function fake(): { host: LifeChatterHost; said: string[]; state: { clear: boolean; scene: string; hushed: number; tap: (() => void) | null } } {
    const said: string[] = [];
    const state = { clear: true, scene: 'mkt_smithy', hushed: 0, tap: null as (() => void) | null };
    const host: LifeChatterHost = {
        sceneId: () => state.scene,
        clear: () => state.clear,
        speakerOf: (id) => (id === 'away' ? null : id),
        lineOf: (id) => `line:${id}`,
        say: (_id, text, _sec, onTap) => { said.push(text); state.tap = onTap; return true; },
        hush: () => { state.hushed++; },
    };
    return { host, said, state };
}

export function createLifeChatterSuite(): TestSuite {
    const suite = new TestSuite('LifeChatter');
    const input = { sceneId: 'mkt_smithy', personality: 'Brave' as const, skillLevels: {} };

    suite.test('有譯文回文字；沒譯文或場景沒台詞回 null', () => {
        assert.equals('ok', sceneLineText(input, () => 'ok', () => 0)!);
        assert.equals(null, sceneLineText(input, (k) => k, () => 0));
        assert.equals(null, sceneLineText({ ...input, sceneId: 'nowhere' }, () => 'ok', () => 0));
    });

    suite.test('畫面被佔住先等，空下來才說一次', () => {
        const f = fake();
        const c = new LifeChatter(f.host);
        f.state.clear = false;
        c.queue('a', 'mkt_smithy');
        c.tick(1);
        assert.equals(0, f.said.length);
        f.state.clear = true;
        c.tick(1);
        assert.equals(1, f.said.length);
        assert.isTrue(c.busy);
        c.tick(CHATTER_LINE_SEC + 1);
        assert.isFalse(c.busy);
        c.tick(1);
        assert.equals(1, f.said.length);
    });

    suite.test('說到一半被佔住就收掉；點泡泡跳過', () => {
        const f = fake();
        const c = new LifeChatter(f.host);
        c.queue('a', 'mkt_smithy');
        c.tick(0.1);
        f.state.clear = false;
        c.tick(0.1);
        assert.isFalse(c.busy);
        f.state.clear = true;
        c.queue('b', 'mkt_smithy');
        c.tick(0.1);
        f.state.tap!();
        assert.isFalse(c.busy);
    });

    suite.test('換場景、逾時、人不在畫面：不說', () => {
        const f = fake();
        const c = new LifeChatter(f.host);
        c.queue('a', 'mkt_tavern');
        c.tick(0.1);
        f.state.clear = false;
        c.queue('a', 'mkt_smithy');
        c.tick(CHATTER_PENDING_SEC + 1);
        f.state.clear = true;
        c.tick(0.1);
        c.queue('away', 'mkt_smithy');
        c.tick(0.1);
        assert.equals(0, f.said.length);
    });

    return suite;
}
