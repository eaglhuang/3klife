/**
 * IntelService.test.ts — 情報購買（PROG-2-11359）
 *
 * 涵蓋：檔位設定驗證、預演與天下大勢引擎同結果且不改輸入、扣款失敗不給情報、
 * 說不準判定固定不洗出新結果、各檔位細節層級、四語系文字查得到。
 */
import { TestSuite, assert } from './TestRunner';
import { setIntelOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { createRivalWorld, type NationState } from '../assets/scripts/core/systems/RivalNations';
import { directWorldStage, loadWorldStageData } from '../assets/scripts/core/systems/WorldStageDirector';
import { EMPTY_WORLD_STAGE_SAVE, type WorldActionKind } from '../assets/scripts/core/systems/WorldStageTypes';
import type { WorldEventInput } from '../assets/scripts/core/systems/RivalWorldEvents';
import {
    buildIntelReport, buyIntel, intelText, isIntelMisread, listIntelTiers, loadIntelPurchase, normalizeIntelPurchase, previewNextSeason,
    type IntelTier,
} from '../assets/scripts/core/systems/IntelService';

const world = createRivalWorld();
const NATIONS: readonly NationState[] = world.nations;
const NAMES: Readonly<Record<string, string>> = Object.fromEntries(NATIONS.map((n) => [n.id, n.id]));

function tierOf(id: string): IntelTier {
    const tier = loadIntelPurchase().tiers.find((t) => t.id === id);
    if (!tier) throw new Error(`缺檔位 ${id}`);
    return tier;
}

function fakeEvent(nationId: string, kind: WorldActionKind, targetNationId?: string): WorldEventInput {
    return { season: 1, kind, source: 'ai', nationId, message: '', ...(targetNationId ? { targetNationId } : {}) } as unknown as WorldEventInput;
}

/** 可重現的 wallet：餘額不足時 spend 回 false 且不扣 */
function fakeWallet(balance: number): { spend(currency: string, amount: number): boolean; calls: number; left: number } {
    const w = {
        left: balance,
        calls: 0,
        spend(_currency: string, amount: number): boolean {
            w.calls++;
            if (w.left < amount) return false;
            w.left -= amount;
            return true;
        },
    };
    return w;
}

export function createIntelServiceSuite(): TestSuite {
    const suite = new TestSuite('IntelService (情報購買 PROG-2-11359)');

    suite.test('檔位設定：三檔、價格與準確度遞增、可讀', () => {
        const p = loadIntelPurchase();
        assert.equals('silver', p.currency);
        assert.equals(3, p.tiers.length);
        for (let i = 1; i < p.tiers.length; i++) {
            assert.isTrue(p.tiers[i].cost > p.tiers[i - 1].cost, '價格遞增');
            assert.isTrue(p.tiers[i].accuracy >= p.tiers[i - 1].accuracy, '準確度不遞減');
        }
        assert.equals(p.tiers.length, listIntelTiers(p).length);
    });

    suite.test('檔位設定：價格不合法或順序錯誤會丟錯', () => {
        let threw = false;
        try {
            normalizeIntelPurchase({ currency: 'silver', tiers: [
                { id: 'a', cost: 200, accuracy: 0.5, presenceAccuracy: 1, detail: 'direction', nameKey: 'intel.tier.rumor' },
                { id: 'b', cost: 100, accuracy: 0.9, presenceAccuracy: 1, detail: 'targets', nameKey: 'intel.tier.scout' },
            ] });
        } catch {
            threw = true;
        }
        assert.isTrue(threw, '價格倒序要丟錯');
    });

    suite.test('預演與天下大勢引擎同結果，且不改輸入', () => {
        const data = loadWorldStageData();
        const before = JSON.stringify({ nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE });
        const preview = previewNextSeason({ nextSeason: 3, nations: NATIONS, nationNames: NAMES, save: EMPTY_WORLD_STAGE_SAVE, data });
        const actual = directWorldStage({ season: 3, nations: NATIONS, nationNames: NAMES, save: EMPTY_WORLD_STAGE_SAVE, data }).events;
        assert.equals(JSON.stringify(actual.map((e) => e.id)), JSON.stringify(preview.map((e) => e.id)));
        assert.equals(before, JSON.stringify({ nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE }));
    });

    suite.test('同季多次預演結果相同（不受呼叫次數影響）', () => {
        const a = previewNextSeason({ nextSeason: 5, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE });
        const b = previewNextSeason({ nextSeason: 5, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE });
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('扣款失敗：不給情報、錢包不變', () => {
        const wallet = fakeWallet(10);
        const r = buyIntel({ nationId: 'wei', tierId: 'rumor', nextSeason: 2, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE, wallet });
        assert.equals('INSUFFICIENT_FUNDS', r.ok ? 'OK' : r.reason);
        assert.equals(10, wallet.left);
    });

    suite.test('扣款成功：只扣一次該檔價格並給報告；未知檔位與勢力不扣款', () => {
        const wallet = fakeWallet(1000);
        const ok = buyIntel({ nationId: 'wei', tierId: 'scout', nextSeason: 2, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE, wallet });
        assert.isTrue(ok.ok, '應成功');
        assert.equals(1000 - tierOf('scout').cost, wallet.left);
        assert.equals(1, wallet.calls);
        const badTier = fakeWallet(1000);
        const r1 = buyIntel({ nationId: 'wei', tierId: 'nope', nextSeason: 2, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE, wallet: badTier });
        assert.equals('UNKNOWN_TIER', r1.ok ? 'OK' : r1.reason);
        const r2 = buyIntel({ nationId: 'player', tierId: 'rumor', nextSeason: 2, nations: NATIONS, save: EMPTY_WORLD_STAGE_SAVE, wallet: badTier });
        assert.equals('UNKNOWN_NATION', r2.ok ? 'OK' : r2.reason);
        assert.equals(0, badTier.calls);
    });

    suite.test('說不準判定固定：同季同國同檔結果相同；準確度 1 永不說不準', () => {
        // 準確度 0 的低檔是 v66 新價（intelOn 開著才有），這裡先開 intelOn 再讀檔位
        setIntelOnForTest(true);
        try {
            const spy = tierOf('spy');
            assert.isFalse(isIntelMisread(4, 'wei', spy));
            const rumor = tierOf('rumor');
            const first = isIntelMisread(4, 'shu', rumor);
            assert.equals(first, isIntelMisread(4, 'shu', rumor));
            let misses = 0;
            for (let s = 0; s < 200; s++) if (isIntelMisread(s, 'wu', rumor)) misses++;
            assert.equals(200, misses, 'rumor 準確度 0 時每季都說不準（v66 新價；intel-purchase.json tiers）');
        } finally { setIntelOnForTest(null); }
    });

    suite.test('說不準時細節全部不給', () => {
        const never: IntelTier = { id: 'x', cost: 1, accuracy: 1, presenceAccuracy: 0, detail: 'targets', nameKey: 'k' };
        const r = buildIntelReport([fakeEvent('wei', 'war', 'player')], 'wei', 9, never);
        assert.isFalse(r.reliable);
        assert.equals('unknown', r.direction);
        assert.isTrue(r.kinds === undefined && r.actions === undefined, '不給細節');
    });

    suite.test('方向：對玩家敵意＞友好＞中立；沒動作為 quiet', () => {
        const exact: IntelTier = { id: 'e', cost: 1, accuracy: 1, presenceAccuracy: 1, detail: 'direction', nameKey: 'k' };
        assert.equals('hostile', buildIntelReport([fakeEvent('wei', 'gift', 'player'), fakeEvent('wei', 'war', 'player')], 'wei', 1, exact).direction);
        assert.equals('friendly', buildIntelReport([fakeEvent('wei', 'gift', 'player')], 'wei', 1, exact).direction);
        assert.equals('neutral', buildIntelReport([fakeEvent('wei', 'trade', 'wu')], 'wei', 1, exact).direction);
        assert.equals('quiet', buildIntelReport([fakeEvent('shu', 'war', 'player')], 'wei', 1, exact).direction);
    });

    suite.test('檔位層級：rumor 只答有動靜；scout 只給方向；spy 給全部對外行動與對象', () => {
        const events = [fakeEvent('wei', 'war', 'player'), fakeEvent('wei', 'trade', 'wu')];
        const rumor = buildIntelReport(events, 'wei', 1, { ...tierOf('rumor'), accuracy: 1 });
        assert.isTrue(rumor.kinds === undefined && rumor.actions === undefined, 'rumor 無細節');
        const scout = buildIntelReport(events, 'wei', 1, { ...tierOf('scout'), accuracy: 1 });
        assert.equals('hostile', scout.direction);
        assert.isTrue(scout.actions === undefined, 'scout 無全部行動');
        const spy = buildIntelReport(events, 'wei', 1, { ...tierOf('spy'), accuracy: 1 });
        assert.equals(2, spy.actions?.length ?? 0);
        assert.equals('wu', spy.actions?.[1].targetNationId);
    });

    suite.test('文字四語系查得到，查不到回 key', () => {
        assert.equals('聽街頭傳言', intelText('intel.tier.rumor', 'zh-TW'));
        assert.equals('听街头传言', intelText('intel.tier.rumor', 'zh-CN'));
        assert.isTrue(intelText('intel.tier.spy', 'en') !== 'intel.tier.spy', 'en 有譯文');
        assert.isTrue(intelText('intel.tier.spy', 'ja') !== 'intel.tier.spy', 'ja 有譯文');
        assert.equals('no.such.key', intelText('no.such.key'));
    });

    return suite;
}
