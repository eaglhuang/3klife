// 每種成品各上架 1 件（正式 listPlayerGoods），跑 40 季正式換季流程，看誰賣得掉、誰買走；中途驗存讀檔逐筆一致。
// --expensive 只上架單價 > 40 的成品
// --slots=N 每季跑 N 個生活圈市場時段（0＝只靠季末 NPC 買家）
import { boot, clock, mulberry, out, req, json } from './world';
import { OPS, makeCtx } from './ops';

(async () => {
    const slots = Number((process.argv.find((x) => x.startsWith('--slots=')) ?? '=0').split('=')[1]);
    clock.now = Date.UTC(2026, 11, 25, 4);
    Math.random = mulberry(99);
    let w = await boot(null, { seed: 1 });
    let S = w.S;
    const { DEFAULT_LIFE_GOODS, productItemIdOf } = req('core/economy/LifeProductStock');
    const goods: any[] = Array.from(DEFAULT_LIFE_GOODS.values()).filter((g: any) => !process.argv.includes('--expensive') || g.basePrice > 40) as any[];
    await OPS.season.run(makeCtx(w, 1, {}, () => {}));
    let listed = 0;
    for (const g of goods) {
        await w.s.api.cmd('item.grant', { itemId: productItemIdOf(g.id), qty: 1, source: 'SHOP' });
        const r = await S.listPlayerGoods(g.id, 1, g.basePrice);
        if (r.ok) listed++; else out('上架失敗', g.id, r.reason);
    }
    const player = () => S.marketListings.filter((l: any) => l.sellerId === 'player');
    const q: any = await w.s.api.cmd('market.list.query', {});
    const { buildListingBoardLabels, buildListingBoardScreen } = req('ui/life/LifeListingBoardModel');
    const { parseMarketListingBoardParams } = req('core/economy/MarketListingBoard');
    const t = (k: string) => k;
    const screen = buildListingBoardScreen(q.result, buildListingBoardLabels(S.roster, t, (i: string) => i), parseMarketListingBoardParams(json('data/market-listing-board.provisional')), t, 5, 'player');
    out(`上架成功 ${listed} 筆；掛單表玩家筆數 ${player().length}；看板顯示 ${screen.view.rows.length} 列`);
    const { runLifeMarketSlot } = req('ui/life/LifeMarketRunner');
    let slot = 0;
    for (let season = 1; season <= 40; season++) {
        for (let i = 0; i < slots; i++) runLifeMarketSlot({ season: S.gameTime.totalSeasonsElapsed, slotSeq: ++slot, actors: S.roster.map((g: any) => ({ realId: g.id, sceneId: 'mkt_street' })) });
        await OPS.season.run(makeCtx(w, season + 1, {}, () => {}));
        if (season % 8 === 0) {
            await S.save();
            const a = JSON.stringify(S.marketListings), e = S.economySlice;
            const before = `${e?.marketListings?.length ?? 0}/${e?.marketRecords?.length ?? 0}`;
            S = (w = await boot(w.adapter, null)).S;
            const e2 = S.economySlice;
            out(`第 ${season} 季存讀檔：頂層掛單 ${JSON.parse(a).length} 筆逐筆相同=${a === JSON.stringify(S.marketListings)}；經濟區塊副本 掛單/紀錄 ${before} -> ${e2?.marketListings?.length ?? 0}/${e2?.marketRecords?.length ?? 0}`);
            const open = player().filter((l: any) => l.settledAt === null).length;
            out(`  已成交 ${player().length - open}，未成交 ${open}`);
        }
    }
    const byId = new Map(player().map((l: any) => [l.itemId, l]));
    const left: string[] = [], gone: string[] = [], buyers: Record<string, number> = {};
    for (const g of goods) {
        const l: any = byId.get(productItemIdOf(g.id));
        if (!l) gone.push(`${g.id}(${g.basePrice})`);
        else if (l.settledAt === null) left.push(`${g.id}(${g.basePrice})`);
        else { const k = l.buyerId.startsWith('npc:') ? 'NPC' : '武將'; buyers[k] = (buyers[k] || 0) + 1; }
    }
    out(`買家 ${JSON.stringify(buyers)}；赤字下架 ${gone.length}；40 季仍未賣出 ${left.length}: ${left.join(' ')}`);
    out('個人錢包 player=', S.economySlice?.personalGold.player, '最高武將', Math.max(...Object.entries(S.economySlice!.personalGold).filter(([k]) => k !== 'player').map(([, v]) => v as number)));
    process.exit(0);
})().catch((e) => { out(e.stack); process.exit(2); });
