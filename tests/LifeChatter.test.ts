/**
 * LifeChatter.test.ts — 打工／練習後冒一句場景台詞的挑句與節奏。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    CHATTER_LINE_MAX_SEC, CHATTER_LINE_SEC, CHATTER_PENDING_SEC, LifeChatter, PAIR_FIRST_SEC, PAIR_GAP_SEC, chatterLineSeconds,
    pickPairLines, sceneLineText, unwrapPairFile, type ChatterLine, type LifeChatterHost,
} from '../assets/scripts/core/life/LifeChatter';
import { PairDialogueService } from '../assets/scripts/core/dialogue/PairDialogueService';

function fake(): { host: LifeChatterHost; said: string[]; state: { clear: boolean; scene: string; hushed: number; tap: (() => void) | null; pair: ChatterLine[] | null } } {
    const said: string[] = [];
    const state = { clear: true, scene: 'mkt_smithy', hushed: 0, tap: null as (() => void) | null, pair: null as ChatterLine[] | null };
    const host: LifeChatterHost = {
        sceneId: () => state.scene,
        clear: () => state.clear,
        speakerOf: (id) => (id === 'away' ? null : id),
        lineOf: (id) => `line:${id}`,
        say: (_id, text, _sec, onTap) => { said.push(text); state.tap = onTap; return true; },
        hush: () => { state.hushed++; },
        pairReady: () => state.pair !== null,
        pairLines: () => state.pair,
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

    suite.test('兩人閒聊：等一會、一句一句輪流、隔久一點才有下一段', () => {
        const f = fake();
        const c = new LifeChatter(f.host);
        f.state.pair = [{ actorId: 'a', text: 'A' }, { actorId: 'b', text: 'B' }];
        c.tick(PAIR_FIRST_SEC - 1);
        assert.equals(0, f.said.length);
        c.tick(2);
        assert.equals('A', f.said.join());
        c.tick(CHATTER_LINE_SEC + 0.1);
        assert.equals('A,B', f.said.join());
        c.tick(CHATTER_LINE_SEC + 0.1);
        assert.isFalse(c.busy);
        c.tick(PAIR_GAP_SEC - 1);
        assert.equals(2, f.said.length);
        c.tick(2);
        assert.equals(3, f.said.length);
        f.state.tap!();
        c.tick(1);
        assert.equals(3, f.said.length, '點掉後整段不再接下一句');
    });

    suite.test('長句多停但有上限', () => {
        assert.equals(CHATTER_LINE_SEC, chatterLineSeconds('短'));
        assert.equals(CHATTER_LINE_MAX_SEC, chatterLineSeconds('x'.repeat(500)));
    });

    suite.test('真實語系檔拆掉外層後挑得到一來一往；說話順序依資料', () => {
        const file = path.join(__dirname, '..', 'assets', 'resources', 'data', 'pair-dialogues', 'zh-TW.json');
        const data = unwrapPairFile(JSON.parse(fs.readFileSync(file, 'utf8'))) as Record<string, unknown>;
        assert.isTrue(!!data['cao-cao__cao-pi'], '取到內層');
        const svc = new PairDialogueService({ isAdult: () => true, loader: { load: async () => data, release: () => undefined }, locale: () => 'zh-TW', random: () => 0 });
        const people = [{ actorId: 'pi', realId: 'cao-pi' }, { actorId: 'cao', realId: 'cao-cao' }, { actorId: 'x', realId: 'nobody' }];
        return svc.ensure().then(() => {
            const got = pickPairLines(people, svc, () => 0, null)!;
            assert.equals('cao,pi', got.lines.map((l) => l.actorId).join());
            assert.isTrue(got.lines.every((l) => l.text.length > 0));
            assert.equals(null, pickPairLines([people[2], people[0]], svc, () => 0, null));
        });
    });

    return suite;
}
