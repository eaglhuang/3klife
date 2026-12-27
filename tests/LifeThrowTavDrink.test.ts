/**
 * LifeThrowTavDrink.test.ts — 喝茶事件 tav.drink 一天只出一次（PROG-2-12564 段三 A）
 * 覆蓋：資料欄位 dailyCap＝1；同日第二次不再進池；跨日恢復；帳本存讀後當日計數仍生效。
 */
import { assert, TestSuite } from './TestRunner';
import throwJson from '../assets/resources/data/life-throw-events.json';
import {
    DEFAULT_THROW_CONFIG, LifeThrowLedger, isEligible, resolveThrow, type ThrowConfig, type ThrowDrop,
    type ThrowContext, type ThrowEventDef, type ThrowSubject,
} from '../assets/scripts/core/life/throw/LifeThrow';

const cfg = DEFAULT_THROW_CONFIG;
const drink = (): ThrowEventDef => {
    const e = cfg.events.find(x => x.id === 'tav.drink');
    if (!e) throw new Error('tav.drink missing');
    return e;
};
const subject: ThrowSubject = { id: 'hero_a', age: 30, gender: 'm', personality: 'Brave' };
const drop: ThrowDrop = { kind: 'place', sceneId: 'mkt_tavern' };
const ctxAt = (dayIndex: number, slotSeq: number): ThrowContext => ({
    slot: 1, slotSeq, dayIndex, seasonIndex: 1, sceneId: 'mkt_tavern',
});

export function createLifeThrowTavDrinkSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowTavDrink 喝茶事件一天一次 (PROG-2-12564 A)');

    suite.test('資料：tav.drink 的 dailyCap 為 1（沿用既有欄位，不另加規則）', () => {
        const raw = (throwJson as unknown as { events: { id: string; dailyCap?: number }[] }).events.find(x => x.id === 'tav.drink');
        assert.equals(1, raw?.dailyCap as number);
        assert.equals(1, drink().dailyCap as number);
    });

    suite.test('同一天：第一次可選，記帳後同日不再可選（事件日計數）', () => {
        const led = new LifeThrowLedger(1, 1);
        assert.isTrue(isEligible(drink(), subject, drop, ctxAt(1, 10), led, cfg), '首次應可選');
        led.record(subject.id, 'place:mkt_tavern', 'tav', drink(), 10, false);
        assert.equals(1, led.eventDay('tav.drink'));
        assert.isFalse(isEligible(drink(), subject, drop, ctxAt(1, 30), led, cfg), '同日第二次不可選');
    });

    suite.test('跨日：隔天計數歸零，可再出一次', () => {
        const led = new LifeThrowLedger(1, 1);
        led.record(subject.id, 'place:mkt_tavern', 'tav', drink(), 10, false);
        led.roll(2, 1);
        assert.equals(0, led.eventDay('tav.drink'));
        assert.isTrue(isEligible(drink(), subject, drop, ctxAt(2, 30), led, cfg), '隔天應可再出');
    });

    suite.test('resolveThrow：同日連丟兩次，第二次不會再抽到 tav.drink', () => {
        const led = new LifeThrowLedger(1, 1);
        const rng = (): number => 0; // 權重與機率取最小值 → 總是挑池中第一個可選事件
        const first = resolveThrow({ subject, drop, ctx: ctxAt(1, 10) }, led, rng, cfg);
        assert.isTrue(first.ok);
        assert.equals('tav.drink', first.event?.id as string);
        const second = resolveThrow({ subject, drop, ctx: ctxAt(1, 40) }, led, rng, cfg);
        assert.isTrue(second.ok);
        assert.isTrue(second.event?.id !== 'tav.drink', `第二次不應再是 tav.drink，實際 ${second.event?.id}`);
    });

    suite.test('存讀：帳本快照還原後，當日計數仍生效；跨日（新一天）則可再出', () => {
        const led = new LifeThrowLedger(1, 1);
        led.record(subject.id, 'place:mkt_tavern', 'tav', drink(), 10, false);
        const copy = new LifeThrowLedger();
        copy.restore(JSON.parse(JSON.stringify(led.snapshot())));
        assert.isFalse(isEligible(drink(), subject, drop, ctxAt(1, 30), copy, cfg));
        copy.roll(2, 1);
        assert.isTrue(isEligible(drink(), subject, drop, ctxAt(2, 30), copy, cfg));
    });

    suite.test('其他事件不受影響：沒有 dailyCap 的事件不進 eventDay 計數', () => {
        const led = new LifeThrowLedger(1, 1);
        const gossip = (cfg as ThrowConfig).events.find(x => x.id === 'tav.gossip') as ThrowEventDef;
        led.record(subject.id, 'place:mkt_tavern', 'tav', gossip, 10, false);
        assert.equals(0, led.eventDay('tav.gossip'));
    });

    return suite;
}
