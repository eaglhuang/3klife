// 玩家操作。每個操作照畫面端呼叫者的擋法（控制器能直接用就直接用控制器）。
// 回傳 'ok'（真的改到狀態）／'rej'（被規則拒絕）／'skip'（畫面上按不到：前提不成立）。
import { World, req, json, clock, mulberry } from './world';

export type R = 'ok' | 'rej' | 'skip';
export interface Ctx { w: World; rnd: () => number; ui: Record<string, any>; note: (s: string) => void }
const pick = <T>(c: Ctx, a: readonly T[]): T => a[Math.floor(c.rnd() * a.length)];
const int = (c: Ctx, lo: number, hi: number) => lo + Math.floor(c.rnd() * (hi - lo + 1));
const chance = (c: Ctx, p: number) => c.rnd() < p;
const alive = (c: Ctx): any[] => c.w.S.roster.filter((g: any) => g.status !== 'dead');
const gold = (c: Ctx) => c.w.gacha.getCurrencyAmount('gold');
const spendGold = (c: Ctx) => (n: number) => c.w.gacha.spendCurrency('gold', n);
const grantGold = (c: Ctx) => (n: number) => { c.w.gacha.grantCurrency('gold', n); };
const okf = (b: any): R => (b ? 'ok' : 'rej');
const api = (c: Ctx) => c.w.s.api;

const hostFake = () => ({ node: { active: false, isValid: true }, binder: undefined as any, last: null as any });

async function academyCtl(c: Ctx): Promise<any> {
    if (c.ui.academy) return c.ui.academy;
    const { AcademyFlowController } = req('ui/core/AcademyFlowController');
    const { AcademyApiClient } = req('ui/core/AcademyApi');
    const { ADMISSION_TOKEN_ID } = req('shared/item/ItemConfig');
    const { resolveHeirOrigin } = req('core/systems/nurture/AcademyHeirOrigin');
    const { isApiFail } = req('shared/api/ApiProtocol');
    const { attachSupportToCards, parseSupportCatalog } = req('core/systems/MentorSupportCatalog');
    const bridge = req('core/systems/SupportCardMentorBridge');
    const S = c.w.S, s = c.w.s;
    const enroll = hostFake(), session = hostFake(), other = hostFake();
    const graduated: any[] = [];
    const loadCards = async () => {
        await s.loadSupportCards?.();
        const cat = parseSupportCatalog(json('data/academy-support-cards'));
        const legacy = attachSupportToCards((await s.legacy?.getMentorCards()) ?? [], cat);
        const res = await s.api.query('item.list', {});
        if (isApiFail(res)) return legacy;
        return bridge.mergeMentorCards
            ? bridge.mergeMentorCards(legacy, bridge.supportRowsAsMentorCards(s.supportCardsConfig(), res.result.rows))
            : legacy;
    };
    const mount = (h: any) => async () => h;
    const ctl = new AcademyFlowController({
        childOrigin: (id: string) => resolveHeirOrigin(S.roster.find((g: any) => g.id === id)) ?? null,
        parentTactics: (id: string) => { const ch = S.roster.find((g: any) => g.id === id); return [ch?.fatherId, ch?.motherId].flatMap((p: string) => (p ? S.roster.find((g: any) => g.id === p)?.learnedTactics ?? [] : [])); },
        lastGraduate: () => S.lastAcademyGraduate,
        studentPersonality: (id: string) => S.roster.find((g: any) => g.id === id)?.personality?.type ?? '',
        mountEnrollHost: mount(enroll), mountSessionHost: mount(session), mountInterruptHost: mount(other), mountTacticReplaceHost: mount(other),
        apply: (h: any, v: any) => { h.last = v; }, bringToFront: (h: any) => { h.node.active = true; },
        lookup: () => (k: string) => k, toast: () => undefined,
        roster: () => S.roster,
        nurtureBlockReasons: (id: string) => s.nurture.checkStart(id).reasons,
        loadMentorCards: loadCards,
        lockedMentorIds: (id: string) => s.nurture.lockedMentorIdsForRetake(id),
        tokensLeft: () => S.itemCount(ADMISSION_TOKEN_ID),
        openShop: () => undefined,
        consumeToken: async () => !isApiFail(await s.api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: 1, sink: 'ENROLL' })),
        refundToken: async () => { await s.api.cmd('item.grant', { itemId: ADMISSION_TOKEN_ID, qty: 1, source: 'REFUND' }); },
        clanUuid: () => S.clanUuid, clanPrestigeTier: () => S.clanPrestigeTier,
        admissionTurn: () => S.gameTime.totalSeasonsElapsed,
        api: new AcademyApiClient(s.api), isActive: () => S.isAcademyActive,
        onGraduated: (snap: any) => { graduated.push(snap); },
    });
    await ctl.mount();
    c.ui.academy = { ctl, graduated, enroll, session };
    return c.ui.academy;
}

async function academyGraduate(c: Ctx): Promise<boolean> {
    const rec = c.w.S.getAcademyRecord();
    if (!rec?.committed?.graduated) return false;
    const { AcademyApiClient } = req('ui/core/AcademyApi');
    const r = await new AcademyApiClient(api(c)).graduate(rec.committed.childId);
    return !!r;
}

export const OPS: Record<string, { weight: number; run: (c: Ctx) => Promise<R> | R }> = {
    season: { weight: 0, run: async (c) => {
        const S = c.w.S, s = c.w.s;
        if (S.isAcademyActive) return 'skip';
        const { isYearEndDefenseDue } = req('core/systems/YearEndDefense');
        if (isYearEndDefenseDue(S.gameTime, S.yearEndDefenseYear)) {
            const pg = S.resolveLeadGeneralId(S.leadGeneralId ?? '');
            if (pg && S.checkDeployable(pg).eligible) {
                await S.recordBattle([pg], chance(c, 0.7) ? 'player-win' : 'enemy-win', { battleClaimId: 'y' + S.gameTime.totalSeasonsElapsed, defense: { moraleOnVictory: 5, playerGeneralsDown: chance(c, 0.2) } });
                c.note('年終守城');
            }
        }
        const { parseSeasonPayrollConfig } = req('core/economy/SeasonPayrollRule');
        await S.advanceSeason();
        S.reportTodayThree({ type: 'advance-season' });
        await S.planSeasonEndListings();
        await S.planSeasonEndNpcBuys(s.api);
        const cfg = parseSeasonPayrollConfig(json('data/season-payroll.provisional'));
        await S.settleSeasonPayroll(cfg);
        S.applySeasonEndGrainDelist(cfg);
        return 'ok';
    } },

    domesticTask: { weight: 6, run: async (c) => {
        const { DOMESTIC_TASK_IDS } = req('core/systems/DomesticTasks');
        return okf((await c.w.S.chooseDomesticTask(pick(c, DOMESTIC_TASK_IDS), grantGold(c))).ok);
    } },
    governor: { weight: 4, run: async (c) => {
        const { domesticSessionDeps } = req('ui/core/DomesticSessionDeps');
        const { DOMESTIC_TASK_IDS } = req('core/systems/DomesticTasks');
        const d = domesticSessionDeps(c.w.S, { t: (k: string) => k, choose: async (t: any) => c.w.S.chooseDomesticTask(t, grantGold(c)), tuning: () => ({}) });
        const x = c.rnd();
        if (x < 0.6) { const cands = d.candidates(); if (!cands.length) return 'skip'; const task = pick(c, DOMESTIC_TASK_IDS); const u = pick(c, cands) as any; c.note(`主事 ${task}=${u.id}`); return okf(d.assign(task, u.id)); }
        if (x < 0.7) return okf(d.assign(pick(c, DOMESTIC_TASK_IDS), null));
        if (x < 0.85) { const cands = d.magistrateCandidates(); if (!cands.length) return 'skip'; return okf(d.setMagistrate(chance(c, 0.2) ? null : (pick(c, cands) as any).id)); }
        d.setAutoMode(chance(c, 0.5)); return 'ok';
    } },
    upgrade: { weight: 2, run: (c) => {
        const { planTerritoryUpgrade } = req('core/systems/TerritoryUpgrade');
        const plan = planTerritoryUpgrade ? planTerritoryUpgrade(c.w.S.territoryLevel, c.w.S.pendingTerritoryLevel, c.w.S.military.food) : null;
        const ok = req('ui/scenes/lobby/LobbyRivalUpgrade').territoryUpgradeOf(c.w.S, spendGold(c));
        if (!ok) c.note(`升級失敗 ${plan?.reason ?? '黃金不足'} 金=${gold(c)} 糧=${c.w.S.military.food}`);
        return okf(ok);
    } },
    bankExchange: { weight: 3, run: async (c) => {
        const m = req('core/economy/BankExchangeModel');
        const range = json('data/gold-grain-rate.provisional')?.normalGrainPerGold ?? { min: 11, max: 11 };
        const rate = m.bankExchangeRateOf ? m.bankExchangeRateOf(range) : 11;
        const r = c.w.S.exchangeTreasuryGoldFood(chance(c, 0.5) ? 'gold-to-food' : 'food-to-gold', pick(c, [1, 10, 50, 100, 1000]), rate);
        if (r.ok) await c.w.S.save();
        return okf(r.ok);
    } },

    battle: { weight: 9, run: async (c) => {
        const S = c.w.S;
        const list = json('data/encounters').encounters ?? json('data/encounters');
        const enc: any = pick(c, list);
        const pg = S.resolveLeadGeneralId(enc.playerGeneralId);
        if (!pg || !S.roster.some((g: any) => g.id === pg) || !S.checkDeployable(pg).eligible) return 'skip';
        let lost = 0, food = 0;
        const inp = S.getSortieInput(pg);
        if (inp) { try { const st = req('core/systems/SortieDeploy').createSortieState(inp); lost = int(c, 0, Math.max(0, Math.min(st.poolMax, S.military.cityTroops))); food = int(c, 0, S.military.food); } catch { /* 沒帳本就不扣 */ } }
        const result = chance(c, 0.65) ? 'player-win' : chance(c, 0.85) ? 'enemy-win' : 'draw';
        const eg = c.w.gens.find((g: any) => g.id === enc.enemyGeneralId);
        c.note(`出戰 ${enc.id} 主將 ${pg} ${result}`);
        await S.recordBattle([pg], result, { stageId: enc.id, battleClaimId: 'b' + Math.floor(c.rnd() * 1e9), sortie: { lostTroops: lost, foodSpent: food }, performance: { [pg]: { kills: int(c, 0, 4), damageDealt: 500, damageTaken: 300, healing: 0 } }, encounterEnemyGeneralId: eg?.id ?? null });
        if (result === 'player-win') {
            const ids: string[] = req('core/systems/EncounterCaptive').captiveCandidateIds(enc, eg?.id ?? null);
            for (const id of ids) { const t = c.w.gens.find((g: any) => g.id === id); if (t && await S.capturePrisoner({ ...t })) { c.note(`俘虜 ${id}`); break; } }
        }
        return 'ok';
    } },
    captureRandom: { weight: 0, run: async (c) => {
        // 代表「打贏某一關抓到該關敵將」：只挑關卡資料裡出現過的敵將
        const S = c.w.S;
        const list = json('data/encounters').encounters ?? json('data/encounters');
        const id = (pick(c, list) as any).enemyGeneralId;
        const t = c.w.gens.find((g: any) => g.id === id);
        if (!t) return 'skip';
        c.note(`俘虜 ${id}`);
        return okf(await S.capturePrisoner({ ...t }));
    } },
    quickResolve: { weight: 3, run: async (c) => {
        // LobbyScene._runQuickSortie
        const S = c.w.S;
        const list = json('data/encounters').encounters ?? json('data/encounters');
        const usable = list.filter((e: any) => S.checkQuickResolve(e).allowed);
        if (!usable.length) return 'skip';
        const enc: any = pick(c, usable);
        const pg = S.resolveLeadGeneralId(enc.playerGeneralId);
        if (!pg || !S.roster.some((g: any) => g.id === pg) || !S.checkDeployable(pg).eligible) return 'skip';
        if (!(await S.spendQuickResolveUse(enc))) return 'rej';
        const { lifespanCommandForBattleKind } = req('core/systems/LifespanWiring');
        if (lifespanCommandForBattleKind?.(enc.battleKind)) await S.spendSiegeLifespan(pg);
        await S.recordBattle([pg], chance(c, 0.6) ? 'player-win' : 'enemy-win', { stageId: enc.id, offBoard: true });
        c.note(`極速決戰 ${enc.id}`);
        return 'ok';
    } },
    powDisposal: { weight: 6, run: async (c) => {
        const { PrisonerDisposalController } = req('ui/core/PrisonerDisposalController');
        const ctl = new PrisonerDisposalController({ session: c.w.S, wallet: { gold: () => gold(c), spendGold: (n: number) => spendGold(c)(n) }, translate: undefined, t: (_k: string, f: string) => f });
        if (!ctl.hasPending()) return 'skip';
        ctl.open(); for (let i = int(c, 0, 3); i > 0; i--) ctl.cycle(1);
        if (chance(c, 0.25)) { const g = await ctl.gift(); c.note('俘虜送禮'); return g?.ok ? 'ok' : 'rej'; }
        const d = pick(c, ['persuade', 'recruit', 'imprison', 'imprison', 'imprison', 'release']);
        if (!ctl.select(d)) return 'rej';
        const id = ctl.targetUid;
        const r = await ctl.confirm(); c.note(`處置 ${id} ${d} ${r?.ok}`);
        return okf(r?.ok);
    } },
    prisonCell: { weight: 4, run: async (c) => {
        const S = c.w.S;
        const { PrisonCellController } = req('ui/core/PrisonCellController');
        const ctl = new PrisonCellController({ session: S, grantGold: grantGold(c) });
        const rows = S.prison.prisoners;
        if (!rows.length) return 'skip';
        const e: any = pick(c, rows);
        const a = pick(c, ['visit', 'recruit', 'release', 'ransom']);
        if (a === 'recruit' && !e.target) return 'skip';
        if (a === 'ransom' && !S.ransomOfferOf(e.targetUid)) return 'skip';
        const before = JSON.stringify(S.prison.prisoners);
        await (ctl as any)[a](e.targetUid);
        c.note(`監獄 ${a} ${e.targetUid}`);
        return okf(before !== JSON.stringify(S.prison.prisoners));
    } },

    mission: { weight: 9, run: async (c) => {
        const S = c.w.S, ms = S.missionService;
        if (!ms) return 'skip';
        const b = ms.getBoard(); if (!b.ok) return 'skip';
        const open = b.value.missions.filter((m: any) => m.status !== 'ACTIVE');
        if (!open.length) return 'skip';
        const m: any = pick(c, open);
        const x = c.rnd();
        if (x < 0.15) return okf((await ms.recon({ requestId: S.nextMissionRequestId('recon'), missionId: m.id })).ok);
        if (x < 0.25) return okf((await ms.wait({ requestId: S.nextMissionRequestId('wait'), missionId: m.id })).ok);
        let ids: any = 'delegate';
        if (x < 0.75) { const cands = ms.getCandidates(m.id); if (!cands.ok) return 'skip'; const el = cands.value.filter((k: any) => k.block.length === 0); if (!el.length) return 'skip'; ids = [(pick(c, el) as any).generalId]; }
        const r = await ms.dispatch({ requestId: S.nextMissionRequestId('dispatch'), missionId: m.id, generalIds: ids });
        if (r.ok) c.note(`任務派遣 ${m.id} ${r.value.generalIds}`);
        return okf(r.ok);
    } },
    jobDispatch: { weight: 7, run: (c) => {
        const S = c.w.S;
        const rows = S.dispatchBoardRows(clock.now); const idle = S.dispatchIdleGenerals(clock.now);
        if (!rows.length) return 'skip';
        const row: any = pick(c, rows);
        const jobId = row.id ?? row.jobId ?? row.job?.id;
        const r = S.dispatchJobById(jobId, clock.now, idle.length && chance(c, 0.6) ? (pick(c, idle) as any).id : undefined);
        if (r.ok) { c.note(`打工派遣 ${jobId} ${r.generalName}`); void S.save(); }
        return okf(r.ok);
    } },
    jobSettle: { weight: 3, run: async (c) => {
        clock.now += int(c, 1, 30) * 3600000;
        const d = c.w.S.settleDispatchJobs(clock.now, grantGold(c));
        return d.length ? 'ok' : 'skip';
    } },
    nextDay: { weight: 3, run: async (c) => {
        clock.now += int(c, 1, 2) * 86400000;
        const S = c.w.S;
        S.recordLoginAt(clock.now, grantGold(c));
        S.claimDailySubsidy(clock.now, gold(c), grantGold(c));
        if (S.canClaimShrineOffering(clock.now)) await S.claimShrineOffering(clock.now);
        return 'ok';
    } },

    gacha: { weight: 4, run: async (c) => {
        const G = c.w.gacha, gens = c.w.gens;
        const n = chance(c, 0.3) ? 10 : 1;
        const x = c.rnd();
        try {
            if (x < 0.45) await G.performGoldSummon(n, gens);
            else if (x < 0.75) await G.performLocalGacha(pick(c, ['GENERAL_STANDARD_01', 'SUPPORT_CARD_01']), n, 150 * n, gens);
            else await G.performTicketSummon(n, gens);
        } catch (e) { if (/不足|insufficient|not enough|沒有|餘額/i.test((e as Error).message)) return 'rej'; throw e; }
        for (const entry of c.w.S.gachaMentorJournal) {
            const cat = req('core/systems/MentorSupportCatalog').parseSupportCatalog(json('data/academy-support-cards'));
            await c.w.s.legacy.addGachaMentors(entry.drawn, cat, entry.time, entry.poolId, (ev: any) => { if (ev.kind === 'overflow') G.grantCurrency('scorePoints', ev.scoreGain); });
            c.w.S.completeGachaMentorDraw(entry.id);
        }
        await c.w.S.save();
        return 'ok';
    } },
    recruit: { weight: 3, run: async (c) => {
        // 招賢館（LobbyScene._mountRecruitHall）：hero-pool 名將、官職階位解鎖、黃金
        const S = c.w.S;
        const { RecruitHallController, recruitHallAccess } = req('ui/core/RecruitHallController');
        if (!recruitHallAccess(S.officerState.currentTier).allowed) return 'skip';
        const ids: string[] = json('data/gacha-config').find((p: any) => p.poolId === 'hero-pool')?.candidateIds ?? [];
        const ctl = new RecruitHallController({
            candidates: () => ids.map((id) => c.w.gens.find((g: any) => g.id === id)).filter(Boolean),
            ownedIds: () => new Set(S.roster.map((g: any) => g.id)),
            gold: () => gold(c), spendGold: spendGold(c),
            recruit: async (general: any) => { await S.addGenerals([{ ...general }]); },
        });
        for (let i = int(c, 0, ctl.pageCount - 1); i > 0; i--) ctl.next();
        const row = int(c, 0, ctl.pageGenerals().length - 1);
        const t = ctl.pageGenerals()[row]; if (!t) return 'skip';
        const ok = await ctl.recruitRow(row);
        if (ok) c.note(`招賢館招募 ${t.id}`);
        return okf(ok);
    } },
    rescue: { weight: 2, run: async (c) => { const r = await c.w.S.performDungeonRescue(clock.now); if (r.ok) c.note(`尋訪 ${r.general.id}`); return okf(r.ok); } },
    mercenary: { weight: 3, run: async (c) => {
        const S = c.w.S;
        const x = c.rnd();
        if (x < 0.5) {
            const ids: string[] = chance(c, 0.5) ? S.trialHirePoolIds(c.w.gens.map((g: any) => g.id)) : S.femalePoolStatus(c.w.gens, clock.now).ids;
            const t = c.w.gens.find((g: any) => g.id === (ids.length ? pick(c, ids) : ''));
            if (!t) return 'skip';
            const r = await S.hireTrialMercenary(`merc-${clock.now}-${t.id}`, t); if (r.ok) c.note(`雇傭兵 ${t.id}`); return okf(r.ok);
        }
        const ms = S.mercenaries.mercenaries; if (!ms.length) return 'skip';
        const st: any = pick(c, ms.slice(0, 6));
        const t = c.w.gens.find((g: any) => g.id === st.generalId); if (!t) return 'skip';
        const r = await S.bondMercenaryToRoster(st.uid, t); if (r.ok) c.note(`結義入冊 ${t.id}`); return okf(r.ok);
    } },
    matchmaker: { weight: 2, run: (c) => {
        const offer = c.w.S.matchmakerOffer(); if (!offer.open || !offer.candidates.length) return 'skip';
        const r = c.w.S.enrollMatchmakerSpouse(int(c, 0, offer.candidates.length - 1)); if (r.ok) { c.note(`媒人 ${r.generalId}`); } return okf(r.ok);
    } },
    bonding: { weight: 5, run: async (c) => {
        const S = c.w.S, s = c.w.s;
        const { BondingSetupController } = req('ui/core/BondingSetupController');
        const ctl = new BondingSetupController({
            roster: { getAll: () => S.roster }, breeding: s.breeding, prepare: () => s.prepareBreeding(),
            persist: async () => { await S.save(); }, spendLifespan: (id: string, cmd: any) => S.spendLifespan(id, cmd),
            gold: () => gold(c), spendGold: spendGold(c), omenSeed: () => S.omenSeed(), recordBreeding: (r: any) => S.recordBreedingBirth(r),
            noteKinPair: (a: string, b: string, d: string) => S.noteKinPair(a, b, d), familySynergy: () => S.familySynergy,
            milestoneStage: () => S.displayStage, unlockStage: () => S.milestoneStage, factorDictionary: () => S.factorDictionary,
        });
        await ctl.open();
        for (let i = int(c, 0, 8); i > 0; i--) ctl.cycleFather(1);
        for (let i = int(c, 0, 8); i > 0; i--) ctl.cycleMother(1);
        if (!ctl.fatherId || !ctl.motherId || !ctl.getView().enabled?.btnConfirmBond) return 'skip';
        const res = await ctl.confirm();
        if (res.outcome === 'conceived' && res.child) { await S.recordBreedingRelations(res.father.id, res.mother.id, res.child.id); c.note(`結緣生子 ${res.child.id}`); return 'ok'; }
        return res.outcome === 'failed' ? 'ok' : 'rej';
    } },

    academyEnroll: { weight: 4, run: async (c) => {
        if (c.w.S.isAcademyActive) return 'skip';
        const a = await academyCtl(c);
        await a.ctl.openEnroll();
        if (!a.enroll.last?.enabled?.btnAcEnrollConfirm) { c.note(`鈕灰 ${a.enroll.last?.texts?.acEnrollChild} ${a.enroll.last?.texts?.acEnrollNotice}`); return 'rej'; }
        for (let i = int(c, 0, 4); i > 0; i--) await a.ctl.selectChild(1);
        let ok = await a.ctl.enroll();
        if (!ok && a.ctl.confirmSupportFormation) ok = await a.ctl.confirmSupportFormation();
        if (c.w.S.isAcademyActive) { c.note('入學 ' + c.w.S.getAcademyRecord().committed.childId); return 'ok'; }
        c.note('入學失敗 ' + (a.ctl as any)._notice + ' 券=' + c.w.S.itemCount('ITEM_ADMISSION_TOKEN'));
        return 'rej';
    } },
    academyPlay: { weight: 14, run: async (c) => {
        const S = c.w.S;
        if (!S.getAcademyRecord()) return 'skip';
        if (await academyGraduate(c)) { c.note('結業'); return 'ok'; }
        if (!S.isAcademyActive) return 'skip';
        const a = await academyCtl(c); const ctl = a.ctl;
        await ctl.openFromMenu();
        const turn0 = S.getAcademyRecord().committed.currentTurn;
        for (let i = int(c, 3, 14); i > 0 && S.getAcademyRecord() && !S.getAcademyRecord().committed.graduated; i--) {
            if (ctl.mode === 'settling') { await ctl.confirm(); continue; }
            if (ctl.mode === 'interrupt') { await ctl.resolveInterrupt(); continue; }
            const g: any = S.getAcademyRecord().committed.gimmickStatePayload ?? {};
            if (g.eventPending) { await ctl.pickEventOption(pick(c, ['A', 'B', 'C'])); continue; }
            if (g.debatePending) {
                if (!g.handCards?.length) await ctl.sessionAction('skip');
                else { for (let k = 0; k < Math.min(3, g.handCards.length); k++) await ctl.pickCard(k); await ctl.playDebate(); }
                continue;
            }
            const x = c.rnd();
            const stat = pick(c, ['str', 'int', 'lea', 'pol', 'cha']);
            if (x < 0.45) await ctl.act({ actionType: 'TRAIN', targetStat: stat });
            else if (x < 0.7) await ctl.act({ actionType: 'REST' });
            else if (x < 0.75) await ctl.eatCanteen();
            else if (x < 0.83) { ctl.openOuting(); await ctl.pickOuting(int(c, 0, 4)); ctl.closeOuting(); await ctl.sessionAction('outingresult'); }
            else if (x < 0.9) { ctl.openShop(); ctl.tapShop(pick(c, ['shopRowAct0', 'shopRowAct1', 'shopRowAct2'])); ctl.tapShop('shopClose'); await ctl.returnFromShop(); }
            else if (x < 0.95) { ctl.openSummerSelect(); await ctl.pickSummerPolicy(int(c, 0, 2)); ctl.closeSummerSelect(); }
            else await ctl.tapCourse(stat);
        }
        const rec = S.getAcademyRecord();
        if (rec?.committed.graduated && await academyGraduate(c)) { c.note('結業'); return 'ok'; }
        if (!rec || rec.committed.currentTurn !== turn0) return 'ok';
        delete c.ui.academy; // 畫面卡住時（含 O1）離開學府重進
        return 'rej';
    } },
    academyFinish: { weight: 0, run: async (c) => {
        // 換季前：學府修業中「下一季」被擋（LobbyScene._blockedByAcademy），玩家先把學府上完
        if (!c.w.S.isAcademyActive) return 'skip';
        for (let i = 0; i < 40 && c.w.S.isAcademyActive; i++) await OPS.academyPlay.run(c);
        if (c.w.S.isAcademyActive) { const r = c.w.S.getAcademyRecord().committed; c.note(`學府卡住 turn=${r.currentTurn} ${(c.ui.academy?.ctl as any)?._notice ?? ''}`); return 'rej'; }
        return 'ok';
    } },
    nurture: { weight: 0.4, run: async (c) => {
        const s = c.w.s, S = c.w.S;
        if (S.isAcademyActive) return 'skip';
        const kids = alive(c).filter((g: any) => s.nurture.checkStart(g.id).ok ?? s.nurture.checkStart(g.id).reasons.length === 0);
        if (!kids.length) return 'skip';
        const k: any = pick(c, kids);
        s.nurture.start(k.id);
        let n = 0;
        while (s.nurture.getSession(k.id)?.status === 'active' && n++ < 80) s.nurture.train(k.id, s.nurture.getSession(k.id).vigor < 45 ? 'rest' : pick(c, ['str', 'int', 'lea', 'pol', 'cha']));
        s.nurture.graduate(k.id); await S.save(); c.note(`培育 ${k.id}`);
        return 'ok';
    } },

    lifePractice: { weight: 6, run: async (c) => {
        const S = c.w.S, s = c.w.s;
        const { DEFAULT_LIFE_SKILLS } = req('core/life/LifeSkills');
        const cands = alive(c); if (!cands.length) return 'skip';
        const g: any = pick(c, cands);
        const skills: any[] = (DEFAULT_LIFE_SKILLS.skills ?? DEFAULT_LIFE_SKILLS);
        const sk: any = pick(c, skills);
        if (S.practiceRemaining(g.id) <= 0) return 'rej';
        const out = S.applyLifeSkillPractice(g.id, sk.id, { game: 'storytelling', outcome: pick(c, ['success', 'normal', 'fail']), bonusRatio: 1, exp: int(c, 1, 30) });
        if (!out.ok) return 'rej';
        if (out.productGrant) await s.api.cmd('item.grant', { itemId: out.productGrant.itemId, qty: out.productGrant.count, source: 'REWARD' });
        if (chance(c, 0.5)) { const t = S.gameTime; S.addPracticeWork({ recipeId: 'w_' + sk.id, name: '作品', score: int(c, 40, 100), generalId: g.id, skillId: sk.id, lv: out.levelAfter, familyName: '', year: t.currentYear, season: t.currentSeason }); }
        return 'ok';
    } },
    lifeWork: { weight: 4, run: (c) => {
        const S = c.w.S;
        const { LifeWorkDesk } = req('core/life/work/LifeWorkDesk');
        const { LifePurse } = req('core/life/work/LifePurse');
        const { LIFE_WORK } = req('core/life/work/LifeWork');
        const { whereaboutsOf } = req('core/life/LifeWhereabouts');
        const { seasonKeyOf } = req('core/life/LifeSkillPracticeQuota');
        const desk = new LifeWorkDesk({
            purse: new LifePurse({ read: () => S.economySlice, commit: (n: any) => S.commitEconomySlice(n) }), rng: c.rnd,
            isBusy: (id: string) => whereaboutsOf(id, S.occupancyHost.service.query(id), S.gameTime.totalSeasonsElapsed, clock.now, S.travel).away,
            quota: () => S.lifeWorkQuota, commit: (g: any, k: any, e: any, q: any) => S.commitLifeWork(g, k, e, q),
        });
        const g: any = pick(c, alive(c)); if (!g) return 'skip';
        const t = S.gameTime;
        const r = desk.work({ venueId: pick(c, Object.keys(LIFE_WORK.jobs)), worker: { generalId: g.id, personality: g.personality?.type ?? 'Loyal', levelOf: (k: string) => S.lifeSkills.levels(g.id)[k] ?? 0 }, seasonKey: seasonKeyOf(t.currentYear, t.currentSeason) });
        return okf(r.ok);
    } },
    lifeGift: { weight: 4, run: async (c) => {
        const S = c.w.S;
        const works = S.lifeWorks.allWorks().filter((w: any) => !w.heirloom);
        const cands = alive(c);
        if (!works.length || !cands.length) return 'skip';
        const r = await S.giftLifeWork((pick(c, cands) as any).id, (pick(c, works) as any).uid);
        return okf(r);
    } },
    marketList: { weight: 4, run: async (c) => {
        const rows = await c.w.S.playerStockedGoods(); if (!rows.length) return 'skip';
        const g: any = pick(c, rows);
        const r = await c.w.S.listPlayerGoods(g.goodId, int(c, 1, g.count), g.basePrice);
        return okf(r.ok);
    } },
    marketBuy: { weight: 4, run: async (c) => {
        const l = c.w.S.marketListings.filter((x: any) => x.settledAt === null && x.sellerId !== 'player');
        if (!l.length) return 'skip';
        return okf((await c.w.S.buyMarketListing((pick(c, l) as any).id)).ok);
    } },
    marketSlot: { weight: 3, run: (c) => {
        const { runLifeMarketSlot } = req('ui/life/LifeMarketRunner');
        const before = JSON.stringify(c.w.S.economySlice);
        runLifeMarketSlot({ season: c.w.S.gameTime.totalSeasonsElapsed, slotSeq: int(c, 1, 100000), actors: alive(c).slice(0, 6).map((g: any) => ({ realId: g.id, sceneId: 'mkt_street' })) });
        return before !== JSON.stringify(c.w.S.economySlice) ? 'ok' : 'skip';
    } },
    payrollGift: { weight: 3, run: async (c) => {
        const S = c.w.S;
        const owed = S.payrollPayees.filter((p: any) => p.arrears > 0 || p.warned);
        const goods = await S.playerStockedGoods();
        if (!owed.length || !goods.length) return 'skip';
        const r = await S.giftPayrollRelief((pick(c, owed) as any).id, (pick(c, goods) as any).goodId);
        return okf(r.ok);
    } },

    retire: { weight: 2, run: async (c) => {
        const { RetirementFlowController } = req('ui/core/RetirementFlowController');
        const S = c.w.S;
        const ctl = new RetirementFlowController({ roster: () => S.roster, retireGeneral: (id: string, o: any) => S.retireGeneral(id, o), hasEquippedGear: () => false });
        if (!ctl.candidates().length) return 'skip';
        for (let i = int(c, 0, 3); i > 0; i--) (ctl as any).cycle?.(1);
        await ctl.retire();
        const r = await ctl.retire(); c.note('退役');
        return okf(r === 'retired');
    } },
    jobChange: { weight: 2, run: async (c) => {
        const { JobChangeController } = req('ui/core/JobChangeController');
        const S = c.w.S;
        const ctl = new JobChangeController({ roster: { getAll: () => S.roster }, ordersOwned: () => S.itemCount('ITEM_JOB_CHANGE_ORDER'), changeJob: (i: string, k: any) => S.changeJob(i, k) });
        const el = ctl.eligibleGenerals(); if (!el.length) return 'skip';
        ctl.selectGeneral((pick(c, el) as any).id); ctl.selectSubClass(pick(c, ['Warrior', 'Scholar']));
        const r = await ctl.confirm(); return okf(r?.ok);
    } },
    useItem: { weight: 3, run: async (c) => {
        // 道具背包（LobbyStorageModel.bagHostOf + BagFlow）：只有 BAG_USABLE_ITEMS 有「使用」鈕，延壽丹要選人
        const S = c.w.S;
        const { BAG_USABLE_ITEMS } = req('ui/coreux/BagModel');
        const ids = BAG_USABLE_ITEMS.filter((k: string) => S.itemCount(k) > 0);
        if (!ids.length) return 'skip';
        const id: string = pick(c, ids);
        const before = JSON.stringify(S.inventory);
        if (id === 'ITEM_LONGEVITY_PILL') {
            const { LongevityPillController } = req('ui/core/LongevityPillController');
            const g: any = pick(c, alive(c).filter((x: any) => !x.isMentorCard)); if (!g) return 'skip';
            c.note(await new LongevityPillController({ session: S }).use(g.id, g.name));
        } else {
            const r: any = S.useItem(id, clock.now); c.note(`用道具 ${id} ${r.ok ? '' : r.reason}`);
        }
        const ok = before !== JSON.stringify(S.inventory);
        if (ok) await S.save();
        return okf(ok);
    } },
    shopBuy: { weight: 3, run: async (c) => {
        // 商城（LobbyShopPanels.ShopMainController）：玉買道具
        const { ShopMainController } = req('ui/core/ShopMainController');
        const { ITEM_SHOP_OFFERS } = req('core/systems/ItemShopPricing');
        const G = c.w.gacha, S = c.w.S;
        const shop = new ShopMainController({
            gems: () => G.getCurrencyAmount('gems'), owned: (id: string) => S.itemCount(id),
            spendGems: (n: number) => G.spendCurrency('gems', n),
            grant: async (itemId: string, qty: number) => { await api(c).cmd('item.grant', { itemId, qty, source: 'SHOP' }); },
        });
        shop.open();
        const i = int(c, 0, ITEM_SHOP_OFFERS.length - 1);
        const before = JSON.stringify(S.inventory) + G.getCurrencyAmount('gems');
        await shop.tapOffer(i);
        await shop.tapOffer(i); // 兩下才成交
        c.note(`商城 ${ITEM_SHOP_OFFERS[i].itemId}`);
        const ok = before !== JSON.stringify(S.inventory) + G.getCurrencyAmount('gems');
        if (ok) await S.save();
        return okf(ok);
    } },
    events: { weight: 8, run: async (c) => {
        const S = c.w.S; let did = 0;
        const w = { gold: () => gold(c), spendGold: spendGold(c) };
        if (S.pendingSeasonEvent) { const r = await S.resolveSeasonEvent(int(c, 0, 1), w); if (r.ok) did++; }
        if (S.seasonChronicle?.season >= 0 && chance(c, 0.6)) { const r = await S.resolveCityEncounter(int(c, 0, 1), w); if (r.ok) did++; await S.markSeasonChronicleRead(); }
        for (const r of S.mindMailbox()) if (chance(c, 0.5)) { await S.resolveMindRequest(r.id, chance(c, 0.6)); did++; }
        for (const e of S.pendingBloodlineEvents()) { const r = S.resolveBloodlineEvent(e.childId, e.eventId, pick(c, ((e as any).options ?? [{ id: 'a' }]) as any[]).id); if (r.ok) did++; }
        if (S.marriageProposal) { await S.respondMarriageProposal(chance(c, 0.6)); did++; }
        for (const id of S.idleProposalIds()) if (chance(c, 0.5)) { await S.answerIdleProposal(id, chance(c, 0.7)); did++; }
        for (let i = 0; i < S.lineageQueue?.length && i < 3; i++) { const m: any = S.lineageQueue[0]; if (m.kind === 'grasp') await S.chooseGrasp(pick(c, ['book', 'sword', 'abacus', 'seal'])); else await S.dismissComingOfAge(); did++; }
        return did ? 'ok' : 'skip';
    } },
    wish: { weight: 4, run: async (c) => {
        // LobbyWishOfferPanels / WishAltarController
        const S = c.w.S;
        const { WISH_ITEMS } = req('core/systems/WishPool');
        const x = c.rnd();
        let ok = false;
        if (x < 0.45) { const it: any = pick(c, WISH_ITEMS); const r = S.startWish(it.itemId, clock.now); c.note(`許願 ${it.itemId} ${r.reason ?? ''}`); ok = r.ok; }
        else if (x < 0.65) { const act = S.wishPool.activeWishes; if (!act.length || !S.itemCount('ITEM_WISH_SPEED_CARD')) return 'skip'; ok = S.speedUpWish((pick(c, act) as any).wishId, int(c, 1, 3), clock.now) > 0; }
        else { clock.now += int(c, 1, 48) * 3600000; ok = S.claimWishes(clock.now).length > 0; if (!ok) return 'skip'; }
        if (ok) await S.save();
        return okf(ok);
    } },
    tournament: { weight: 2, run: (c) => {
        const S = c.w.S; const x = c.rnd();
        if (x < 0.3) return okf(S.registerTournament(clock.now)?.ok);
        if (x < 0.8) return okf(S.playTournament(clock.now)?.ok);
        const r: any = S.claimTournamentRewards(clock.now, grantGold(c)); return r.length ? 'ok' : 'skip';
    } },
    extreme: { weight: 2, run: async (c) => {
        const S = c.w.S;
        if (chance(c, 0.5)) { const r = await S.startExtremeTask(clock.now); if (!r.ok) return 'rej'; const pg = S.resolveLeadGeneralId(S.leadGeneralId ?? ''); if (pg && S.checkDeployable(pg).eligible) await S.recordBattle([pg], chance(c, 0.6) ? 'player-win' : 'enemy-win', { stageId: S.extremeTaskStatus(clock.now).activeStageId ?? S.extremeTaskStatus(clock.now).stageId }); return 'ok'; }
        const r: any = await S.claimExtremeTaskRewards(grantGold(c)); return r && (r.length ?? r.ok) ? 'ok' : 'skip';
    } },
    seasonPass: { weight: 1, run: async (c) => {
        const S = c.w.S; const x = c.rnd();
        if (x < 0.5) { await S.mockSeasonPassLevelUp(); return 'ok'; }
        if (x < 0.6) { await S.mockUnlockSeasonPassPremium(); return 'ok'; }
        return (await S.claimAllSeasonPass()).length ? 'ok' : 'skip';
    } },
    social: { weight: 4, run: async (c) => {
        const S = c.w.S;
        const x = c.rnd();
        const lead = S.leadGeneralId; const others = alive(c).filter((g: any) => g.id !== lead);
        if (x < 0.25 && lead && others.length >= 2) { const ids = [lead, (pick(c, others) as any).id, (pick(c, others) as any).id]; const r = await S.formSwornPact(chance(c, 0.5) ? ids : ids.slice(0, 2)); return okf(r.ok); }
        if (x < 0.5 && lead && others.length) { const { } = {}; const cfg: any = S.oathConfig; const wines = Object.keys(cfg?.wines ?? cfg?.banquet?.wines ?? {}); if (!wines.length) return 'skip'; const r = await S.holdWineBanquet(pick(c, wines), lead, (pick(c, others) as any).id); return okf(r.ok); }
        if (x < 0.6) { const f = alive(c).filter((g: any) => g.gender === '女'); if (!f.length) return 'skip'; const id = (pick(c, f) as any).id; if (S.isSpouse(id) || S.bondAffinityOf(id) < S.bondMarriageThreshold(id)) return 'skip'; const r = S.enrollBondSpouse(id); if (r.ok) { await S.save(); c.note('結緣納配偶 ' + id); } return okf(r.ok); }
        if (!others.length) return 'skip';
        await S.toggleFavorite((pick(c, others) as any).id); return 'ok';
    } },
    lead: { weight: 2, run: async (c) => {
        const S = c.w.S; const d = S.getDeployableGenerals(); if (!d.length) return 'skip';
        return okf(await S.setLeadGeneral((pick(c, d) as any).id));
    } },
    // 以下只在 --profile=life 使用（weight 0）
    lifeSell: { weight: 0, run: async (c) => {
        const { loadMarketSellRows, sellMarketItem } = req('ui/life/LifeMarketSellController');
        const rows = await loadMarketSellRows(api(c)); if (!rows.length) return 'skip';
        const row: any = pick(c, rows);
        const r = await sellMarketItem(api(c), row.itemId, int(c, 1, row.qty));
        if (r.ok) { await c.w.S.save(); return 'ok'; }
        c.note(r.messageKey); return 'rej';
    } },
    lifeBank: { weight: 0, run: (c) => OPS.bankExchange.run(c) },
    lifeTalk: { weight: 0, run: (c) => {
        // 生活圈抓放搭話（LifeProtoScene：applyFriendshipAction('life_grab_talk')）
        const g: any = pick(c, alive(c)); if (!g) return 'skip';
        const before = JSON.stringify(c.w.S.createSnapshot(new Date(0)));
        c.w.S.applyFriendshipAction('life_grab_talk', g.id);
        return before !== JSON.stringify(c.w.S.createSnapshot(new Date(0))) ? 'ok' : 'skip';
    } },
    lifeBond: { weight: 0, run: async (c) => {
        // 生活圈求親（LifeProtoScene）：好感到門檻才提親，成功入配偶，失敗扣好感
        const S = c.w.S;
        const f = alive(c).filter((g: any) => g.gender === '女' && !S.isSpouse(g.id));
        if (!f.length) return 'skip';
        const id = (pick(c, f) as any).id;
        if (S.bondAffinityOf(id) < S.bondMarriageThreshold(id)) return 'skip';
        const joined = chance(c, 0.6) && S.enrollBondSpouse(id).ok;
        if (!joined) S.giftFemale(id, -5);
        else { c.note('成親 ' + id); await S.save(); }
        return 'ok';
    } },
    lifeMail: { weight: 0, run: async (c) => {
        const S = c.w.S; const rows = S.mindMailbox(); if (!rows.length) return 'skip';
        await S.resolveMindRequest((pick(c, rows) as any).id, chance(c, 0.6)); return 'ok';
    } },
    save: { weight: 1, run: async (c) => { await c.w.S.save(); return 'ok'; } },
    reload: { weight: 0, run: () => 'skip' },
};

export function makeCtx(w: World, sub: number, ui: Record<string, any>, note: (s: string) => void): Ctx {
    return { w, rnd: mulberry(sub), ui, note };
}
