/**
 * Y2SpringGifts.test.ts — 第 2 年春季 3 件小事（Y2-SP-01～03）純邏輯測試
 * 鎖住：旗標已寫即不再出、出場人在城才出（替補依序）、孩子年齡門檻、無子版沒有親子、交情與親子上限、
 * 結算走街頭小事同一條路（銀兩不夠整件不生效）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    Y2_SPRING_GIFTS, capSpringGiftEffect, resolveSpringGift, springGiftEffectForSettle, type SpringGiftContext,
} from '../assets/scripts/core/systems/Y2SpringGifts';
import { applyStreetEventOutcome, type StreetEventApplyDeps } from '../assets/scripts/ui/life/LifeStreetEventApply';
import { LifeStreetEventModel, normalizeStreetEventState, STREET_EVENT_SCHEMA } from '../assets/scripts/ui/life/LifeStreetEventModel';
import { springStreetEventPack } from '../assets/scripts/ui/life/LifeSpringStreetEvent';

function ctx(over: Partial<SpringGiftContext> = {}): SpringGiftContext {
    return {
        generalInCity: () => true,
        children: [],
        flagSet: () => false,
        ...over,
    };
}

export function createY2SpringGiftsSuite(): TestSuite {
    const suite = new TestSuite('Y2SpringGifts（第2年春季三件小事）');

    suite.test('三件定義齊全，旗標鍵帶年季', () => {
        assert.equals(3, Y2_SPRING_GIFTS.length);
        for (const d of Y2_SPRING_GIFTS) assert.isTrue(d.flagKey.indexOf('flag_y2_sp_') === 0, d.id);
    });

    suite.test('旗標已寫入就不再出（每件只給一次）', () => {
        const offer = resolveSpringGift('Y2-SP-02', ctx({ flagSet: (k) => k === 'flag_y2_sp_lantern_help' }));
        assert.isTrue(offer === null);
    });

    suite.test('趙雲不在城：依序替補；全無則不出', () => {
        const pick = resolveSpringGift('Y2-SP-01', ctx({ generalInCity: (id) => id === 'guan-yu', fallbackGeneralIds: ['guan-yu'] }));
        assert.equals('guan-yu', pick?.generalId ?? '');
        const none = resolveSpringGift('Y2-SP-01', ctx({ generalInCity: () => false, fallbackGeneralIds: ['guan-yu'] }));
        assert.isTrue(none === null);
    });

    suite.test('孩子未滿 6 歲走無子版：沒有親子效果', () => {
        const offer = resolveSpringGift('Y2-SP-01', ctx({ children: [{ id: 'kid', age: 5 }] }));
        assert.isTrue(offer !== null);
        assert.equals(null, offer!.childId);
        for (const o of offer!.options) assert.isTrue((o.effect.childBond ?? 0) === 0, o.id);
    });

    suite.test('孩子滿 6 歲走有子版：親子依規格（A +3、B +1、C 無）', () => {
        const offer = resolveSpringGift('Y2-SP-01', ctx({ children: [{ id: 'kid', age: 6 }] }));
        assert.equals('kid', offer!.childId ?? '');
        const byId = Object.fromEntries(offer!.options.map((o) => [o.id, o.effect]));
        assert.equals(3, byId.A.childBond ?? 0);
        assert.equals(1, byId.B.childBond ?? 0);
        assert.equals(0, byId.C.childBond ?? 0);
        assert.equals(-80, byId.C.silver ?? 0);
        assert.equals(-20, byId.C.grain ?? 0);
    });

    suite.test('上限：交情不超過 8、親子不超過 3', () => {
        const capped = capSpringGiftEffect({ friendship: 12, childBond: 9, silver: 5 });
        assert.equals(8, capped.friendship ?? 0);
        assert.equals(3, capped.childBond ?? 0);
        assert.equals(5, capped.silver ?? 0);
    });

    suite.test('沒人在場：花燈件交情改銀兩 20（A 為 -40+20），B 照給 40', () => {
        const offer = resolveSpringGift('Y2-SP-02', ctx());
        assert.isTrue(offer !== null && offer.generalId === null && offer.targetId === null);
        assert.equals(-20, offer!.options[0].effect.silver ?? 0);
        assert.isTrue(offer!.options[0].effect.friendship === undefined);
        assert.equals(40, offer!.options[1].effect.silver ?? 0);
    });

    suite.test('交情對象：在場好感最低者；有人在場時交情照給', () => {
        const aff: Record<string, number> = { 'liu-bei': 30, 'guan-yu': 10, 'zhang-fei': 50 };
        const offer = resolveSpringGift('Y2-SP-02', ctx({
            presentGeneralIds: ['liu-bei', 'guan-yu', 'zhang-fei'],
            affinityOf: (id) => aff[id] ?? 0,
        }));
        assert.equals('guan-yu', offer!.targetId ?? '');
        assert.equals(5, offer!.options[0].effect.friendship ?? 0);
        assert.equals(-40, offer!.options[0].effect.silver ?? 0);
    });

    suite.test('SP-03 無子版：交情給在場對象、體力照扣；沒人在場則體力不扣、交情改銀兩', () => {
        const aff = () => 0;
        const with_ = resolveSpringGift('Y2-SP-03', ctx({ presentGeneralIds: ['guan-yu'], affinityOf: aff }));
        const a = with_!.options.find((o) => o.id === 'A')!.effect;
        assert.equals(-10, a.stamina ?? 0);
        assert.equals(4, a.friendship ?? 0);
        const none = resolveSpringGift('Y2-SP-03', ctx());
        const na = none!.options.find((o) => o.id === 'A')!.effect;
        assert.isTrue(na.stamina === undefined);
        assert.equals(20, na.silver ?? 0);
    });

    suite.test('每季最多一件：任一件已給過，其餘春季件都不出', () => {
        const flags = (k: string) => k === 'flag_y2_sp_kite_branch';
        assert.isTrue(resolveSpringGift('Y2-SP-02', ctx({ flagSet: flags })) === null);
        assert.isTrue(resolveSpringGift('Y2-SP-01', ctx({ flagSet: flags })) === null);
    });

    suite.test('SP-01 替補：依傳入順序（武系優先）取第一位在城者', () => {
        const pick = resolveSpringGift('Y2-SP-01', ctx({
            generalInCity: (id) => id === 'ma-chao' || id === 'lu-bu',
            fallbackGeneralIds: ['lu-bu', 'ma-chao'],
        }));
        assert.equals('lu-bu', pick!.generalId ?? '');
        assert.equals('lu-bu', pick!.targetId ?? '');
    });

    suite.test('做完一件 → 存 → 讀 → 不再出現、數值沒掉、沒重複給', async () => {
        const c0 = ctx({ presentGeneralIds: ['guan-yu'], affinityOf: () => 0 });
        const offer = resolveSpringGift('Y2-SP-02', c0)!;
        const pack = springStreetEventPack(offer, '2027-03-05');
        const model = new LifeStreetEventModel(pack.data, pack.state);
        const view = model.drawForDay('2027-03-05');
        assert.equals('Y2-SP-02', view!.eventId);
        assert.equals('guan-yu', view!.generalId);
        const outcome = model.choose('a')!;
        const flags: Record<string, boolean> = {};
        const log: string[] = [];
        const deps: StreetEventApplyDeps = {
            hasGeneral: () => true,
            settle: async (a) => { log.push(`settle:${a.silver}:${a.friendship}`); return { ok: true }; },
            practice: () => undefined,
            save: async () => { log.push('save'); },
        };
        flags[offer.flagKey] = true;
        const r = await applyStreetEventOutcome(outcome, deps);
        assert.isTrue(r.applied);
        assert.equals('settle:-40:5', log[0]);
        // 存 → 讀
        const saved = JSON.parse(JSON.stringify(model.serialize()));
        const loaded = normalizeStreetEventState(saved);
        const again = new LifeStreetEventModel(pack.data, loaded);
        assert.isTrue(again.drawForDay('2027-03-05') === null);
        assert.isTrue(resolveSpringGift('Y2-SP-02', { ...c0, flagSet: (k) => flags[k] === true }) === null);
        assert.equals(STREET_EVENT_SCHEMA, pack.data.schema);
    });

    suite.test('沒人在場的空對象狀態讀回不會被當成壞資料', () => {
        const s = normalizeStreetEventState({ day: '2027-03-05', eventId: 'Y2-SP-03', generalId: '', resolved: false });
        assert.equals('', s.generalId ?? 'x');
        assert.isTrue(s.eventId === 'Y2-SP-03');
    });


    suite.test('結算只帶有值的欄位', () => {
        const out = springGiftEffectForSettle({ silver: -50, childBond: 3 });
        assert.equals(-50, out.silver ?? 0);
        assert.equals(3, out.childBond ?? 0);
        assert.isTrue(out.friendship === undefined);
    });

    suite.test('結算走街頭小事同一路：銀兩不夠整件不生效、親子與體力入帳', async () => {
        const log: string[] = [];
        const deps: StreetEventApplyDeps = {
            hasGeneral: () => true,
            settle: async (a) => { log.push(`settle:${a.silver}:${a.friendship}`); return { ok: a.silver >= -10 }; },
            practice: () => ({ ok: true }),
            save: async () => { log.push('save'); },
            childBond: (n) => { log.push(`bond:${n}`); return n; },
            stamina: (_id, n) => { log.push(`stamina:${n}`); return n; },
        };
        const poor = await applyStreetEventOutcome({ eventId: 'Y2-SP-01', generalId: 'zhao-yun', replyKey: '', effect: { silver: -50, stamina: -10, friendship: 6, childBond: 3 } }, deps);
        assert.isFalse(poor.applied);
        assert.equals(0, log.filter((l) => l.startsWith('bond') || l.startsWith('stamina')).length);
        log.length = 0;
        const ok = await applyStreetEventOutcome({ eventId: 'Y2-SP-01', generalId: 'zhao-yun', replyKey: '', effect: { silver: 0, stamina: -10, friendship: 6, childBond: 3 } }, deps);
        assert.isTrue(ok.applied);
        assert.isTrue(log.indexOf('bond:3') >= 0 && log.indexOf('stamina:-10') >= 0 && log.indexOf('save') >= 0);
    });

    return suite;
}
