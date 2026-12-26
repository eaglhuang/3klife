/**
 * LifeTheaterPlay — 短劇接上 LifeStoryHost：沒翻譯不上場、15 秒內收場、分級、同日同對 1 則。
 * 譯文用假字串注入（正式 i18n 不動）。
 */
import { asAdults } from './AdultFixture';
import { TestSuite, assert } from './TestRunner';
import { LifeStoryHost } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import type { StoryHostActor } from '../assets/scripts/ui/life/cocos/LifeStoryHost';
import {
    affinityActionForTier, normalizeLifeTheaterData, theaterTextKeys, TheaterPerformance, translatedTheaters, type TheaterTier,
} from '../assets/scripts/core/life/LifeTheater';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import { Graphics, Label, Node, Sprite, UITransform } from 'cc';

/** 只補 stub 沒有的方法，回傳還原函式 */
function patchStub(): () => void {
    const added: Array<[Record<string, unknown>, string]> = [];
    const fill = (proto: unknown, name: string, fn: unknown): void => {
        const p = proto as Record<string, unknown>;
        if (typeof p[name] !== 'function') { p[name] = fn; added.push([p, name]); }
    };
    const noop = function (): void { /* no-op */ };
    fill(UITransform.prototype, 'setAnchorPoint', noop);
    fill(Node.prototype, 'addChild', function (this: Node, c: Node): void {
        (this as unknown as { children: Node[] }).children.push(c);
        (c as unknown as { parent: Node }).parent = this;
    });
    fill(Node.prototype, 'setPosition', noop);
    fill(Node.prototype, 'destroy', () => true);
    ['clear', 'moveTo', 'lineTo', 'close', 'stroke', 'circle', 'roundRect', 'ellipse', 'arc', 'fill', 'rect'].forEach((m) => fill(Graphics.prototype, m, noop));
    fill(Label.prototype, 'updateRenderData', noop);
    if (Sprite.prototype) fill(Sprite.prototype, 'setSpriteFrame', noop);
    return (): void => { added.forEach(([p, n]) => { delete p[n]; }); };
}

const raw = (tier: TheaterTier): unknown => ({
    theaters: [{
        id: 'x1', titleKey: 't.title', allusionKey: 't.allusion', sceneId: 'mkt_street', triggerKey: 't.trigger', relation: 'peer',
        headcount: { min: 2, max: 2 }, beatKeys: ['t.b1', 't.b2', 't.b3'],
        endings: ['persuade', 'watch', 'fan'].map((id) => ({ id, textKey: `t.end.${id}`, affinityTier: tier })),
    }],
});

function run(tier: TheaterTier, translate: (key: string) => string, watching: () => boolean = () => true): {
    actions: string[]; records: LifeHappening[]; host: LifeStoryHost; sec(): number; fire(): boolean;
} {
    const actions: string[] = [];
    const records: LifeHappening[] = [];
    const actors: StoryHostActor[] = ['1', '2'].map((n) => ({
        lifeId: 'L' + n, realId: 'G' + n, sceneId: 'mkt_street', root: new Node('r' + n), busy: false, arrived: true,
        rawPersonality: 'Loyal', mood: 0, needs: { hunger: 50, sleep: 50, fun: 50, social: 50 },
    }));
    // stub 的 Node 沒有 isValid；真的 cc Node 本來就有
    actors.forEach((a) => Object.defineProperty(a.root, 'isValid', { value: true }));
    const host = new LifeStoryHost({
        tr: (key) => translate(key), actors: () => actors, openScenes: () => ['mkt_street'], watching, interrupted: () => false,
        season: () => 1, slotSeq: () => 3, affinityOf: () => 0, applyFriendship: (id) => { actions.push(id); }, addMood: () => { /* 短劇不動心情 */ },
        walkTo: () => true, bodyH: () => 100, headH: () => 40, rnd: () => 0, theaters: raw(tier), recordStory: (h) => records.push(h),
    });
    let t = 0;
    return {
        actions, records, host, sec: () => t,
        fire: () => {
            if (!host.fireNow('small')) return false;
            while (host.isPerforming() && t < 30) { host.tickStory(0.1); t += 0.1; }
            return true;
        },
    };
}

const fake = (key: string): string => (key.indexOf('t.') === 0 ? '假譯文' : '');

export function createLifeTheaterPlaySuite(): TestSuite {
    const suite = new TestSuite('LifeTheaterPlay');
    const withStub = (fn: () => void) => (): void => { const restore = patchStub(); try { fn(); } finally { restore(); } };

    suite.test('任何一句沒翻譯就不上場', () => {
        const list = normalizeLifeTheaterData(raw('大升'));
        assert.equals(translatedTheaters(list, () => true).length, 1);
        theaterTextKeys(list[0]).forEach((miss) => assert.equals(translatedTheaters(list, (k) => k !== miss).length, 0, miss));
    });

    suite.test('沒翻譯的劇目：host 不演短劇', withStub(() => {
        const r = run('大升', (k) => (k === 't.b2' ? '' : fake(k)));
        r.host.fireNow('small');
        assert.isFalse(r.host.isDrama());
    }));

    suite.test('15 秒內收場；六級好感對稱；只有大升降記進人生檔案', withStub(() => {
        const want: Array<[TheaterTier, string | null, number]> = [
            ['大升', 'life_auto_reconcile', 1], ['中升', 'life_auto_greet', 0], ['小升', null, 0],
            ['大降', 'life_auto_quarrel', 1], ['中降', 'life_auto_bicker', 0], ['小降', null, 0],
        ];
        want.forEach(([tier, action, records]) => {
            assert.equals(affinityActionForTier(tier), action);
            const r = run(tier, fake);
            assert.isTrue(r.fire(), tier);
            assert.isFalse(r.host.isPerforming(), tier + ' 要收場');
            assert.isTrue(r.sec() <= 15, tier + ' ' + r.sec());
            assert.equals(r.actions.join(), action ?? '', tier);
            assert.equals(r.records.length, records, tier);
        });
    }));

    suite.test('同日同對只演一次', withStub(() => {
        const r = run('大升', fake);
        assert.isTrue(r.fire());
        r.host.fireNow('small');
        assert.isFalse(r.host.isDrama());
    }));

    suite.test('演到一半不在看：超過上限一定收掉，不結算', withStub(() => {
        let looking = true;
        const r = run('大升', fake, () => looking);
        r.host.fireNow('small');
        assert.isTrue(r.host.isDrama(), '先要開演');
        looking = false;
        for (let i = 0; i < 160; i++) r.host.tickStory(0.1);
        assert.isFalse(r.host.isPerforming());
        assert.equals(r.actions.length, 0);
    }));

    suite.test('手動看戲：列得出有戲的場景、點了就演、好感只走一次', withStub(() => {
        const r = run('大升', fake);
        assert.equals(r.host.theaterSpots(true).map((s) => s.sceneId + ':' + s.leadLifeId).join(), 'mkt_street:L1');
        assert.isFalse(r.host.playTheater('mkt_teahouse'), '沒戲的場景');
        assert.isTrue(r.host.playTheater('mkt_street'));
        for (let i = 0; i < 300 && r.host.isPerforming(); i++) r.host.tickStory(0.1);
        assert.equals(r.actions.join(), 'life_auto_reconcile');
        assert.equals(r.host.theaterSpots(true).length, 0, '同日同對演過就沒戲');
        assert.isFalse(r.host.playTheater('mkt_street'));
    }));

    suite.test('問主公沒回答就當看戲；跳過只結算一次', () => {
        const p = new TheaterPerformance(normalizeLifeTheaterData(raw('大升'))[0]);
        assert.equals(p.skip().map((c) => c.type).join(), 'commit,done');
        assert.equals(p.skip().length, 0);
    });

    return asAdults(suite);
}
