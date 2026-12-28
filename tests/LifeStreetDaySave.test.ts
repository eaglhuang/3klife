/** 食肆／茶館當季次數與心情進存檔（lifeStreetDay）：舊檔沒欄位、存讀來回、換季歸零。 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { openGame, tick, withFreshSingletons, CostCtx } from './CostCrashRig';
import { emptyLifeStreetDay, lifeStreetDayOf, normalizeLifeStreetDay, withStreetVisit } from '../assets/scripts/core/life/LifeStreetDay';

const req = (p: string): any => require(`../assets/scripts/${p}`);
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };

function scene(c: CostCtx, season: number): any {
    const services = req('core/managers/ServiceLoader').services();
    services.initialize();
    Object.defineProperty(services, 'session', { value: c.session, configurable: true, writable: true });
    const proto = req('ui/life/cocos/LifeProtoScene').LifeProtoScene.prototype;
    const view = Object.create(proto);
    Object.assign(view, {
        states: [{ generalId: 'a', mood: 2 }],
        absSeason: () => season,
        groceryWalletPort: () => ({ balance: () => c.session.silverLedger.silverBalance(), spend: (_c: string, n: number) => c.session.silverLedger.spendSilver(n) }),
        tr: (_k: string, f: string) => f,
        nameOf: (id: string) => id,
        refreshWalletHud: () => {},
    });
    return view;
}

export function createLifeStreetDaySaveSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetDaySave 食肆茶館存檔');

    suite.test('舊值缺欄位、壞值都讀成空的', () => {
        for (const bad of [undefined, null, 3, 'x', [], { visits: { a: 1 }, mood: null }]) {
            const n = normalizeLifeStreetDay(bad);
            assert.equals(0, Object.keys(n.visits).length + Object.keys(n.mood).length);
        }
    });

    suite.test('換季：舊紀錄讀回空的，新的一季從 1 開始', () => {
        const old = withStreetVisit(emptyLifeStreetDay(), 4, 'a', 'shop', 3, 1);
        assert.equals(0, Object.keys(lifeStreetDayOf(old, 5).visits).length);
        const next = withStreetVisit(old, 5, 'a', 'shop', 1, 1);
        assert.equals(1, next.visits.a.shop);
        assert.equals(1, next.mood.a);
    });

    suite.test('大街消費：扣款、次數、心情同一筆，重開後接著算；換季歸零；舊檔照常讀', () => withFreshSingletons(async () => {
        const c = await openGame(null);
        await c.session.save();
        await tick();
        const plain: any = c.session.createSnapshot();
        assert.isTrue(plain.lifeStreetDay === undefined, '沒去過不寫欄位（舊檔形狀）');
        c.session.silverLedger.creditSilver(1000);
        const shops = JSON.parse(fs.readFileSync('assets/resources/data/life-shop-consume.json', 'utf8')).shops;
        const venue = Object.keys(shops)[0];
        const view = scene(c, 4);
        const before = c.session.silverLedger.silverBalance();
        for (let i = 0; i < 5; i++) view.consumeAtVenue({ id: 'a' }, venue);
        await settle();
        const again = await openGame(await c.adapter.image());
        const limit = again.session.lifeStreetDay(4).visits.a[venue];
        assert.isTrue(limit >= 1 && limit < 5, '有季上限');
        assert.equals(before - shops[venue].silverCost * limit, again.session.silverLedger.silverBalance());

        const reopened = scene(again, 4);
        reopened.restoreShopMood();
        assert.equals(view.states[0].mood, reopened.states[0].mood);
        reopened.consumeAtVenue({ id: 'a' }, venue);
        await settle();
        assert.equals(before - shops[venue].silverCost * limit, again.session.silverLedger.silverBalance(), '重開後上限還在');

        const nextSeason = scene(again, 5);
        nextSeason.restoreShopMood();
        assert.equals(2, nextSeason.states[0].mood);
        nextSeason.consumeAtVenue({ id: 'a' }, venue);
        await settle();
        assert.equals(1, again.session.lifeStreetDay(5).visits.a[venue]);
        assert.equals(0, Object.keys(again.session.lifeStreetDay(4).visits).length);
    }));

    return suite;
}
