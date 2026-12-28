# 用法：python3 mkdrv.py <OldSaveGen.ts> <輸出 zzFlagDrv.ts>
import sys
t=open(sys.argv[1]).read()
def rep(a,b):
    global t
    assert t.count(a)==1,a; t=t.replace(a,b)
rep('const rand = seeded(20261227);','const rand = seeded(Number(process.env.TEN_SEED || 20261227));')
rep("    // ── 戰鬥 ──\n", r'''    // ── r9 開關 ──
    const FL = new Set((process.env.FL || '').split(',').filter(Boolean));
    const on = (k: string) => FL.has(k);
    const A = '../assets/scripts/';
    const used: Record<string, number> = {}; const bad: string[] = []; const flog: string[] = [];
    const hit = (k: string, n = 1) => { used[k] = (used[k] ?? 0) + n; };
    const URLQ: Record<string, string> = { tea: 'teaBrew', intel: 'intelForecast', worldreport: 'worldSeasonReport', namepick: 'sortieNamePick', figure: 'figureStory' };
    const search = '?' + Object.entries(URLQ).filter(([k]) => on(k)).map(([, q]) => q + '=1').concat(on('pity') ? [] : ['limitedPity=0']).join('&');
    (global as any).location = { search };
    require(A + 'core/systems/PreviewUrl').setPreviewUrlSwitches(true);
    require(A + 'core/storage/FuMergeMigration').setFuMergeForTest(on('fumerge'));
    require('../assets/resources/data/child-audit-story.json').enabled = on('childaudit');
    require('../assets/resources/data/child-look-story.json').enabled = on('childlook');
    require('../assets/resources/data/year2-letters.json').enabled = on('year2');
    if (on('meetlines')) require(A + 'core/systems/FirstYearFlow').configureFirstYearFlow({ firstYearMeetLines: true });
    require(A + 'ui/life/LifeSwornModel').setSwornStreetEnabled(on('sworn'));
    require(A + 'battle/shared/UltFreezeGate').ULT_FREEZE_SWITCH.enabled = on('ultfreeze');
    scene._localGachaService?.setLimitedHardPity?.(require(A + 'core/gacha/GachaRewardFlag').limitedHardPityEnabled(true, search));
    const bag = async () => { const r: any = await services().api.cmd('item.list', { holder: require(A + 'shared/item/ItemConfig').HOUSEHOLD_HOLDER, container: require(A + 'shared/item/ItemConfig').DEFAULT_CONTAINER_ID }); const m: Record<string, number> = {}; for (const x of r.result?.rows ?? []) m[x.itemId] = (m[x.itemId] ?? 0) + x.quantity; return m; };
    const money = () => { const r = res(); return { silver: r.silver, gold: r.gold, food: r.food }; };
    const expect = (name: string, a: any, b: any) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${name}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
    const exercise = async (Y: number, S: number) => {
        const tag = `Y${Y}S${S}`;
        const step = async (k: string, fn: () => any) => { try { await fn(); } catch (e: any) { errors.push(`new:${k} ${tag} ${String(e.stack ?? e).slice(0, 300)}`); } };
        if (require(A + 'ui/life/LifeGranaryModel').LIFE_GRANARY_ENABLED) await step('granary', async () => {
            const G = require(A + 'ui/life/LifeGranaryModel');
            const P = require(A + 'core/economy/LifeProductStock');
            const goods = Array.from(P.DEFAULT_LIFE_GOODS.values()) as any[];
            // 捷徑：先發 3 件食物成品（真流程由生活手藝產出）
            const F = require(A + 'core/economy/FoodGrainRecord');
            const good = goods.find((g) => F.foodGrainRateFor(g.id, S) !== undefined && P.resolveFoodDispositions([{ goodId: g.id, count: 1 }]).entries?.[0]?.policy === 'toGrain');
            const itemId = P.productItemIdOf(good.id, P.DEFAULT_PRODUCT_STOCK_CONFIG);
            const gr: any = await services().api.cmd('item.grant', { itemId, qty: 3, source: 'SYSTEM' });
            if (!gr.ok) { flog.push(tag + ' granary grant ' + JSON.stringify(gr).slice(0, 120)); return; }
            const m = session.military; const cap = (m as any).foodCap ?? (m as any).cityFoodCap ?? m.food + 100000;
            const rows = await G.loadGranaryRows(services().api, { food: m.food, cap, season: S });
            const row = rows.find((r: any) => r.itemId === itemId); if (!row) { flog.push(tag + ' granary 無列'); return; }
            const n = Math.min(2, row.maxCount); const b = money(); const i0 = await bag();
            const r = await G.exchangeGranaryFood(services().api, { food: session.military.food, cap, season: S }, row, Math.max(1, n), session);
            flog.push(`${tag} granary cap=${cap} food=${b.food} ${JSON.stringify(r)}`);
            if (r.ok) { hit('granary'); expect('糧倉糧草 ' + tag, session.military.food, b.food + r.grain); expect('糧倉件數 ' + tag, (await bag())[itemId] ?? 0, i0[itemId] - r.exchanged); }
            else expect('糧倉失敗不扣 ' + tag, await bag(), i0);
        });
        if (require(A + 'ui/life/LifeMarketBoardModel').MARKET_BOARD_ENABLED) await step('market', async () => {
            const M = require(A + 'ui/life/LifeMarketBoardModel');
            const GS = require(A + 'core/economy/GroceryShopController');
            const C = require(A + 'core/economy/GroceryShopModel'); const SP = require(A + 'core/economy/SeasonalPriceDrift');
            const ctl = new GS.GroceryShopController({ holdActionSaves: () => session.holdActionSaves(), cfg: C.parseGroceryShopConfig(data('data/grocery-shop')), seasonCfg: SP.parseSeasonalPriceConfig(data('data/seasonal-price-drift.provisional')), wallet: { balance: () => silver(), spend: () => false, credit: () => {} }, season: () => S, getSave: () => session.groceryMarket, setSave: () => { bad.push('market 寫入了存檔'); }, grantItem: async () => false, removeWork: () => false, works: () => [], festival: () => null });
            const b = money(); const i0 = await bag();
            const rows = await M.loadMarketBoardRows(services().api, ctl.buyRows());
            const lines = M.buildMarketBoardLines(rows, (k: string) => T(k));
            if (lines.length) hit('market', lines.length); else flog.push(tag + ' market 0 列');
            expect('行情唯讀 ' + tag, [money(), await bag()], [b, i0]);
        });
        if (require(A + 'ui/life/LifeShopNameModel').SHOP_PROMO_ENABLED) await step('promo', () => {
            const N = require(A + 'ui/life/LifeShopNameModel');
            if (N.seasonPromoFor(N.parseShopNames(data('data/life-shop-names')), S, 'zh-TW')) hit('promo'); else flog.push(tag + ' promo null');
        });
        if (require(A + 'core/systems/life/TeaBrewFlag').teaBrewEnabled(true, search)) await step('tea', () => {
            const W = require(A + 'ui/life/TeaBrewWiring'); const TB = require(A + 'core/systems/life/TeaBrewing');
            const cfg = data('data/life/tea-brewing'); const abs = session.gameTime.totalSeasonsElapsed;
            const port = { season: () => abs, lifeStreetDay: (x: number) => session.lifeStreetDay(x), recordLifeStreetVisit: (x: number, id: string, v: string, c: number) => session.recordLifeStreetVisit(x, id, v, c) };
            const b = money(); const c0 = W.teaBrewCount(port, cfg);
            const out = TB.settleTeaBrew(cfg, { leafId: cfg.leaves[0].id, wantTaste: cfg.leaves[0].taste, waterTemp: cfg.leaves[0].idealTemp[0], steepMs: cfg.leaves[0].steep.good[0], isFirstBrew: W.teaBrewIsFirst(port, cfg) });
            W.recordTeaBrew(port, cfg, out.reward);
            expect('泡茶次數 ' + tag, W.teaBrewCount(port, cfg), c0 + 1); expect('泡茶錢糧 ' + tag, money(), b); hit('tea');
        });
        if (require(A + 'ui/coreux/IntelPurchaseModel').intelForecastFlagged(true, search)) await step('intel', async () => {
            const M = require(A + 'ui/coreux/IntelPurchaseModel'); const IS = require(A + 'core/systems/IntelService');
            const port = require(A + 'ui/scenes/lobby/LobbyRivalModel');
            const make = Object.values(port).find((f: any) => typeof f === 'function' && /intelPort|IntelPort|intelShopPort/i.test(f.name)) as any;
            const P = make ? make() : { silver: async () => silver(), pay: async (n: number) => (await services().api.cmd('wallet.spend', { currency: 'silver', amount: n, reason: 'INTEL' })).ok, save: () => session.worldStageSave, nextSeason: () => session.nextSeasonIndex, locale: () => 'zh-TW' };
            const list: any[] = (session as any).rivals.nations;
            const tier = IS.listIntelTiers()[0]; const b = money(); const had = silver();
            const r = await M.purchaseIntel(P, list, {}, list.find((n: any) => !n.fallen).id, tier.id);
            flog.push(`${tag} intel silver=${had} cost=${tier.cost} ${r.ok ? 'ok' : r.reason}`);
            if (r.ok) { hit('intel'); expect('打聽扣銀 ' + tag, money(), { ...b, silver: b.silver - tier.cost }); } else expect('打聽失敗不扣 ' + tag, money(), b);
        });
        if (require(A + 'core/world/WorldReportFlags').worldSeasonReportOn()) await step('worldreport', () => {
            const R = require(A + 'core/world/WorldReportSeason'); const V = require(A + 'ui/world/WorldSeasonReportReading');
            const ev = session.peekLordWorldEvents(); const pick = R.pickSeasonReport(ev, session.seasonsElapsed, { lordName: (x: string) => x, cityName: (x: string) => x });
            if (pick.show) { V.seasonReportReading(pick, (k: string) => T(k), '返回'); hit('worldreport'); } else flog.push(`${tag} worldreport 無事件(${ev.length})`);
        });
        if (on('sworn')) await step('sworn', async () => {
            const M = require(A + 'ui/life/LifeSwornModel'); const G = require(A + 'core/systems/AdultGate');
            const lead = session.leadGeneralId; const b = money();
            for (const g of session.roster) {
                if (!M.swornEntryVisible(lead, g.id, G.isAdultId)) continue;
                const r: any = await session.formSwornPact([lead, g.id]);
                if (r.ok) { hit('sworn'); break; }
                flog.push(`${tag} sworn ${g.id} ${r.reason}`); break;
            }
            expect('結義錢糧 ' + tag, money(), b);
        });
        if (on('meetlines')) await step('meetlines', () => {
            const F = require(A + 'core/dialogue/FirstYearMeetLines');
            const lk = F.meetLookupFrom((k: string) => String(zh[k] ?? k));
            for (const id of F.FIRST_YEAR_ONLY_MEET_IDS) if (F.firstYearOnlyMeetLineText(id, false, true, lk)) hit('meetlines');
        });
        if (on('year2')) await step('year2', async () => {
            // 捷徑：回合數強制填 99（真流程在第二年學府回合）
            const Y2 = require(A + 'core/systems/Year2Letters'); const D = require(A + 'ui/scenes/lobby/Year2LetterDesk');
            const letter = Y2.dueYear2Letter(Y2.YEAR2_LETTER_TABLE, 99, session.storyAuthority().meta().seen);
            if (!letter) return;
            const b = money();
            if (await new D.Year2LetterDesk({})._claim(letter, 0)) hit('year2'); else flog.push(tag + ' year2 claim false');
            expect('二年信錢糧 ' + tag, money(), b);
        });
        if (on('namepick') && !require(A + 'ui/components/SortieNamePickPanel').sortieNamePickEnabled(true, search)) bad.push('namepick 未開');
        // 每季存讀檔一致
        await session.save();
        const a = session.createSnapshot(new Date(0)); await session.load(); const c = session.createSnapshot(new Date(0));
        for (const k of Object.keys({ ...(a as any), ...(c as any) })) if (stable((a as any)[k]) !== stable((c as any)[k])) bad.push(`存讀檔 ${tag}.${k}: ${stable((a as any)[k])?.slice(0, 90)} -> ${stable((c as any)[k])?.slice(0, 90)}`);
        const m = money(); for (const [k, v] of Object.entries(m)) if (!Number.isFinite(v) || (v as number) < 0) bad.push(`${tag} ${k}=${v}`);
    };

    // ── 戰鬥 ──
''')
rep("        ctrl.setDelegateEnabled(true);\n", """        ctrl.setDelegateEnabled(true);
        if (on('delegate')) { ctrl.delegateTallyEnabled = true; ctrl.delegateTallyHand = L.delegateTallyHandOf(L.buildTallyCards()); hit('delegateHand', ctrl.delegateTallyHand.length); }
        const handBefore = ctrl.delegateTallyHand?.length ?? 0;
""")
rep("        // 出征（子嗣能上陣時", "        await exercise(Y, S);\n        // 出征（子嗣能上陣時")
rep("const stable = (o: any)", "const stable = (o: any)") if False else None
rep("return { heirLog, fy: FY,", "return { used, bad, flog, heirLog, fy: FY,")
# stable 移到 exercise 前可用
s="    const stable = (o: any) => JSON.stringify(o, (k, v) => /savedAt|updatedAt|timestamp|lastSeen|At$/i.test(k) ? undefined : v);\n"
rep(s,''); s=s.replace("undefined : v);","undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v);"); rep("    // ── r9 開關 ──\n", s+"    // ── r9 開關 ──\n")
rep("            for (const g of session.roster) {\n                if (!M.swornEntryVisible", "            // 捷徑：先把主公對成年人的好感灌高，走成功路徑\n            const FS = require(A + 'core/services/FriendshipService');\n            for (const g of session.roster) if (g.id !== lead) FS.FriendshipService.getInstance().addPair(lead, g.id, 100, 'qa-shortcut');\n            for (const g of session.roster) {\n                if (!M.swornEntryVisible")
rep("        while (result === 'ongoing' && turns < 60) {", "        const handStart = ctrl.delegateTallyHand?.length ?? 0;\n        while (result === 'ongoing' && turns < 60) {")
rep("        const handBefore = ctrl.delegateTallyHand?.length ?? 0;\n", "")
rep("        await exercise(Y, S);\n", "        await exercise(Y, S);\n")
rep("        return { id: encounter.id, lead: pg.id, result, turns };", "        if (on('delegate')) hit('delegateReleased', handStart - ctrl.delegateTallyHand.length);\n        return { id: encounter.id, lead: pg.id, result, turns };")
rep("        await exercise(Y, S);\n", "        // CHILD=1 捷徑：第二年春直接補『冬夜襲已過、祖茂卡看過』讓託付孩子入冊（兩組都做）\n        if (process.env.CHILD && Y === 2 && S === 1) {\n            const F = require('../assets/scripts/core/systems/FirstYearFlow'); const se = session as any;\n            const { seasonStoryId } = require('../assets/scripts/core/systems/SeasonStoryEvents');\n            se._clearedStageIds.push(F.FIRST_YEAR_WINTER_RAID_ID); se._storyMeta.seen[seasonStoryId(F.FIRST_YEAR_ZUMAO_CARD.id)] = true;\n            const nm = session.enrollEntrustedChild({ male: '祖念', female: '祖晴' }); if (!nm) bad.push('託付孩子未入冊');\n        }\n        await exercise(Y, S);\n")
open(sys.argv[2],'w').write(t)
