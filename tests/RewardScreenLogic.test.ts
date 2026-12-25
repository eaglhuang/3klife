/**
 * RewardScreenLogic.test.ts — queue, merge, two taps, art choice, rolling values and the display hold
 */
import { assert, TestSuite } from './TestRunner';
import {
    domesticRewardAmounts, mergeRewardNotices, pickRewardArt, REWARD_NAME, REWARD_SOURCE, REWARD_TEXT, REWARD_TITLE, RewardFlow, RewardHold,
    rewardItems, rewardNotice, rewardSourceText, RewardStage, rewardTitle, rolledAmount, type RewardNotice, workWageNotice,
} from '../assets/scripts/core/reward/RewardScreenLogic';
import { rewardScreenLayout } from '../assets/scripts/ui/core/RewardScreenLayout';
import { rewardGoodsIcon, rewardGoodsName, rewardGoodsValue } from '../assets/scripts/ui/core/RewardGoodsView';

const daily = (): RewardNotice => rewardNotice('daily_supply', { grain: 400, gold: 150 }, [], 'yamen')!;
const season = (): RewardNotice => rewardNotice('season_income', { gold: 50, troops: 20 }, [], 'yamen')!;

export function createRewardScreenLogicSuite(): TestSuite {
    const suite = new TestSuite('RewardScreenLogic (shared reward screen)');

    suite.test('rows keep a fixed order and drop empty amounts; nothing to show means no notice', () => {
        assert.equals('gold:150,grain:400', rewardItems(daily().amounts).map((i) => `${i.res}:${i.amount}`).join(','));
        assert.equals(null, rewardNotice('daily_supply', {}));
        assert.equals(null, rewardNotice('season_income', { gold: 0, grain: -5 }));
    });

    suite.test('art: one general, several as a group, otherwise the place', () => {
        assert.equals('general', pickRewardArt(['a', 'a', ''], 'yamen').kind);
        assert.equals('group', pickRewardArt(['a', 'b'], 'town').kind);
        assert.equals('yamen', pickRewardArt([], 'yamen').kind);
        assert.equals('town', pickRewardArt([], 'town').kind);
    });

    suite.test('merging sums amounts and switches to the combined title and source', () => {
        const merged = mergeRewardNotices(daily(), season());
        assert.equals(200, merged.amounts.gold);
        assert.equals(400, merged.amounts.grain);
        assert.equals(20, merged.amounts.troops);
        assert.equals('yamen', merged.art.kind);
        assert.equals(REWARD_TEXT.titleMerged.key, rewardTitle(merged).key);
        assert.equals(REWARD_TEXT.sourceMerged.key, rewardSourceText(merged).key);
        assert.equals(REWARD_TITLE.daily_supply.key, rewardTitle(daily()).key);
        assert.equals(REWARD_SOURCE.daily_supply.key, rewardSourceText(daily()).key);
    });

    suite.test('first tap finishes the animation, second collects, then further taps are ignored', () => {
        const flow = new RewardFlow();
        assert.equals('ignore', flow.tap());
        assert.isTrue(flow.push(daily()));
        assert.equals('finish', flow.tap());
        assert.equals('collect', flow.tap());
        assert.equals('ignore', flow.tap());
        assert.equals(false, flow.collected());
        assert.equals('idle', flow.phase);
    });

    suite.test('an animation that ran out collects on one tap', () => {
        const flow = new RewardFlow();
        flow.push(daily());
        flow.animationDone();
        assert.equals('collect', flow.tap());
    });

    suite.test('arrivals merge while open and queue while numbers are flying', () => {
        const flow = new RewardFlow();
        flow.push(daily());
        flow.push(season());
        assert.equals(200, flow.current!.amounts.gold);
        flow.tap();
        flow.tap();
        assert.equals(false, flow.push(daily()));
        assert.equals(false, flow.push(season()));
        assert.equals(200, flow.current!.amounts.gold);
        assert.isTrue(flow.collected());
        assert.equals('animating', flow.phase);
        assert.equals(200, flow.current!.amounts.gold);
    });

    suite.test('a row note survives notice creation and merging; it is keyed by resource', () => {
        const note = { key: 'toast.daily_jade_streak', zhTW: '連登滿七天　靈玉 +{0}', arg: '225' };
        const streak = rewardNotice('daily_jade', { gems: 225 }, [], 'town', [], { gems: note })!;
        assert.equals('225', streak.notes!.gems!.arg!);
        assert.isTrue(rewardNotice('daily_jade', { gems: 50 })!.notes === undefined);
        const merged = mergeRewardNotices(streak, daily());
        assert.equals(note.key, merged.notes!.gems!.key);
        assert.isTrue(mergeRewardNotices(daily(), streak).notes!.gems !== undefined);
    });

    suite.test('hold shows the old balance and rolls up to the real one without touching it', () => {
        const hold = new RewardHold();
        hold.hold({ gold: 150 });
        hold.hold({ gold: 50 });
        assert.equals(800, hold.shown('gold', 1000));
        let released = 0;
        let last = 800;
        for (const p of [0, 0.3, 0.7, 1]) {
            const done = rolledAmount(200, p);
            hold.release('gold', done - released);
            released = done;
            assert.isTrue(hold.shown('gold', 1000) >= last);
            last = hold.shown('gold', 1000);
        }
        assert.equals(1000, last);
        hold.hold({ gold: 500 });
        assert.equals(0, hold.shown('gold', 100));
        hold.clear();
        assert.equals(100, hold.shown('gold', 100));
    });

    suite.test('morale may be lost: the loss is kept, merged and held; blindbox counts only upward', () => {
        const lost = rewardNotice('outing', { morale: -5, blindbox: -1 })!;
        assert.equals('morale:-5', rewardItems(lost.amounts).map((i) => `${i.res}:${i.amount}`).join(','));
        assert.equals(-8, mergeRewardNotices(lost, rewardNotice('outing', { morale: -3 })!).amounts.morale);
        assert.equals(undefined, mergeRewardNotices(lost, rewardNotice('outing', { morale: 5, blindbox: 1 })!).amounts.morale);
        const hold = new RewardHold();
        hold.hold(lost.amounts);
        assert.equals(55, hold.shown('morale', 50));
        hold.release('morale', -2);
        assert.equals(53, hold.shown('morale', 50));
        hold.release('morale', -3);
        assert.equals(50, hold.shown('morale', 50));
    });

    suite.test('a domestic gain maps to its row; fame and a capped-out gain show nothing', () => {
        assert.equals(7, domesticRewardAmounts('food', 7).grain);
        assert.equals(7, domesticRewardAmounts('cityTroops', 7).troops);
        assert.equals(null, rewardNotice('domestic', domesticRewardAmounts('fame', 7)));
        assert.equals(null, rewardNotice('domestic', domesticRewardAmounts('gold', 0)));
    });

    suite.test('knowledge gets a row; affinity gets one signed row per general and is never held', () => {
        const notice = rewardNotice('festival', { knowledge: 3 }, [], 'town', [{ generalId: 'a', delta: 5, name: 'A' }, { generalId: 'b', delta: -2 }, { generalId: 'c', delta: 0 }])!;
        const rows = (n: RewardNotice) => rewardItems(n.amounts, n.affinity).map((i) => `${i.res === 'affinity' ? i.generalId : i.res}:${i.amount}`).join(',');
        assert.equals('knowledge:3,a:5,b:-2', rows(notice));
        const more = rewardNotice('festival', {}, [], 'town', [{ generalId: 'a', delta: 1 }, { generalId: 'b', delta: 2 }])!;
        assert.equals('knowledge:3,a:6', rows(mergeRewardNotices(notice, more)));
        assert.equals('A', mergeRewardNotices(notice, more).affinity![0].name);
        const hold = new RewardHold();
        hold.hold(notice.amounts);
        assert.equals(7, hold.shown('knowledge', 10));
    });

    suite.test('one reward screen at a time: later owners wait, dead or gone owners are skipped', () => {
        const stage = new RewardStage();
        const opened: string[] = [];
        let aAlive = true;
        const a = { alive: () => aAlive };
        const b = { alive: () => true };
        const c = { alive: () => true };
        stage.take(a, () => opened.push('a'));
        stage.take(b, () => opened.push('b'));
        stage.take(b, () => opened.push('b-again'));
        stage.take(c, () => opened.push('c'));
        assert.equals('a', opened.join(','));
        stage.leave(b);
        stage.leave(a);
        assert.equals('a,c', opened.join(','));
        stage.leave(c);
        stage.take(a, () => opened.push('a'));
        aAlive = false;
        stage.take(b, () => opened.push('b'));
        assert.equals('a,c,a,b', opened.join(','));
    });

    suite.test('打工工錢：只有物品列寫「某某的工錢歸本人」，兩位武將不併列、不動頂欄', () => {
        const a = workWageNotice('zhao-yun', '趙雲', 120)!;
        assert.equals(REWARD_TITLE.work.key, rewardTitle(a).key);
        assert.equals(REWARD_SOURCE.work.key, rewardSourceText(a).key);
        const merged = mergeRewardNotices(a, workWageNotice('guan-yu', '關羽', 80)!);
        const rows = rewardItems(merged.amounts, merged.affinity, merged.items);
        assert.equals(2, rows.length);
        assert.isTrue(rows.every((row) => row.res === 'item'));
        const value = rewardGoodsValue(merged.items![0])!;
        assert.equals(REWARD_TEXT.workWage.key, value.text.key);
        assert.equals('趙雲,120', value.args.join(','));
        assert.equals(null, workWageNotice('zhao-yun', '趙雲', 0));
    });

    suite.test('text keys are unique and every amount keeps its placeholder', () => {
        const all = [...Object.values(REWARD_TEXT), ...Object.values(REWARD_TITLE), ...Object.values(REWARD_SOURCE), ...Object.values(REWARD_NAME)];
        assert.equals(all.length, new Set(all.map((t) => t.key)).size);
        assert.isTrue(REWARD_TEXT.amount.zhTW.includes('{0}'));
    });

    suite.test('goods alone are enough for a screen; they merge and never touch the top bar', () => {
        const a = rewardNotice('festival', {}, [], 'town', [], undefined, [
            { kind: 'skill', nameKey: 's.fire', fromLevel: 1, toLevel: 2 },
            { kind: 'product', nameKey: 'p.bun', count: 2 },
            { kind: 'product', nameKey: 'p.none', count: 0 },
        ])!;
        const b = rewardNotice('festival', { gold: 5 }, [], 'town', [], undefined, [
            { kind: 'product', nameKey: 'p.bun' },
            { kind: 'skill', nameKey: 's.fire', fromLevel: 2, toLevel: 3 },
        ])!;
        const merged = mergeRewardNotices(a, b);
        const rows = rewardItems(merged.amounts, merged.affinity, merged.items);
        assert.equals('gold,item,item', rows.map((row) => row.res).join(','));
        assert.equals('1>3,3', `${merged.items![0].fromLevel}>${merged.items![0].toLevel},${merged.items![1].count}`);
        const hold = new RewardHold();
        hold.hold(a.amounts);
        assert.equals(9, hold.shown('gold', 9));
        assert.equals(null, rewardNotice('festival', {}, [], 'town', [], undefined, []));
    });

    suite.test('practice has its own title', () => {
        assert.equals('ui.reward.title.practice', rewardTitle(rewardNotice('practice', { knowledge: 1 })!).key);
    });

    suite.test('goods rows: level text, count text and a default icon', () => {
        const skill = { kind: 'skill' as const, nameKey: 's.fire', fromLevel: 1, toLevel: 2 };
        assert.equals('1,2', rewardGoodsValue(skill)!.args.join(','));
        assert.equals(null, rewardGoodsValue({ kind: 'skill', nameKey: 's.fire' }));
        assert.equals('1', rewardGoodsValue({ kind: 'product', nameKey: 'p.bun' })!.args[0]);
        assert.equals('generalExp', rewardGoodsIcon(skill).icon);
        assert.equals('chestSmall', rewardGoodsIcon({ kind: 'product', nameKey: 'p', iconKey: 'unknown' }).icon);
        assert.equals('grain', rewardGoodsIcon({ kind: 'product', nameKey: 'p', iconKey: 'grain' }).icon);
        assert.equals('ui/x/spriteFrame', rewardGoodsIcon({ kind: 'product', nameKey: 'p', iconKey: 'ui/x/spriteFrame' }).path);
        assert.equals('物品', rewardGoodsName({ kind: 'product', nameKey: 'p' }).zhTW);
    });

    suite.test('layout stays inside the page in both orientations', () => {
        for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
            for (const n of [1, 3, 5, 10, 16, 30]) {
                const L = rewardScreenLayout(w, h, n);
                assert.equals(n, L.gains.length);
                for (const r of [L.card, L.title, L.art, L.source, L.hint, ...L.gains]) {
                    assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.w <= L.w + 0.5 && r.y + r.h <= L.h + 0.5, `${w}x${h} ${n}`);
                }
            }
        }
    });

    return suite;
}
