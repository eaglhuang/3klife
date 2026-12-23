/**
 * LifeStoryLordStepIn.test.ts — 主公插手吵架三選一：純邏輯、版面、接線檢查（不載入 Cocos 節點）
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import {
    applyLordChoice, layoutLordChoice, lordAskKey, lordEventOutcome, shouldAskLord, LORD_CHOICE_SEC,
} from '../assets/scripts/ui/life/LifeLordStepIn';
import type { LordChoice } from '../assets/scripts/ui/life/LifeLordStepIn';
import { rectsOverlap, layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import type { Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { LIFE_LORD_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeLordLinesZh';
import type { StoryPlan } from '../assets/scripts/core/life/LifeStoryPlanner';
import { buildThreads } from '../assets/scripts/ui/life/LifeChatModel';
import { LifeHappeningLog } from '../assets/scripts/core/life/LifeHappening';
import { emptyLifeStory, recordLifeStory } from '../assets/scripts/core/life/LifeStorySave';
import { LIFE_STORY_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeStoryLinesZh';

const HOST = 'assets/scripts/ui/life/cocos/LifeStoryHost.ts';
const SCENE = 'assets/scripts/ui/life/cocos/LifeProtoScene.ts';
const read = (f: string): string => fs.readFileSync(f, 'utf8');

function quarrelPlan(): StoryPlan {
    return {
        ruleId: 'quarrel_after_jealous',
        input: {
            kind: 'quarrel', weight: 'small', actorId: 'liu', targetId: 'guan', outcome: 'fail',
            sceneId: 'mkt_street', season: 3, slotSeq: 7, atSec: 100, causeId: null, reason: 'story.jealous', extra: {},
        },
        moveTo: null, targetMoveTo: null,
        affinityActionId: 'life_auto_quarrel',
        moodDelta: { actor: -3, target: -3 },
        lineKeys: { actor: 'life.story.quarrel_after_jealous.actor.1', target: 'life.story.quarrel_after_jealous.target.0' },
    };
}

function inside(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 && r.y + r.h <= h / 2;
}

export function createLifeStoryLordStepInSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryLordStepIn (主公插手吵架三選一)');

    suite.test('同一對、同一季只問一次；順序不分；換季再問', () => {
        const asked: Record<string, boolean> = {};
        assert.isTrue(shouldAskLord(asked, 'liu', 'guan', 3, 'quarrel', true));
        asked[lordAskKey('liu', 'guan', 3)] = true;
        assert.isFalse(shouldAskLord(asked, 'guan', 'liu', 3, 'quarrel', true));
        assert.isTrue(shouldAskLord(asked, 'liu', 'guan', 4, 'quarrel', true));
        assert.isTrue(LORD_CHOICE_SEC === 8);
    });

    suite.test('只問吵架；沒有對象、版面放不下都不問', () => {
        const asked: Record<string, boolean> = {};
        assert.isFalse(shouldAskLord(asked, 'liu', 'guan', 3, 'reconcile', true));
        assert.isFalse(shouldAskLord(asked, 'liu', null, 3, 'quarrel', true));
        assert.isFalse(shouldAskLord(asked, 'liu', 'guan', 3, 'quarrel', false));
    });

    suite.test('三種結果不同：勸架平手不套吵架好感、看戲原樣、搧風點火搞砸', () => {
        const base = quarrelPlan();
        assert.equals(base, applyLordChoice(base, 'watch'));
        const stop = applyLordChoice(base, 'stop');
        assert.equals('even', stop.input.outcome);
        assert.equals(null, stop.affinityActionId);
        assert.equals('life.lord.stop.actor.1', stop.lineKeys.actor);
        assert.equals('life.lord.stop.target.0', stop.lineKeys.target ?? '');
        const fan = applyLordChoice(base, 'fan');
        assert.equals('fail', fan.input.outcome);
        assert.equals('life_auto_quarrel', fan.affinityActionId ?? '');
        assert.equals('life.lord.fan.actor.1', fan.lineKeys.actor);
        // 原物件不被改
        assert.equals('fail', base.input.outcome);
        assert.equals('life.story.quarrel_after_jealous.actor.1', base.lineKeys.actor);
    });

    suite.test('事件結果對照：勸成＝順利、看戲＝平、搧風＝搞砸', () => {
        const pick: LordChoice[] = ['stop', 'watch', 'fan'];
        assert.equals('success', lordEventOutcome(pick[0]));
        assert.equals('even', lordEventOutcome(pick[1]));
        assert.equals('fail', lordEventOutcome(pick[2]));
    });

    suite.test('每個主公台詞鍵都有中文後備（勸架、搧風各 4 句）', () => {
        const keys = ['life.lord.stop.actor.0', 'life.lord.stop.actor.1', 'life.lord.stop.target.0', 'life.lord.stop.target.1',
            'life.lord.fan.actor.0', 'life.lord.fan.actor.1', 'life.lord.fan.target.0', 'life.lord.fan.target.1',
            'life.lord.ask', 'life.lord.choice.stop', 'life.lord.choice.watch', 'life.lord.choice.fan'];
        for (let i = 0; i < keys.length; i++) assert.isTrue(!!LIFE_LORD_LINES_ZH[keys[i]], keys[i]);
    });

    suite.test('三顆按鈕直式、橫式都在畫面內、彼此不重疊、不蓋找人鈕', () => {
        const sizes: Array<[number, number]> = [[390, 844], [844, 390], [320, 568], [568, 320], [1080, 1920]];
        for (let s = 0; s < sizes.length; s++) {
            const [w, h] = sizes[s];
            const find = layoutFindButton(w, h, []);
            const avoid: Rect[] = [{ x: find.x, y: find.y, w: find.w, h: find.h }];
            const lay = layoutLordChoice(w, h, avoid);
            assert.isTrue(lay.fits, `fits ${w}x${h}`);
            assert.isTrue(inside(lay.panel, w, h), `panel inside ${w}x${h}`);
            assert.lengthEquals(3, lay.buttons, `buttons ${w}x${h}`);
            for (let i = 0; i < lay.buttons.length; i++) {
                assert.isTrue(inside(lay.buttons[i], w, h), `btn ${i} inside ${w}x${h}`);
                assert.isFalse(rectsOverlap(lay.buttons[i], avoid[0]), `btn ${i} avoids find ${w}x${h}`);
                for (let j = i + 1; j < lay.buttons.length; j++) {
                    assert.isFalse(rectsOverlap(lay.buttons[i], lay.buttons[j]), `btn ${i}/${j} no overlap ${w}x${h}`);
                }
            }
            assert.isFalse(rectsOverlap(lay.panel, avoid[0]), `panel avoids find ${w}x${h}`);
        }
    });

    suite.test('整個畫面都被擋住時 fits＝false（不問、照常演）', () => {
        const lay = layoutLordChoice(390, 844, [{ x: -195, y: -422, w: 390, h: 844 }]);
        assert.isFalse(lay.fits);
    });

    suite.test('接線：host 記 lord_step_in、留 TODO lordDeeds、不另存；場景給版面與除錯入口', () => {
        const h = read(HOST);
        assert.contains(h, "kind: 'lord_step_in'");
        assert.contains(h, '// TODO lordDeeds 呼叫點');
        assert.notContains(h, 'lordDeeds(');
        const s = read(SCENE);
        assert.contains(s, 'lordLayer: () => this.lordLayer()');
        assert.contains(s, 'public debugStoryPair(kind: \'quarrel\' | \'reconcile\')');
        assert.contains(s, 'public debugLordPick(');
    });

    suite.test('三選一在下半部、不蓋上方列；字高至少按鈕高三成；兩側有頭像與名字', () => {
        const sizes: Array<[number, number]> = [[390, 844], [844, 390], [960, 640], [1280, 960]];
        sizes.forEach(([w, h]) => {
            const lay = layoutLordChoice(w, h, []);
            assert.isTrue(lay.fits, `fits ${w}x${h}`);
            assert.isTrue(lay.panel.y + lay.panel.h <= h * 0.1, `下半部 ${w}x${h}`);
            assert.isTrue(lay.font >= lay.buttons[0].h * 0.3 - 0.001, `字級 ${w}x${h}`);
            assert.lengthEquals(2, lay.avatars, 'avatars');
            lay.avatars.concat(lay.names, [lay.title]).forEach((r) => {
                assert.isTrue(inside(r, w, h), `inside ${w}x${h}`);
                lay.buttons.forEach((b) => assert.isFalse(rectsOverlap(b, r), `不蓋按鈕 ${w}x${h}`));
            });
        });
    });

    suite.test('真實吵架／和好規則結算後，來信頁兩人都收得到信', () => {
        ['quarrel_after_jealous', 'reconcile_after_quarrel'].forEach((ruleId) => {
            const kind = ruleId.indexOf('quarrel_after') === 0 ? 'quarrel' : 'reconcile';
            const ev = new LifeHappeningLog().emit({ ...quarrelPlan().input, kind, extra: { rule: ruleId } });
            const story = recordLifeStory(emptyLifeStory(), ev);
            const threads = buildThreads(
                { story: () => story, live: () => [], requests: () => [] },
                { has: (k) => !!LIFE_STORY_LINES_ZH[k], line: (k) => LIFE_STORY_LINES_ZH[k] ?? '' },
            );
            assert.lengthEquals(2, threads, ruleId);
            assert.isTrue(threads[0].bubbles.length > 0, ruleId);
        });
    });

    suite.test('主公版台詞泡泡有字、吵架時收教學條', () => {
        assert.contains(read(HOST), 'LIFE_STORY_LINES_ZH[key] ?? LIFE_LORD_LINES_ZH[key]');
        assert.contains(read(SCENE), 'this.story?.isDrama()');
    });

    return suite;
}
