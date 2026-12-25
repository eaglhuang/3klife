// 關在監獄的武將可以再用招賢館招募，同時在名冊與監獄。重現成功 exit 1。
import { boot, json, req, out } from './world';
import { OPS, makeCtx } from './ops';
(async () => {
    const w = await boot(null, { seed: 1 });
    const S = w.S, G = w.gacha;
    const { RecruitHallController, recruitHallAccess } = req('ui/core/RecruitHallController');
    const { PrisonerDisposalController } = req('ui/core/PrisonerDisposalController');
    // 打到招賢館解鎖（官職第 2 階）
    for (let i = 0; i < 600 && !recruitHallAccess(S.officerState.currentTier).allowed; i++) {
        await OPS.battle.run(makeCtx(w, i + 1, {}, () => {}));
        if (i % 6 === 5) await OPS.season.run(makeCtx(w, 9000 + i, {}, () => {}));
    }
    if (!recruitHallAccess(S.officerState.currentTier).allowed) { out('招賢館沒解鎖'); process.exit(2); }
    const ids: string[] = json('data/gacha-config').find((p: any) => p.poolId === 'hero-pool').candidateIds;
    const jailed = () => [...S.prison.pending.map((p: any) => p.record.targetUid), ...S.prison.prisoners.map((p: any) => p.targetUid)];
    // 抓一位 hero-pool 裡、尚未入冊的敵將（畫面上是打贏該關後自動進待處置）
    let id = jailed().find((x) => ids.includes(x));
    if (!id) { id = ids.find((x) => !S.roster.some((g: any) => g.id === x) && !jailed().includes(x)) as string; await S.capturePrisoner({ ...w.gens.find((g: any) => g.id === id) }); }
    const pow = new PrisonerDisposalController({ session: S, wallet: { gold: () => G.getCurrencyAmount('gold'), spendGold: (n: number) => G.spendCurrency('gold', n) }, t: (_k: string, f: string) => f });
    for (let n = 0; n < 40 && S.prison.pending.some((p: any) => p.record.targetUid === id); n++) {
        pow.open();
        for (let k = 0; k < 20 && pow.targetUid !== id; k++) pow.cycle(1);
        if (pow.select('imprison')) await pow.confirm();
    }
    G.grantCurrency('gold', 100000); // 省略攢錢過程
    const ctl = new RecruitHallController({
        candidates: () => ids.map((i) => w.gens.find((g: any) => g.id === i)).filter(Boolean),
        ownedIds: () => new Set(S.roster.map((g: any) => g.id)),
        gold: () => G.getCurrencyAmount('gold'), spendGold: (n: number) => G.spendCurrency('gold', n),
        recruit: async (g: any) => { await S.addGenerals([{ ...g }]); },
    });
    let recruited = false;
    for (let p = 0; p < ctl.pageCount && !recruited; p++, ctl.next()) {
        const row = ctl.pageGenerals().findIndex((g: any) => g.id === id);
        if (row >= 0) { recruited = await ctl.recruitRow(row); out(ctl.getFlowView().texts.noticeLabel); }
    }
    const inRoster = S.roster.some((g: any) => g.id === id);
    out(`${id}：招募成功=${recruited}，在名冊=${inRoster}，在監獄=${S.prison.prisoners.some((p: any) => p.targetUid === id)}`);
    if (S.prison.prisoners.some((p: any) => p.targetUid === id)) {
        const r = await S.persuadeImprisoned(id);
        out(`監獄內招降：${JSON.stringify({ ok: r?.ok, reason: r?.reason })}；可贖回報價=${JSON.stringify(S.ransomOfferOf(id))}`);
    }
    process.exit(inRoster && jailed().includes(id as string) ? 1 : 0);
})().catch((e) => { out(e.stack); process.exit(2); });
