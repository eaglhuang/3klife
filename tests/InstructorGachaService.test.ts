/**
 * InstructorGachaService.test.ts — 教官卡抽卡服務（PROG-2-12619）
 * 覆蓋：券足、券不足補靈玉（先確認）、都不足、寫入失敗不扣款、同編號重送、十連跨天井、
 * 同批十連重複卡連續升星、滿星轉碎片、確認後餘額／價格改變、碎片升星未開放與開放、旗標預設關閉。
 */
import { assert, TestSuite } from './TestRunner';
import { cardsInPool, type InstructorCardsFile } from '../assets/scripts/core/gacha/InstructorCardCatalog';
import type { InstructorGachaRules } from '../assets/scripts/core/gacha/InstructorGachaRules';
import {
    InMemoryInstructorGachaStore, InstructorGachaService, getShardUpgradeCosts, DEFAULT_INSTRUCTOR_GACHA_ENABLED,
    type InstructorPullOutcome,
} from '../assets/scripts/core/gacha/InstructorGachaService';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
const DATA = path.resolve(__dirname, '../assets/resources/data');
function readJson<T>(f: string): T { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as T; }

export function createInstructorGachaServiceSuite(): TestSuite {
    const suite = new TestSuite('InstructorGachaService');
    const cards = readJson<InstructorCardsFile>('instructor-cards.json');
    const baseRules = readJson<InstructorGachaRules>('instructor-gacha-rules.json');
    const pool = cardsInPool('instructor', cards);
    const jadePer = baseRules.cost.jadePerPull;
    /** 十連每一抽靈玉（暫定 1350÷10＝135） */
    const tenPer = baseRules.cost.jadeTen / baseRules.pullCount.ten;

    function rulesCopy(): InstructorGachaRules { return JSON.parse(JSON.stringify(baseRules)) as InstructorGachaRules; }
    function make(init: ConstructorParameters<typeof InMemoryInstructorGachaStore>[0], rng: () => number, rules: InstructorGachaRules = baseRules, enabled = true) {
        const store = new InMemoryInstructorGachaStore(init);
        return { store, svc: new InstructorGachaService({ store, rules, pool, rng, enabled, allowLocalJadeSpend: true }) };
    }
    function done(o: InstructorPullOutcome) {
        if (o.status !== 'done') throw new Error(`預期 done，實際 ${o.status}`);
        return o;
    }

    suite.test('旗標預設關閉；未開啟時不動任何東西', () => {
        assert.isFalse(DEFAULT_INSTRUCTOR_GACHA_ENABLED);
        const store = new InMemoryInstructorGachaStore({ tickets: 10 });
        const svc = new InstructorGachaService({ store, rules: baseRules, pool, rng: () => 0.5 });
        assert.equals('disabled', svc.pull({ requestId: 'a', count: 10 }).status);
        assert.equals(10, store.getTickets());
    });

    suite.test('券足：十連只扣券，不碰靈玉，不需確認', () => {
        const { store, svc } = make({ tickets: 10, jade: 500 }, () => 0.99);
        const r = done(svc.pull({ requestId: 'r1', count: 10 })).receipt;
        assert.equals(10, r.cards.length);
        assert.equals(10, r.cost.ticketsUsed);
        assert.equals(0, r.cost.jadeUsed);
        assert.equals(0, store.getTickets());
        assert.equals(500, store.getJade());
    });

    suite.test('券不足補靈玉：先回需要確認（帶明細、未扣款），確認後才扣', () => {
        const { store, svc } = make({ tickets: 4, jade: 6 * tenPer + 7 }, () => 0.99);
        const q = svc.pull({ requestId: 'r2', count: 10 });
        assert.equals('needConfirm', q.status);
        if (q.status !== 'needConfirm') return;
        assert.equals(4, q.breakdown.ticketsUsed);
        assert.equals(6 * tenPer, q.breakdown.jadeUsed);
        assert.isFalse(q.changed);
        assert.equals(4, store.getTickets());
        assert.equals(6 * tenPer + 7, store.getJade());
        assert.equals(0, store.receiptCount());
        const r = done(svc.pull({ requestId: 'r2', count: 10, confirm: { ticketsUsed: 4, jadeUsed: 6 * tenPer } }));
        assert.equals(0, store.getTickets());
        assert.equals(7, store.getJade());
        assert.equals(10, r.receipt.cards.length);
    });

    suite.test('都不足：回 insufficient，不扣任何東西、不留回執', () => {
        const { store, svc } = make({ tickets: 4, jade: 6 * tenPer - 1 }, () => 0.99);
        const o = svc.pull({ requestId: 'r3', count: 10, confirm: { ticketsUsed: 4, jadeUsed: 6 * tenPer } });
        assert.equals('insufficient', o.status);
        if (o.status === 'insufficient') assert.equals(1, o.plan.jadeShortage);
        assert.equals(4, store.getTickets());
        assert.equals(6 * tenPer - 1, store.getJade());
        assert.equals(0, store.receiptCount());
    });

    suite.test('寫入失敗不扣款：餘額、卡片、天井、回執都不變；同編號可重試成功', () => {
        const { store, svc } = make({ tickets: 10, jade: 0, pity: { pullsSinceTop: 3 } }, () => 0);
        store.failNextCommit = true;
        const o = svc.pull({ requestId: 'r4', count: 10 });
        assert.equals('failed', o.status);
        assert.equals(10, store.getTickets());
        assert.equals(0, Object.keys(store.snapshot().owned).length);
        assert.equals(3, store.getPity().pullsSinceTop);
        assert.equals(0, store.receiptCount());
        assert.equals('done', svc.pull({ requestId: 'r4', count: 10 }).status);
        assert.equals(0, store.getTickets());
    });

    suite.test('寫入時餘額已被改動（樂觀鎖）：不寫入、不扣款', () => {
        const { store, svc } = make({ tickets: 10 }, () => 0.99);
        const orig = store.commit.bind(store);
        store.commit = (tx) => { store.setBalances({ tickets: 9 }); orig(tx); };
        assert.equals('failed', svc.pull({ requestId: 'r5', count: 10 }).status);
        assert.equals(9, store.getTickets());
        assert.equals(0, store.receiptCount());
    });

    suite.test('同編號重送只算一次，回同一結果；編號拿去抽不同數量視為誤用', () => {
        const { store, svc } = make({ tickets: 20 }, () => 0.99);
        const a = done(svc.pull({ requestId: 'dup', count: 10 }));
        const b = done(svc.pull({ requestId: 'dup', count: 10 }));
        assert.isFalse(a.replayed);
        assert.isTrue(b.replayed);
        assert.equals(JSON.stringify(a.receipt), JSON.stringify(b.receipt));
        assert.equals(10, store.getTickets());
        assert.equals('invalid', svc.pull({ requestId: 'dup', count: 1 }).status);
        assert.equals(10, store.getTickets());
    });

    suite.test('十連跨天井：第 50 抽強制 SSR，之後計數重算；回傳標出 byPity', () => {
        const { store, svc } = make({ tickets: 10, pity: { pullsSinceTop: 45 } }, () => 0.99);
        const r = done(svc.pull({ requestId: 'p1', count: 10 })).receipt;
        r.cards.forEach((c, i) => {
            assert.equals(i === 4, c.byPity, `第 ${i + 1} 抽 byPity`);
            if (i === 4) assert.equals('SSR', c.rarity);
        });
        assert.equals(5, r.pityAfter.pullsSinceTop);
        assert.equals(5, store.getPity().pullsSinceTop);
    });

    suite.test('同一批十連抽到重複卡：連續升星，滿星後轉碎片', () => {
        const { store, svc } = make({ tickets: 10 }, () => 0);
        const r = done(svc.pull({ requestId: 'd1', count: 10 })).receipt;
        const id = r.cards[0].cardId;
        assert.isTrue(r.cards.every((c) => c.cardId === id));
        assert.isTrue(r.cards[0].isNew);
        assert.equals(null, r.cards[0].starBefore);
        assert.equals(0, r.cards[0].starAfter);
        for (let i = 1; i <= 5; i++) {
            assert.isFalse(r.cards[i].isNew);
            assert.equals(i - 1, r.cards[i].starBefore);
            assert.equals(i, r.cards[i].starAfter);
            assert.equals(0, r.cards[i].shardsGained);
        }
        const shardPer = baseRules.star.shardsOnMaxDuplicate.SSR;
        for (let i = 6; i < 10; i++) {
            assert.equals(5, r.cards[i].starAfter);
            assert.equals(shardPer, r.cards[i].shardsGained);
        }
        assert.equals(4 * shardPer, r.shardsGained);
        assert.equals(4 * shardPer, store.getShards());
        assert.equals(5, store.getOwned(id)!.star);
    });

    suite.test('已滿星的單抽：不再升星，依稀有度轉碎片', () => {
        const owned: Record<string, { star: number }> = {};
        for (const c of pool) owned[c.cardId] = { star: 5 };
        const { store, svc } = make({ tickets: 1, owned }, () => 0.99);
        const c = done(svc.pull({ requestId: 'm1', count: 1 })).receipt.cards[0];
        assert.isFalse(c.isNew);
        assert.equals(5, c.starBefore);
        assert.equals(5, c.starAfter);
        assert.equals(baseRules.star.shardsOnMaxDuplicate[c.rarity], c.shardsGained);
        assert.equals(c.shardsGained, store.getShards());
    });

    suite.test('確認後餘額改變：要重新確認，不扣款', () => {
        const { store, svc } = make({ tickets: 4, jade: 6 * tenPer }, () => 0.99);
        const confirm = { ticketsUsed: 4, jadeUsed: 6 * tenPer };
        store.setBalances({ tickets: 6 }); // 確認期間多了 2 張券，靈玉用量變少
        const o = svc.pull({ requestId: 'c1', count: 10, confirm });
        assert.equals('needConfirm', o.status);
        if (o.status === 'needConfirm') {
            assert.isTrue(o.changed);
            assert.equals(4 * tenPer, o.breakdown.jadeUsed);
        }
        assert.equals(6, store.getTickets());
        assert.equals(6 * tenPer, store.getJade());
        // 用新明細確認就會成功
        assert.equals('done', svc.pull({ requestId: 'c1', count: 10, confirm: { ticketsUsed: 6, jadeUsed: 4 * tenPer } }).status);
    });

    suite.test('確認後價格改變（設定檔調價）：要重新確認', () => {
        const rules = rulesCopy();
        const { store, svc } = make({ tickets: 0, jade: 10 * 1000 }, () => 0.99, rules);
        const confirm = { ticketsUsed: 0, jadeUsed: baseRules.cost.jadeTen };
        rules.cost.jadeTen = baseRules.cost.jadeTen + 10;
        const o = svc.pull({ requestId: 'c2', count: 10, confirm });
        assert.equals('needConfirm', o.status);
        if (o.status === 'needConfirm') assert.isTrue(o.changed);
        assert.equals(10 * 1000, store.getJade());
    });

    suite.test('抽數不合法或沒帶編號：invalid', () => {
        const { svc } = make({ tickets: 20 }, () => 0.5);
        assert.equals('invalid', svc.pull({ requestId: '', count: 1 }).status);
        assert.equals('invalid', svc.pull({ requestId: 'x', count: 0 }).status);
        assert.equals('invalid', svc.pull({ requestId: 'x', count: 11 }).status);
        assert.equals('invalid', svc.pull({ requestId: 'x', count: 1.5 }).status);
    });

    suite.test('碎片升星：設定檔未填數字＝未開放（不自編）', () => {
        assert.equals(null, getShardUpgradeCosts(baseRules));
        const { store, svc } = make({ shards: 999, owned: { A: { star: 1 } } }, () => 0);
        assert.equals('unavailable', svc.upgradeWithShards({ requestId: 'u0', cardId: 'A' }).status);
        assert.equals(999, store.getShards());
    });

    suite.test('碎片升星：有設定時扣碎片升一星；不足／未擁有／滿星／寫入失敗／重送', () => {
        const rules = rulesCopy();
        (rules.star as unknown as { shardsToUpgrade: number[] }).shardsToUpgrade = [10, 20, 30, 40, 50];
        const { store, svc } = make({ shards: 25, owned: { A: { star: 1 }, M: { star: 5 } } }, () => 0, rules);
        assert.equals('notOwned', svc.upgradeWithShards({ requestId: 'u1', cardId: 'Z' }).status);
        assert.equals('maxStar', svc.upgradeWithShards({ requestId: 'u2', cardId: 'M' }).status);
        const lack = svc.upgradeWithShards({ requestId: 'u3', cardId: 'A' }); // 1→2 要 20，夠
        assert.equals('done', lack.status);
        assert.equals(5, store.getShards());
        assert.equals(2, store.getOwned('A')!.star);
        const again = svc.upgradeWithShards({ requestId: 'u3', cardId: 'A' });
        assert.isTrue(again.status === 'done' && again.replayed);
        assert.equals(5, store.getShards());
        const short = svc.upgradeWithShards({ requestId: 'u4', cardId: 'A' }); // 2→3 要 30
        assert.equals('insufficientShards', short.status);
        store.setBalances({ shards: 100 });
        store.failNextCommit = true;
        assert.equals('failed', svc.upgradeWithShards({ requestId: 'u5', cardId: 'A' }).status);
        assert.equals(100, store.getShards());
        assert.equals(2, store.getOwned('A')!.star);
    });

    suite.test('花 gems 但宿主未開放本機扣 gems：回 serverRequired，不扣任何東西；只用券不受影響', () => {
        const store = new InMemoryInstructorGachaStore({ tickets: 4, jade: 5000 });
        const svc = new InstructorGachaService({ store, rules: baseRules, pool, rng: () => 0.99, enabled: true });
        const o = svc.pull({ requestId: 's1', count: 10 });
        assert.equals('serverRequired', o.status);
        assert.equals(4, store.getTickets());
        assert.equals(5000, store.getJade());
        assert.equals(0, store.receiptCount());
        store.setBalances({ tickets: 10 });
        assert.equals('done', svc.pull({ requestId: 's2', count: 10 }).status);
        assert.equals(5000, store.getJade());
    });

    suite.test('單抽 150、十連 1350（暫定每抽 135）：十連無券時付 1350，單抽付 150', () => {
        assert.equals(150, baseRules.cost.jadePerPull);
        assert.equals(1350, baseRules.cost.jadeTen);
        const { svc } = make({ tickets: 0, jade: 1500 }, () => 0.99);
        assert.equals(1350, svc.quote(10).breakdown.jadeUsed);
        assert.equals(150, svc.quote(1).breakdown.jadeUsed);
    });

    suite.test('只讀 gems 餘額：券先扣、不足補 gems；補不起時 gems 與券都不動；同編號重送不重扣', () => {
        const { store, svc } = make({ tickets: 3, jade: 2 * jadePer }, () => 0.99);
        const bad = svc.pull({ requestId: 'g0', count: 10, confirm: { ticketsUsed: 3, jadeUsed: 7 * jadePer } });
        assert.equals('insufficient', bad.status);
        assert.equals(3, store.getTickets());
        assert.equals(2 * jadePer, store.getJade());
        const ok = done(svc.pull({ requestId: 'g1', count: 5, confirm: { ticketsUsed: 3, jadeUsed: 2 * jadePer } }));
        assert.equals(3, ok.receipt.cost.ticketsUsed);
        assert.equals(2 * jadePer, ok.receipt.cost.jadeUsed);
        assert.equals(0, store.getTickets());
        assert.equals(0, store.getJade());
        done(svc.pull({ requestId: 'g1', count: 5, confirm: { ticketsUsed: 3, jadeUsed: 2 * jadePer } }));
        assert.equals(0, store.getJade());
        assert.equals(1, store.receiptCount());
    });

    suite.test('壞檔餘額（小數、負數）正規化後可正常抽，不會卡在「餘額已變動」', () => {
        const { store, svc } = make({ tickets: 2.7, jade: 3 * jadePer + 0.9 }, () => 0.99);
        const q = svc.quote(5);
        assert.equals(2, q.breakdown.ticketsUsed);
        assert.equals(3 * jadePer, q.breakdown.jadeUsed);
        const r = done(svc.pull({ requestId: 'b1', count: 5, confirm: { ticketsUsed: 2, jadeUsed: 3 * jadePer } }));
        assert.equals(5, r.receipt.cards.length);
        assert.equals(0, store.getTickets());
        assert.equals(0, store.getJade());
        const neg = make({ tickets: -3, jade: -50 }, () => 0.99);
        assert.equals('insufficient', neg.svc.pull({ requestId: 'b2', count: 1 }).status);
        neg.store.setBalances({ tickets: 1 });
        assert.equals('done', neg.svc.pull({ requestId: 'b3', count: 1 }).status);
        assert.equals(0, neg.store.getTickets());
    });

    return suite;
}
