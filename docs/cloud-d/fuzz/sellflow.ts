// 「市集賣出」正式流程定向驗證（出錯 exit 1）。兩條路：
//   A 雜貨鋪收購（shop.sell）：道具只用店面小玩法 settleShopPlay → reward.claim 取得
//   B 玩家寄售（listPlayerGoods）：道具用 item.grant 備妥；分季拆單、部分成交、下架退回、守恆、存讀檔
//   C 存讀檔前後逐筆比對：頂層 marketListings、economy.marketListings、economy.marketRecords
import { boot, clock, mulberry, out, req, dumpStore } from './world';
import { OPS, makeCtx } from './ops';

let bad = 0;
const check = (ok: boolean, msg: string) => { out(`${ok ? 'OK  ' : 'FAIL'} ${msg}`); if (!ok) bad++; };
const J = JSON.stringify;

(async () => {
    clock.now = Date.UTC(2026, 11, 25, 4);
    Math.random = mulberry(7);
    let w = await boot(null, { seed: 3 });
    let S = w.S;
    const api = () => w.s.api;
    const count = async (itemId: string): Promise<number> => (await api().cmd('item.count', { itemId })).result.count;
    const reload = async () => { await S.save(); w = await boot(w.adapter, null); S = w.S; };
    const season = () => OPS.season.run(makeCtx(w, 100 + S.gameTime.totalSeasonsElapsed, {}, () => {}));
    await season();

    out('== A 雜貨鋪收購');
    const { settleShopPlay, claimShopReward } = req('ui/life/LifeShopGameSettle');
    const shopGameOf = (id: string) => require('./world').json('data/life-shop-games').shops[id];
    const { loadMarketSellRows, sellMarketItem } = req('ui/life/LifeMarketSellController');
    check((await loadMarketSellRows(api())).length === 0, '沒玩小玩法前，收購清單是空的');
    const ports = {
        practice: async (gid: string, skillId: string, exp: number) => S.applyLifeSkillPractice(gid, skillId, { game: skillId, outcome: 'success', bonusRatio: 1, exp }),
        claim: async (b: string, k: string, ref: string) => { const r = await claimShopReward(api(), b, k, ref); if (r.ok) await S.save(); return r; },
        lordDeed: () => S.recordLordDeed('trade'),
    };
    let play = 0;
    for (const venue of ['mkt_smithy', 'mkt_tailor', 'mkt_inn', 'mkt_bookshop', 'mkt_teahouse', 'mkt_grocery']) {
        const def = shopGameOf(venue);
        let got: any[] = [];
        for (let i = 0; i < 4 && !got.length; i++) {
            const r = await settleShopPlay(ports, { sceneId: venue, skill: def.skill ?? null, gain: def.gain }, 'good', S.roster[play % S.roster.length].id, `t${++play}`);
            got = r.reward?.items ?? [];
            if (!got.length) out(`    ${venue} 第 ${i + 1} 次沒拿到物品 refused=${r.refused} practice=${r.practice?.reason ?? r.practice?.ok}`);
        }
        check(got.length > 0, `${venue} 小玩法（good）取得 ${J(got)}`);
    }
    let rows = await loadMarketSellRows(api());
    check(rows.length === 6, `收購清單 ${rows.length} 項：${rows.map((r: any) => `${r.itemId.replace('ITEM_SHOP_', '')}x${r.qty}@${r.unitSilver}`).join(' ')}`);
    // 再拿一件，做部分出售
    const d = shopGameOf('mkt_smithy');
    for (let i = 0; i < 2; i++) await settleShopPlay(ports, { sceneId: 'mkt_smithy', skill: d.skill, gain: d.gain }, 'ok', S.roster[i % S.roster.length].id, `p${++play}`);
    rows = await loadMarketSellRows(api());
    const blade = rows.find((r: any) => r.itemId === 'ITEM_SHOP_STEEL_BLADE');
    const over = await sellMarketItem(api(), blade.itemId, blade.qty + 1);
    check(!over.ok && (await count(blade.itemId)) === blade.qty, `超量出售被拒（${over.messageKey}）且庫存不變`);
    const b0 = await sellMarketItem(api(), blade.itemId, 1);
    check(b0.ok && b0.silver === blade.unitSilver && b0.left === blade.qty - 1, `部分出售 1/${blade.qty}：得 ${b0.silver} 銀，剩 ${b0.left}`);
    let bal = b0.balance;
    await reload();
    check((await count(blade.itemId)) === blade.qty - 1, '讀檔後庫存一致');
    let total = 0;
    for (const r of await loadMarketSellRows(api())) {
        const o = await sellMarketItem(api(), r.itemId, r.qty);
        check(o.ok && o.silver === r.unitSilver * r.qty && o.balance === bal + o.silver && (await count(r.itemId)) === 0, `賣出 ${r.itemId} x${r.qty} 得 ${o.silver} 銀，餘額 ${bal} -> ${o.balance}`);
        bal = o.balance; total += o.silver;
    }
    await reload();
    const zero = await sellMarketItem(api(), blade.itemId, 1);
    check(!zero.ok && (await loadMarketSellRows(api())).length === 0, '全部賣完、讀檔後不可再賣');

    out('== B 寄售');
    const gid = 'good_cooking_brew', gid2 = 'good_jade_carving';
    const { productItemIdOf } = req('core/economy/LifeProductStock');
    const item = productItemIdOf(gid), item2 = productItemIdOf(gid2);
    await api().cmd('item.grant', { itemId: item, qty: 30, source: 'SHOP' });
    await api().cmd('item.grant', { itemId: item2, qty: 9, source: 'SHOP' });
    const mine = () => S.marketListings.filter((l: any) => l.sellerId === 'player');
    const lots: string[] = [];
    for (let i = 0; i < 12; i++) { const r = await S.listPlayerGoods(gid, 1, 22); if (r.ok) lots.push(r.listingId); }
    const big = await S.listPlayerGoods(gid, 9, 22);
    check(lots.length === 12 && big.ok && mine().length === 13 && (await count(item)) === 9, `同時掛 13 筆（12 筆各 1 件＋1 筆 9 件），庫房 30 -> ${await count(item)}`);
    const q: any = await S.listPlayerGoods(gid2, 9, 40);
    check(q.ok, '玉雕 9 件 x40 上架（金額 360 > NPC 單季預算 300，應分季）');
    const before = J(S.marketListings);
    await reload();
    check(before === J(S.marketListings), `上架後存讀檔：${mine().length} 筆逐筆相同`);
    const gold = (): number => S.economySlice.personalGold.player ?? 0;
    for (let k = 1; k <= 4; k++) {
        const g0 = gold(), open0 = mine().filter((l: any) => l.settledAt === null);
        await season();
        const sold = mine().filter((l: any) => l.settledAt !== null && open0.some((o: any) => l.id === o.id || l.id.split('~')[0] === o.id));
        const amount = sold.reduce((n: number, l: any) => n + l.count * l.unitPriceGold - Math.round(l.count * l.unitPriceGold * 0.8), 0); // 成交價八成入府庫，賣家得兩成
        const units = sold.reduce((n: number, l: any) => n + l.count, 0);
        const openUnits = mine().filter((l: any) => l.settledAt === null).reduce((n: number, l: any) => n + l.count, 0);
        const soldAll = mine().filter((l: any) => l.settledAt !== null).reduce((n: number, l: any) => n + l.count, 0);
        check(gold() - g0 === amount && units <= 9 && sold.length <= 4, `第 ${k} 次換季：成交 ${sold.length} 筆 ${units} 件（${sold.map((l: any) => l.id.replace('player:', '') + 'x' + l.count).join(',')}），個人金 +${gold() - g0}＝應收 ${amount}`);
        check(openUnits + soldAll === 12 + 9 + 9, `件數守恆：未成交 ${openUnits}＋已成交 ${soldAll}＝30`);
        const a = J(S.marketListings), g1 = gold();
        await reload();
        check(a === J(S.marketListings) && gold() === g1, `存讀檔後掛單 ${S.marketListings.length} 筆逐筆相同、個人金 ${gold()} 相同`);
        if (k === 1) {
            const partial = mine().find((l: any) => l.id.includes('~') && l.settledAt === null) ?? mine().find((l: any) => l.settledAt === null);
            const root = partial.id.split('~')[0];
            const part = mine().filter((l: any) => l.id.split('~')[0] === root);
            const expect = part.filter((l: any) => l.settledAt === null).reduce((n: number, l: any) => n + l.count, 0);
            const c0 = await count(partial.itemId), g2 = gold();
            const [r1, r2] = await Promise.all([S.delistPlayerGoods(partial.id), S.delistPlayerGoods(partial.id)]);
            check(r1.ok && !r2.ok && r1.count === expect && (await count(partial.itemId)) === c0 + expect && gold() === g2,
                `下架 ${partial.id}（同單 ${part.length} 筆，已成交 ${part.filter((l: any) => l.settledAt !== null).length}）退回 ${r1.count} 件、連點第二次 ${r2.reason}、金錢不動`);
            const x = J(S.marketListings), c1 = await count(partial.itemId);
            await reload();
            check(x === J(S.marketListings) && (await count(partial.itemId)) === c1, '下架後存讀檔一致');
            break;
        }
    }

    out('== C economy 區塊');
    const { runLifeMarketSlot } = req('ui/life/LifeMarketRunner');
    const run = req('ui/life/LifeMarketRunner').runLifeMarketSlot;
    let seq = 0;
    const eco = () => `掛單 ${S.economySlice.marketListings?.length ?? 0}／紀錄 ${S.economySlice.marketRecords?.length ?? 0}`;
    const slots = () => { for (let i = 0; i < 20; i++) run({ season: S.gameTime.totalSeasonsElapsed, slotSeq: ++seq, actors: S.roster.map((g: any) => ({ realId: g.id, sceneId: 'mkt_street' })) }); };
    for (let k = 0; k < 24; k++) { slots(); if (S.economySlice.marketRecords?.length) break; await season(); }
    out(`    市場時段後（名冊 ${S.roster.length} 人、第 ${S.gameTime.totalSeasonsElapsed} 季）economy：${eco()}`);
    await season();
    out(`    再換季（不存讀檔）economy：${eco()}`);
    slots();
    out(`    再跑市場時段 economy：${eco()}`);
    {
        const mk = req('core/economy/MarketTradeTick');
        const cfg = req('core/economy/SeasonalPriceDrift').parseSeasonalPriceConfig(require('./world').json('data/seasonal-price-drift.provisional'));
        const c = req('core/city/CityProfile').parseCityProfileFile(require('./world').json('data/city-profiles.provisional')).cities[0];
        const gs = require('./world').json('data/market-goods-provisional').goods.map((g: any) => ({ itemId: g.id, category: g.category, basePrice: g.basePrice }));
        let diff = 0, sample = '';
        for (let k = 0; k < 20; k++) {
            await season(); slots();
            const e = S.economySlice, now = S.gameTime.totalSeasonsElapsed;
            const price = (rec: any[], ls: any[]) => { const f = mk.makeNpcUnitPricer({ season: now, records: rec, listings: ls, city: c, priceDrift: { config: cfg, cityId: c.cityId } }); return c.specialties.map((id: string) => `${id}=${f(gs.find((g: any) => g.itemId === id))}`).join(' '); };
            const withEco = price(e.marketRecords ?? [], e.marketListings ?? []), without = price([], []);
            if (withEco !== without) { diff++; sample = `第 ${now} 季 有紀錄 ${withEco}｜讀檔清空後 ${without}`; }
        }
        out(`    20 季中參考價因 economy 區塊清空而不同：${diff} 次 ${sample}`);
    }
    await S.save();
    const e0 = S.economySlice, top0 = S.marketListings;
    const disk = Object.entries(await dumpStore(w.adapter)).filter(([k]) => !k.endsWith('.bak'));
    let snap: any = null;
    const find = (o: any): void => { if (snap || !o || typeof o !== 'object') { if (typeof o === 'string' && o.startsWith('{')) { try { find(JSON.parse(o)); } catch { /* 非 JSON */ } } return; } if (o.economy && o.marketListings) { snap = o; return; } Object.values(o).forEach(find); };
    disk.forEach(([, v]) => find(v));
    check(!!snap, '磁碟存檔找得到 economy 與頂層 marketListings');
    out(`    磁碟：頂層 marketListings ${snap.marketListings.length} 筆（賣家 ${J(tally(snap.marketListings))}）`);
    out(`    磁碟：economy.marketListings ${snap.economy.marketListings?.length ?? 0} 筆（賣家 ${J(tally(snap.economy.marketListings ?? []))}），economy.marketRecords ${snap.economy.marketRecords?.length ?? 0} 筆`);
    const topIds = new Set(snap.marketListings.map((l: any) => l.id));
    out(`    economy 掛單中與頂層同 id 的：${(snap.economy.marketListings ?? []).filter((l: any) => topIds.has(l.id)).length} 筆`);
    out(`    成交紀錄中賣家是玩家的：${(snap.economy.marketRecords ?? []).filter((r: any) => r.sellerId === 'player').length} 筆`);
    const { makeNpcUnitPricer } = req('core/economy/MarketTradeTick');
    const { parseSeasonalPriceConfig } = req('core/economy/SeasonalPriceDrift');
    const { parseCityProfileFile } = req('core/city/CityProfile');
    const { json } = require('./world');
    const city = parseCityProfileFile(json('data/city-profiles.provisional')).cities[0];
    const goods = json('data/market-goods-provisional').goods.map((g: any) => ({ itemId: g.id, category: g.category, basePrice: g.basePrice }));
    const prices = (e: any) => { const p = req('core/economy/MarketTradeTick').makeNpcUnitPricer({ season: S.gameTime.totalSeasonsElapsed, records: e.marketRecords ?? [], listings: e.marketListings ?? [], city, priceDrift: { config: parseSeasonalPriceConfig(json('data/seasonal-price-drift.provisional')), cityId: city.cityId } }); return city.specialties.map((id: string) => `${id}=${p(goods.find((g: any) => g.itemId === id))}`).join(' '); };
    const p0 = prices(e0);
    await reload();
    const e1 = S.economySlice;
    check(J(top0) === J(S.marketListings), `頂層 marketListings：${top0.length} 筆讀檔後逐筆相同（含已成交與玩家單）`);
    out(`    讀檔後 economy.marketListings ${e1.marketListings?.length ?? 0} 筆、marketRecords ${e1.marketRecords?.length ?? 0} 筆`);
    out(`    本城特產 NPC 參考價 讀檔前 ${p0}`);
    out(`    本城特產 NPC 參考價 讀檔後 ${prices(e1)}`);
    check(J(e0.personalGold) === J(e1.personalGold) && J(e0.treasury) === J(e1.treasury), '個人錢包與府庫讀檔前後相同');
    out(`RESULT bad=${bad}`);
    process.exit(bad ? 1 : 0);
})().catch((e) => { out(e.stack); process.exit(2); });

function tally(ls: any[]) { const o: any = {}; for (const l of ls) { const k = l.sellerId === 'player' ? '玩家' : l.sellerId.startsWith('npc:') ? '商人' : '武將'; o[k] = (o[k] || 0) + 1; } return o; }
