/**
 * OutingStory.test.ts — 出巡「這趟的故事」總結頁的純邏輯（路線→每段一句→最大收穫）。
 *
 * 鎖住：沒有路線回 null（自動撤退就跳過總結頁）；每站一句、站數一致；成敗與站別挑對翻譯鍵；
 * 翻譯鍵一律經 resolve；最大收穫盲盒優先、撤退民心七成；佔位替換不留 {n}。
 */
import { TestSuite, assert } from './TestRunner';
import { buildOutingStory, fillTemplate, harvestOf, storyLineKey, type OutingRouteStop } from '../assets/scripts/core/outing/OutingStory';

const identity = (_key: string | undefined, zh: string): string => zh;

function stop(kind: OutingRouteStop['kind'], success: boolean, title: string, titleKey?: string): OutingRouteStop {
    return { stageIndex: 0, kind, place: '洛陽', title, success, ...(titleKey ? { titleKey } : {}) };
}

export function createOutingStorySuite(): TestSuite {
    const suite = new TestSuite('OutingStory (出巡總結頁純邏輯)');

    suite.test('沒有路線回 null（自動撤退結算跳過總結頁）', () => {
        assert.equals(null, buildOutingStory([], { kind: 'none' }, true, identity));
    });

    suite.test('每站一個節點、一句話，站數一致', () => {
        const stops = [stop('arrive', true, '洛陽'), stop('progress', false, '夜市'), stop('closing', true, '收尾')];
        const v = buildOutingStory(stops, { kind: 'none' }, false, identity);
        assert.lengthEquals(3, v!.nodes);
        assert.lengthEquals(3, v!.lines);
        assert.equals(true, v!.nodes[0].success);
        assert.equals(false, v!.nodes[1].success);
    });

    suite.test('翻譯鍵依站別與成敗挑選', () => {
        const seen: string[] = [];
        const resolve = (key: string | undefined, zh: string): string => { if (key) seen.push(key); return zh; };
        buildOutingStory([stop('arrive', false, '洛陽'), stop('progress', true, '夜市', 'ui.outing.region.x'), stop('closing', true, '收尾')],
            { kind: 'none' }, false, resolve);
        assert.isTrue(seen.indexOf(storyLineKey('arrive', false)) >= 0, '抵達失敗鍵');
        assert.isTrue(seen.indexOf(storyLineKey('progress', true)) >= 0, '途中成功鍵');
        assert.isTrue(seen.indexOf(storyLineKey('closing', true)) >= 0, '收尾成功鍵');
        assert.isTrue(seen.indexOf('ui.outing.region.x') >= 0, '事件標題的翻譯鍵也要經 resolve');
        assert.equals('ui.outing.story.seg.arrive.lose', storyLineKey('arrive', false));
    });

    suite.test('抵達站寫地名、途中站寫事件標題，句子裡沒有殘留佔位', () => {
        const v = buildOutingStory([stop('arrive', true, '洛陽'), stop('progress', false, '夜市')], { kind: 'none' }, false, identity);
        assert.contains(v!.lines[0], '洛陽');
        assert.contains(v!.lines[1], '夜市');
        v!.lines.forEach((l) => assert.isFalse(/\{\d\}/.test(l), '不該留 {n}'));
    });

    suite.test('翻譯結果走 resolve（切語言後重組就會換字）', () => {
        const resolve = (key: string | undefined, zh: string): string => (key ? `[${key}]` : zh);
        const v = buildOutingStory([stop('progress', true, '夜市', 'ui.outing.region.x')], { kind: 'none' }, false, resolve);
        assert.contains(v!.lines[0], '[ui.outing.story.seg.progress.win]');
        assert.contains(v!.nodes[0].text, '[ui.outing.region.x]');
    });

    suite.test('最大收穫：盲盒優先；有民心寫民心；都沒有寫沒有', () => {
        const base = { wins: 3, stages: 3, rewardMult: 1.5, perfect: true, retreated: false };
        assert.equals('box', harvestOf(base, '金盒').kind);
        const morale = harvestOf({ ...base, perfect: false, wins: 2 }, null);
        assert.equals('morale', morale.kind);
        const none = harvestOf({ wins: 0, stages: 2, rewardMult: 1, perfect: false, retreated: false }, null);
        assert.equals('none', none.kind);
        const v = buildOutingStory([stop('arrive', true, '洛陽')], none, false, identity);
        assert.contains(v!.harvest, '沒有特別的收穫');
    });

    suite.test('撤退的民心收穫只留七成（與寫回同一條規則）', () => {
        const full = harvestOf({ wins: 3, stages: 3, rewardMult: 1.5, perfect: true, retreated: false }, null);
        const back = harvestOf({ wins: 3, stages: 3, rewardMult: 1.5, perfect: true, retreated: true }, null);
        assert.equals(4, full.kind === 'morale' ? full.amount : -1);
        assert.equals(3, back.kind === 'morale' ? back.amount : -1);
    });

    suite.test('盲盒收穫把盒子名填進句子；撤退旗標原樣帶出', () => {
        const v = buildOutingStory([stop('closing', true, '收尾')], { kind: 'box', boxName: '金盒' }, true, identity);
        assert.contains(v!.harvest, '金盒');
        assert.equals(true, v!.retreated);
    });

    suite.test('fillTemplate 只做佔位替換', () => {
        assert.equals('抵達洛陽，第2段', fillTemplate('抵達{0}，第{1}段', ['洛陽', 2]));
        assert.equals('x{9}', fillTemplate('x{9}', ['a']));
    });

    return suite;
}
