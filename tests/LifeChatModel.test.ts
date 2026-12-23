/** LifeChatModel.test.ts — 讀信畫面：句子對應、分串、未讀、排版不出界 */
import {
    buildThreads, chatWindowStart, layoutLifeChat, lineForEvent, LifeChatReadMemory, type LifeChatLines, type LifeChatSource,
} from '../assets/scripts/ui/life/LifeChatModel';
import { layoutFindButton, rectsOverlap } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { LIFE_STORY_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeStoryLinesZh';
import { LIFE_WHY_FALLBACK_ZH } from '../assets/scripts/ui/life/cocos/LifeWhyFallbackZh';
import { TestSuite, assert } from './TestRunner';

const zh = (k: string): string => LIFE_STORY_LINES_ZH[k] ?? LIFE_WHY_FALLBACK_ZH[k] ?? '';
const LINES: LifeChatLines = { line: zh, has: (k) => !!zh(k) };

function source(): LifeChatSource {
    return {
        story: () => ({
            pairs: { 'guan-yu|zhang-fei': [
                { kind: 'quarrel', outcome: 'fail', season: 1, actorIsFirst: false, ruleId: 'story.jealous' },
                { kind: 'reconcile', outcome: 'success', season: 2, actorIsFirst: true, ruleId: 'story.apology' },
            ] },
            big: [{ kind: 'marry', outcome: 'success', actorId: 'zhao-yun', targetId: null, sceneId: 'mkt_street', season: 2, slotSeq: 1, reason: 'story.none', causeIndex: null, ruleId: 'story.none' }],
        }),
        live: () => [],
        requests: () => [],
    };
}

export function createLifeChatModelSuite(): TestSuite {
    const suite = new TestSuite('LifeChatModel');

    suite.test('存的是原因代號也找得到規則句子；沒句子回空', () => {
        const line = lineForEvent('quarrel', 'story.jealous', 'actor', 's', LINES);
        assert.isTrue(line === zh('life.story.quarrel_after_jealous.actor.0') || line === zh('life.story.quarrel_after_jealous.actor.1'));
        assert.isTrue(lineForEvent('marry', 'story.none', 'actor', 's', LINES) === '');
    });

    suite.test('兩人各一串，新的在下；沒句子的事件不硬湊', () => {
        const list = buildThreads(source(), LINES);
        assert.isTrue(list.map((t) => t.generalId).sort().join() === 'guan-yu,zhang-fei');
        list.forEach((t) => assert.isTrue(t.bubbles.map((b) => b.season).join() === '1,2'));
    });

    suite.test('看過就沒紅點', () => {
        const memory = new LifeChatReadMemory();
        const t = buildThreads(source(), LINES)[0];
        assert.isTrue(memory.unread(t) === 2);
        memory.markRead(t);
        assert.isTrue(memory.unread(buildThreads(source(), LINES)[0]) === 0);
    });

    suite.test('直橫式：不出界、返回在右上、不蓋找人鈕', () => {
        [[390, 844], [844, 390], [720, 1280], [1280, 720], [320, 568]].forEach(([w, h]) => {
            const l = layoutLifeChat(w, h);
            const find = layoutFindButton(w, h);
            [l.back, l.title, l.rail, l.chat, l.actions].forEach((r) => {
                assert.isTrue(r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 + 0.01 && r.y + r.h <= h / 2 + 0.01 && r.h > 0, `${w}x${h}`);
                assert.isTrue(!rectsOverlap(r, find) || r === l.rail, `find ${w}x${h}`);
            });
            assert.isTrue(!rectsOverlap(l.rail, find) && !rectsOverlap(l.back, l.title));
            assert.isTrue(l.back.x + l.back.w > w / 2 - 20 && l.back.y + l.back.h > h / 2 - 20);
        });
    });

    suite.test('泡泡從最新往回裝', () => {
        assert.isTrue(chatWindowStart([10, 10, 10], 3, 25) === 1);
        assert.isTrue(chatWindowStart([10, 50], 2, 20) === 1);
    });

    return suite;
}
