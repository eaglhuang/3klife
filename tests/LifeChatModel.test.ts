/** LifeChatModel.test.ts — 讀信畫面：句子對應、分串、未讀、排版不出界 */
import {
    buildThreads, chatWindowStart, layoutLifeChat, lineForEvent, LETTER_GIFT_PERSONAL, LETTER_GIFT_SILVER, LifeChatReadMemory, LifeLetterReplies,
    planLetterGift, type LifeChatLines, type LifeChatSource,
} from '../assets/scripts/ui/life/LifeChatModel';
import { ECONOMY_SAVE_DEFAULT, type EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { buttonFontSize } from '../assets/scripts/ui/life/LifeButtonFont';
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
        // 每件兩人事雙方各一句，兩人的串裡都有；大事 marry 沒句子，略過
        list.forEach((t) => assert.isTrue(t.bubbles.map((b) => b.season).join() === '1,1,2,2'));
    });

    suite.test('兩人事：雙方台詞都在兩人的串裡，行動者先說，各自標明說話的人', () => {
        const list = buildThreads(source(), LINES);
        const gy = list.find((t) => t.generalId === 'guan-yu')!;
        const zf = list.find((t) => t.generalId === 'zhang-fei')!;
        // 第 1 季：actorIsFirst=false，行動者是 zhang-fei
        [gy, zf].forEach((t) => {
            const first = t.bubbles.filter((b) => b.season === 1);
            assert.isTrue(first.map((b) => b.speakerId).join() === 'zhang-fei,guan-yu');
            assert.isTrue(first.every((b) => b.otherId === (t.generalId === 'guan-yu' ? 'zhang-fei' : 'guan-yu')));
            const n = [0, 1].find((k) => first[0].text === zh(`life.story.quarrel_after_jealous.actor.${k}`));
            assert.isTrue(n !== undefined, 'actor line');
            assert.isTrue(first[1].text === zh(`life.story.quarrel_after_jealous.target.${n}`), 'target line matches');
        });
    });

    suite.test('看過就沒紅點', () => {
        const memory = new LifeChatReadMemory();
        const t = buildThreads(source(), LINES)[0];
        assert.isTrue(memory.unread(t) === t.bubbles.length);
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

export function createLifeLetterGiftSuite(): TestSuite {
    const suite = new TestSuite('LifeLetterGift');
    const econ = (gold: number): EconomySaveSlice => ({
        ...ECONOMY_SAVE_DEFAULT,
        treasury: { gold, grain: 0 },
        personalGold: { 'guan-yu': 5 },
    });

    suite.test('送點錢：花家族銀兩、私房錢照舊 +20、府庫不動；銀兩不足一毛不扣', () => {
        assert.equals(20, LETTER_GIFT_SILVER);
        assert.equals(20, LETTER_GIFT_PERSONAL);
        const plan = (e: EconomySaveSlice | null, id: string, silver: number) => planLetterGift(e, id, LETTER_GIFT_SILVER, LETTER_GIFT_PERSONAL, silver);
        const ok = plan(econ(100), 'guan-yu', 20);
        assert.isTrue(ok.ok === true);
        if (ok.ok) {
            assert.equals(100, ok.economy.treasury.gold);
            assert.equals(5 + LETTER_GIFT_PERSONAL, ok.economy.personalGold['guan-yu']);
        }
        const low = plan(econ(100), 'guan-yu', 19);
        assert.isTrue(low.ok === false && low.reason === 'insufficient-silver');
        assert.isTrue(plan(null, 'guan-yu', 100).ok === false);
        assert.isTrue(plan(econ(100), '', 100).ok === false);
    });

    suite.test('同一封只能回一次：回覆狀態記下後就不再出鈕', () => {
        const replies = new LifeLetterReplies();
        assert.isTrue(replies.get('a#x#1') === null);
        replies.mark('a#x#1', 'gift');
        assert.isTrue(replies.get('a#x#1') === 'gift');
        assert.isTrue(replies.get('a#x#2') === null);
    });

    suite.test('回覆鈕字高不低於按鈕高三成', () => {
        const h = 2.8 * 17;
        assert.isTrue(buttonFontSize(h, 17) >= h * 0.3);
    });

    return suite;
}
