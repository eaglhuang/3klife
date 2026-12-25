// 寄售亂按（feat/life-next-1224 758db99099 起）：上架／換季分季拆單／部分成交／下架／再上架／買進／市場時段／存讀檔。
// 用法：... docs/cloud-d/fuzz/market.ts --seed=1 [--seasons=40]；有違反 exit 1。同一 seed 重跑完全相同。
import { boot, clock, mulberry, out, req, json, World } from './world';

const arg = (k: string, d: string): string => (process.argv.find((x) => x.startsWith('--' + k + '=')) ?? '=' + d).split('=')[1];

interface Snap { bag: Record<string, number>; board: any[]; treasury: number; wallet: Record<string, number>; records: any[]; food: number; gold: number; silver: number }

(async () => {
    const seed = Number(arg('seed', '1')), seasons = Number(arg('seasons', '40'));
    clock.now = Date.UTC(2026, 11, 25, 4);
    const rnd = mulberry(seed * 7919 + 17);
    Math.random = mulberry(seed ^ 0x5eed);
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
    let w: World = await boot(null, { seed });
    let S = w.S;
    const count: Record<string, number> = {};
    const bump = (k: string, n = 1) => { count[k] = (count[k] || 0) + n; };
    const bad: Record<string, string> = {};
    const trail: string[] = [];
    const fail = (sig: string, detail: string) => { bad[sig] ??= `${detail}\n    最後操作：${trail.slice(-12).join(' | ')}`; };

    const { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } = req('core/economy/LifeProductStock');
    const goods: any[] = Array.from(DEFAULT_LIFE_GOODS.values());
    const itemIds: string[] = goods.map((g) => productItemIdOf(g.id, DEFAULT_PRODUCT_STOCK_CONFIG));
    const npcCfg = json('data/npc-market-buyer.provisional'), walletCfg = json('data/economy-wallet.provisional');
    const unitCap = Math.min(npcCfg.maxUnitsPerSeason, npcCfg.baseUnitsPerSeason + npcCfg.unitsPerCitizen * npcCfg.defaultCitizenCount);

    const snap = async (): Promise<Snap> => {
        const bag: Record<string, number> = {};
        for (const id of itemIds) { const r: any = await w.s.api.query('item.count', { itemId: id }); bag[id] = r.ok ? r.result.count : 0; }
        const e: any = S.economySlice;
        return { bag, board: S.marketListings.map((l: any) => ({ ...l })), treasury: e?.treasury.gold ?? 0, wallet: { ...(e?.personalGold ?? {}) }, records: (e?.marketRecords ?? []).map((r: any) => ({ ...r })), food: S.military.food, gold: w.gacha.getCurrencyAmount('gold'), silver: S.silverLedger.silverBalance() };
    };
    const total = (s: Snap) => s.treasury + Object.values(s.wallet).reduce((a, b) => a + b, 0);
    const mine = (s: Snap) => s.board.filter((l) => l.sellerId === 'player');
    const open = (s: Snap, id: string) => mine(s).filter((l) => l.itemId === id && l.settledAt === null).reduce((a, l) => a + l.count, 0);
    const newSold = (a: Snap, b: Snap) => { const was = new Set(a.board.filter((l) => l.settledAt !== null).map((l) => l.id)); return b.board.filter((l) => l.settledAt !== null && !was.has(l.id)); };
    const price = (l: any) => l.count * l.unitPriceGold;
    const sellerCut = (p: number, taxed: boolean) => { const net = p - (taxed ? Math.round(p * walletCfg.marketTaxRate) : 0); return net - Math.round(net * walletCfg.saleTreasuryShare); };
    /** 道具守恆：庫房＋未成交掛單＋本次新成交件數，只能因外部來源 ext 改變 */
    const items = (op: string, a: Snap, b: Snap, ext: Record<string, number> = {}, skipBag = false) => {
        for (const id of itemIds) {
            const sold = newSold(a, b).filter((l) => l.sellerId === 'player' && l.itemId === id).reduce((n, l) => n + l.count, 0);
            const d = (skipBag ? 0 : b.bag[id] - a.bag[id]) + open(b, id) - open(a, id) + sold;
            if (d !== (ext[id] ?? 0)) fail(`items:${op}`, `${id} 庫房 ${a.bag[id]}->${b.bag[id]} 未成交 ${open(a, id)}->${open(b, id)} 新成交 ${sold} 應有淨變動 ${ext[id] ?? 0}`);
            if (b.bag[id] < 0) fail('neg:bag', `${id}=${b.bag[id]}`);
        }
        const sum = mine(b).filter((l) => l.settledAt === S.gameTime.totalSeasonsElapsed).reduce((n, l) => n + l.count, 0);
        if (sum > unitCap) fail('cap:season-units', `本季玩家成交 ${sum} 件 > ${unitCap}`);
        const ids = b.board.map((l) => l.id); if (new Set(ids).size !== ids.length) fail('dup:listingId', ids.join(','));
        for (const l of b.board) if (!(Number.isInteger(l.count) && l.count > 0)) fail('bad:listingCount', JSON.stringify(l));
    };
    const same = (op: string, a: Snap, b: Snap) => {
        if (a.treasury !== b.treasury || JSON.stringify(a.wallet) !== JSON.stringify(b.wallet)) fail(`money:${op}`, `府庫 ${a.treasury}->${b.treasury} 錢包 ${JSON.stringify(a.wallet)} -> ${JSON.stringify(b.wallet)}`);
        if (a.gold !== b.gold || a.silver !== b.silver) fail(`money:${op}`, `黃金 ${a.gold}->${b.gold} 銀 ${a.silver}->${b.silver}`);
    };
    const visibleRows = async (): Promise<any[]> => {
        const res: any = await w.s.api.cmd('market.list.query', {});
        const { buildListingBoardLabels, buildListingBoardScreen } = req('ui/life/LifeListingBoardModel');
        const { parseMarketListingBoardParams } = req('core/economy/MarketListingBoard');
        const t = (k: string) => k;
        const screen = buildListingBoardScreen(res.result, buildListingBoardLabels(S.roster, t, (i: string) => i), parseMarketListingBoardParams(json('data/market-listing-board.provisional')), t, 5, 'player');
        return screen.view.rows.map((r: any) => S.marketListings.find((l: any) => l.id === r.listingId));
    };

    let slot = 0;
    const ops: Record<string, [number, () => Promise<void>]> = {
        stock: [5, async () => {
            // 代表練習產出／雜貨鋪進貨
            const dear = goods.filter((g) => g.basePrice > 300 / unitCap).map((g) => productItemIdOf(g.id, DEFAULT_PRODUCT_STOCK_CONFIG));
            if (!count['dear-goods']) bump('dear-goods', dear.length);
            const id = rnd() < 0.6 && dear.length ? pick(dear) : pick(itemIds), n = int(1, 30);
            const a = await snap(); await w.s.api.cmd('item.grant', { itemId: id, qty: n, source: 'SHOP' }); await S.save(); const b = await snap();
            if (b.bag[id] - a.bag[id] !== n) bump('stock-capped');
            items('stock', a, b, { [id]: b.bag[id] - a.bag[id] }); same('stock', a, b); bump('stock');
        }],
        list: [8, async () => {
            const rows = await S.playerStockedGoods(); if (!rows.length) return;
            const g: any = pick(rows), a = await snap();
            const r = await S.listPlayerGoods(g.goodId, int(1, Math.min(g.count, unitCap)), g.basePrice);
            const b = await snap(); items('list', a, b); same('list', a, b); bump(r.ok ? 'list' : 'list-rej');
            if (r.ok) trail.push(`list ${r.listingId} ${g.goodId}`);
        }],
        delist: [5, async () => {
            const own = (await visibleRows()).filter((l) => l.sellerId === 'player'); if (!own.length) return;
            const l: any = pick(own), root = l.id.split('~')[0], a = await snap();
            const partial = a.board.some((x) => x.sellerId === 'player' && x.id.split('~')[0] === root && x.settledAt !== null);
            const twice = rnd() < 0.2;
            const rs = twice ? await Promise.all([S.delistPlayerGoods(l.id), S.delistPlayerGoods(l.id)]) : [await S.delistPlayerGoods(l.id)];
            const b = await snap(); items('delist', a, b); same('delist', a, b);
            const ok = rs.filter((r: any) => r.ok).length;
            if (ok !== 1) fail('delist:ok-count', `${l.id} 成功 ${ok} 次 ${JSON.stringify(rs)}`);
            if (mine(b).some((x) => x.settledAt === null && x.id.split('~')[0] === root && x.itemId === l.itemId && x.createdSeason === l.createdSeason)) fail('delist:left-behind', `${root} 仍有未成交筆 ${JSON.stringify(mine(b))}`);
            trail.push(`delist ${l.id}`); bump('delist'); if (l.id.includes('~') || a.board.filter((x) => x.id.startsWith(root + '~') && x.settledAt === null).length) bump('delist-split-lot'); if (partial) bump('delist-after-partial-sale'); if (twice) bump('delist-twice');
        }],
        buy: [4, async () => {
            const rows = (await visibleRows()).filter((l) => l.sellerId !== 'player'); if (!rows.length) return;
            const l: any = pick(rows), a = await snap(), r = await S.buyMarketListing(l.id), b = await snap();
            items('buy', a, b, r.ok ? { [l.itemId]: l.count } : {});
            if (!r.ok) { same('buy-rej', a, b); bump('buy-rej'); return; }
            const p = price(l);
            if (b.treasury !== a.treasury - p || (b.wallet[l.sellerId] ?? 0) !== (a.wallet[l.sellerId] ?? 0) + p || total(b) !== total(a)) fail('money:buy', `價 ${p} 府庫 ${a.treasury}->${b.treasury} 賣家 ${a.wallet[l.sellerId]}->${b.wallet[l.sellerId]}`);
            trail.push(`buy ${l.id}`); bump('buy');
        }],
        slot: [6, async () => {
            const { runLifeMarketSlot } = req('ui/life/LifeMarketRunner');
            const a = await snap();
            runLifeMarketSlot({ season: S.gameTime.totalSeasonsElapsed, slotSeq: ++slot, actors: S.roster.slice(0, int(2, S.roster.length)).map((g: any) => ({ realId: g.id, sceneId: 'mkt_street' })) });
            const b = await snap(); items('slot', a, b);
            const seen = new Set(a.records.map((r) => JSON.stringify(r)));
            const fresh = b.records.filter((r) => !seen.has(JSON.stringify(r)));
            const tax = fresh.filter((r) => !r.sellerId.startsWith('npc:')).reduce((n, r) => n + Math.round(r.price * walletCfg.marketTaxRate), 0);
            if (total(b) - total(a) !== -tax) fail('money:slot', `總額 ${total(a)}->${total(b)} 應少稅 ${tax} ${JSON.stringify(fresh)}`);
            const cut = fresh.filter((r) => r.sellerId === 'player').reduce((n, r) => n + sellerCut(r.price, true), 0);
            if ((b.wallet.player ?? 0) - (a.wallet.player ?? 0) !== cut) fail('money:slot-player', `玩家分成 ${a.wallet.player}->${b.wallet.player} 應加 ${cut}`);
            for (const l of newSold(a, b).filter((x) => x.sellerId === 'player')) if (!fresh.some((r) => r.listingId === l.id && r.count === l.count && r.price === price(l))) fail('slot:sold-without-record', JSON.stringify(l));
            for (const r of fresh.filter((x) => x.sellerId === 'player')) if (!newSold(a, b).some((l) => l.id === r.listingId)) fail('slot:record-without-settle', JSON.stringify(r));
            if (fresh.length) { bump('slot-trade'); bump('slot-player-sale', fresh.filter((r) => r.sellerId === 'player').length); trail.push('slot'); }
        }],
        reload: [1.5, async () => {
            await S.save(); const a = await snap();
            w = await boot(w.adapter, null); S = w.S;
            const b = await snap(); items('reload', a, b); same('reload', a, b);
            if (JSON.stringify(a.board) !== JSON.stringify(b.board)) fail('reload:board', `${JSON.stringify(a.board).slice(0, 300)} -> ${JSON.stringify(b.board).slice(0, 300)}`);
            bump('reload'); trail.push('reload');
        }],
    };
    const season = async () => {
        const { isYearEndDefenseDue } = req('core/systems/YearEndDefense');
        if (isYearEndDefenseDue(S.gameTime, S.yearEndDefenseYear)) {
            const pg = S.resolveLeadGeneralId(S.leadGeneralId ?? '');
            if (pg && S.checkDeployable(pg).eligible) await S.recordBattle([pg], 'player-win', { battleClaimId: 'y' + S.gameTime.totalSeasonsElapsed, defense: { moraleOnVictory: 5, playerGeneralsDown: false } });
        }
        const { parseSeasonPayrollConfig } = req('core/economy/SeasonPayrollRule');
        const before = S.gameTime.totalSeasonsElapsed;
        let a = await snap(); await S.advanceSeason(); let b = await snap(); items('advanceSeason', a, b, {}, true);
        if (S.gameTime.totalSeasonsElapsed !== before + 1) fail('season:not+1', `${before} -> ${S.gameTime.totalSeasonsElapsed}`);
        a = b; await S.planSeasonEndListings(); b = await snap(); items('seasonListings', a, b);
        a = b; const npc = await S.planSeasonEndNpcBuys(w.s.api); b = await snap(); items('npcBuys', a, b);
        const sold = newSold(a, b);
        const gold = sold.reduce((n, l) => n + price(l), 0);
        if (total(b) - total(a) !== npc.gold || npc.gold !== gold) fail('money:npcBuys', `總額差 ${total(b) - total(a)} 回報 ${npc.gold} 成交合計 ${gold}`);
        const cut = sold.filter((l) => l.sellerId === 'player').reduce((n, l) => n + sellerCut(price(l), false), 0);
        if ((b.wallet.player ?? 0) - (a.wallet.player ?? 0) !== cut) fail('money:npcBuys-player', `玩家分成 ${a.wallet.player}->${b.wallet.player} 應加 ${cut}`);
        bump('npc-player-sale', sold.filter((l) => l.sellerId === 'player').length);
        if (b.board.some((l) => l.sellerId === 'player' && l.id.includes('~') && !a.board.some((x) => x.id === l.id))) bump('season-split');
        const cfg = parseSeasonPayrollConfig(json('data/season-payroll.provisional'));
        a = b; await S.settleSeasonPayroll(cfg); b = await snap(); items('payroll', a, b, {}, true);
        a = b; const removedN = S.applySeasonEndGrainDelist(cfg); b = await snap();
        if (removedN) {
            const ids = new Set(b.board.map((l) => l.id)), gone = a.board.filter((l) => !ids.has(l.id));
            const grain = gone.reduce((n, l) => { const g = goods.find((x) => productItemIdOf(x.id, DEFAULT_PRODUCT_STOCK_CONFIG) === l.itemId); return n + l.count * (g?.grainValue > 0 ? g.grainValue : walletCfg.foodToGrainRatePerUnit); }, 0);
            if (b.food - a.food !== grain) fail('grain:delist', `軍糧 ${a.food}->${b.food} 下架換得應為 ${grain}`);
            if (total(a) !== total(b)) fail('money:grainDelist', `${total(a)}->${total(b)}`);
            bump('grain-delist', removedN);
        }
        bump('season');
    };
    const names = Object.keys(ops), sumW = names.reduce((n, k) => n + ops[k][0], 0);
    try {
        for (let s = 0; s < seasons; s++) {
            for (let i = int(8, 24); i > 0; i--) {
                let x = rnd() * sumW, k = names[0];
                for (const nm of names) { x -= ops[nm][0]; if (x < 0) { k = nm; break; } }
                await ops[k][1]();
            }
            await season(); trail.push('season');
            await new Promise((r) => setImmediate(r));
        }
    } catch (e) { fail('throw', String((e as Error).stack).slice(0, 600)); }
    out('RESULT ' + JSON.stringify({ seed, count, bad }));
    process.exit(Object.keys(bad).length ? 1 : 0);
})();
