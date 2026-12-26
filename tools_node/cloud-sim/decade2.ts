/** 十年走一遍：新存檔、真的 GameSession、40 季；只換季與看狀態（不模擬玩家花錢、出任務）。 */
import { readFileSync } from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { BloodlineGraph } from '../../assets/scripts/core/services/BloodlineGraph';
import { BreedingService } from '../../assets/scripts/core/services/BreedingService';
import { NurtureService } from '../../assets/scripts/core/services/NurtureService';
import { UnveilingService } from '../../assets/scripts/core/services/UnveilingService';
import { STARTER_CORE_GENERAL_ID } from '../../assets/scripts/core/services/StarterRosterService';
import { battleStatOf } from '../../assets/scripts/core/systems/StatLayers';
import { listDeployable } from '../../assets/scripts/core/systems/BattleRoster';
import { boot, runBattle, readJson, out } from './battle-core';
import { TROOPS } from './loadouts';
import { strongestInvader } from '../../assets/scripts/core/systems/YearEndDefense';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';
const ROOT = path.join(__dirname, '..', '..');
const generals = JSON.parse(readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8'));
(async () => {
    await boot(); console.log = (...x: any[]) => out(x.join(' '));
    const seed = Number(process.argv.includes('--seed') ? process.argv[process.argv.indexOf('--seed') + 1] : 5);
    const store = new MemoryStorageAdapter();
    const roster = new InMemoryRosterStore();
    const session = new GameSession(seed);
    session.setRosterStore(roster);
    session.setSaveService(new PlayerSaveService(store));
    session.setAutoSave(false);
    let a = seed; session.setRandomSource(() => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; });
    await session.startNewGameWithStarters(seed, generals, { beautyGeneralId: 'diao-chan' });
    session.configureFamily(readJson('data/family-config'));
    session.configureOccupancyMatrix(readJson('data/occupancy-matrix'));
    const payroll = parseSeasonPayrollConfig(readJson('data/season-payroll.provisional'));
    const random = session.randomSource;
    const graph = BloodlineGraph.getInstance(); graph.clear();
    const breeding = new BreedingService(roster, graph, { random, currentSeason: () => session.gameTime.totalSeasonsElapsed });
    breeding.syncGraphFromRoster();
    const nurture = new NurtureService(roster, { random, currentSeason: () => session.gameTime.totalSeasonsElapsed, currentMode: () => session.gameTime.currentMode, adultTemplateOf: (id: string) => session.adultTemplateOf(id) });
    const unveiling = new UnveilingService(roster, random);
    const mother: any = roster.getAll().find((g: any) => g.id === 'diao-chan');
    console.log('開局紅顏', mother?.id, mother?.age);
    let childId: string | null = null; let graduatedAt = -1;
    const act = () => {
        if (!childId) {
            const el = breeding.checkEligibility(STARTER_CORE_GENERAL_ID, mother.id);
            if (el.ok) { const r: any = breeding.breed(STARTER_CORE_GENERAL_ID, mother.id); console.log('  結緣', session.gameTime.totalSeasonsElapsed, r.outcome, r.child?.id ?? ''); if (r.outcome === 'conceived') childId = r.child.id; }
            else console.log('  結緣不行', el.reasons.join(','));
        }
        if (childId && graduatedAt < 0) {
            const c: any = roster.getAll().find((g: any) => g.id === childId);
            if (c?.fate && !c.fate.choice) { unveiling.choose(childId, 'accept' as any); console.log('  開獎並順應', c.age, '歲'); }
            const chk = nurture.checkStart(childId, []);
            if (chk.eligible) {
                nurture.start(childId, []);
                let turns = 0;
                while (nurture.getSession(childId) && (nurture.getSession(childId) as any).status !== 'completed' && turns < 80) {
                    const ses: any = nurture.getSession(childId); let ok = false;
                    for (const a of [(['str', 'int', 'lea', 'pol', 'cha'] as any[])[turns % 5], 'rest' as any]) { try { nurture.train(childId, ses.vigor < 30 ? 'rest' : a); ok = true; break; } catch (e: any) { if (!(act as any).err) { console.log('  train 錯', e.message); (act as any).err = 1; } } }
                    if (!ok) break; turns += 1;
                }
                try { nurture.graduate(childId); graduatedAt = session.gameTime.totalSeasonsElapsed; const g: any = roster.getAll().find((x: any) => x.id === childId); console.log('  畢業 S' + graduatedAt, '年齡', g.age, '評等', g.graduationRating, '回合', turns, '出戰', JSON.stringify(session.checkDeployable(childId))); } catch (e: any) { console.log('  畢業失敗', e.message, '回合', turns); }
            } else if (c && c.age >= 5 && !(act as any)['w' + session.gameTime.totalSeasonsElapsed]) console.log('  還不能培育', chk.reasons.join(','), '模式', session.gameTime.currentMode);
        }
    };
    const s: any = session;
    const row = (season: number) => {
        const r: any[] = session.roster as any;
        const kids = r.filter((g) => g.id === 'child_starter_seedling' || g.id === childId);
        const can = (g: any) => session.checkDeployable(g.id);
        console.log(`S${season} Y${Math.floor(season / 4) + 1} 錢=${s._missionWallet?.balance ?? '?'} 糧=${session.military?.food} 兵=${session.military?.cityTroops} 武將=${r.length} 可出戰=${listDeployable(r as any).length} 死=${r.filter((g) => g.status === 'dead').length} | ${kids.map((g) => `${g.id}:${g.age}歲${can(g).eligible ? '可出戰' : '✗' + can(g).reasons}${g.status && g.status !== 'active' ? '/' + g.status : ''}${g.fate ? '/fate' : ''}${g.graduationRating ? '/畢業' + g.graduationRating : ''}`).join(' ; ')}`);
    };
    const money = () => { const l: any = session.silverLedger; return `銀=${l.silverBalance()} 府庫金=${session.treasuryGold} 糧=${session.military?.food} 兵=${session.military?.cityTroops} 名冊=${(session.roster as any[]).length}人`; };
    const STAGES: string[] = readJson('data/stage-season-schedule').stageOrder; const encounters: any[] = readJson('data/encounters').encounters;
    let cleared = 0; const tally = { w: 0, l: 0, dw: 0, dl: 0 };
    const fight = async (encId: string, k: number, defense: boolean) => {
        const e = encounters.find((x) => x.id === encId); const lead = session.resolveLeadGeneralId(e.playerGeneralId);
        const enemy = defense ? strongestInvader((session as any)._rivals, session.rivalRulerIds)?.generalId ?? (strongestInvader((session as any)._rivals, session.rivalRulerIds) as any)?.commanderId ?? e.enemyGeneralId : e.enemyGeneralId;
        const spec: any = { player: lead, enemy, difficulty: 'normal', encounter: encId, cityTroops: session.military?.cityTroops, real: { deployCost: false, leadStats: false }, troops: TROOPS['混編'] };
        let res = ''; try { res = (await runBattle({ ...spec, seed: seed * 1000 + k })).result; } catch (err: any) { return `模擬失敗:${err.message}`; }
        const win = res === 'player-win';
        if (lead !== 'zhang-fei') out('  主將不能出戰 ' + session.checkDeployable('zhang-fei').reasons.join(','));
        try { await session.recordBattle([lead], (win ? 'player-win' : res === 'draw' ? 'draw' : 'enemy-win') as any, { stageId: encId, offBoard: true, battleClaimId: `b${k}-${encId}`, encounterEnemyGeneralId: enemy, ...(defense ? { defense: { moraleOnVictory: 2, playerGeneralsDown: [], defeatMoraleDelta: -3, routPopulationLossRatio: 0.03 } } : {}) } as any); } catch (err: any) { return `${res} 結算失敗:${err.message}`; }
        if (defense) win ? tally.dw++ : tally.dl++; else { win ? tally.w++ : tally.l++; if (win) cleared++; }
        return `${encId} ${lead}對${enemy} ${res}`;
    };
    const season = async (k: number) => {
        const open = k >= 4 ? 6 : [2, 4, 5, 6][k % 4];
        if (cleared < Math.min(open, 6)) out('  戰 ' + await fight(STAGES[cleared], k, false));
        if (k % 4 === 3) out('  守城 ' + await fight(`defense-tier-${k < 8 ? 1 : k < 16 ? 2 : 3}`, k, true));
        try { (session as any).chooseDomesticTask(k % 2 ? 'commerce' : 'farming', false); } catch (err: any) { if (k < 2) out('  內政失敗 ' + err.message); }
    };
    const offer: any = session.matchmakerOffer(); out(`媒人 open=${offer.open} ${offer.notice} 人選=${offer.candidates?.length}`);
    if (offer.open && offer.candidates?.length) { const r: any = session.enrollMatchmakerSpouse(0); out('  媒人成親 ' + JSON.stringify(r).slice(0, 200)); }
    out('開局 ' + money());
    console.log('名冊', session.roster.map((g: any) => `${g.id}(${g.age})`).join(' '), '主將', session.resolveLeadGeneralId('?'));
    act(); row(0);
    for (let n = 1; n <= 40; n++) {
        await season(n - 1);
        let p: any;
        try { p = await session.advanceSeason(n * 1000); const extra = Object.keys(p).filter((k) => ['lifecycle', 'matchmakerOfferNotice', 'yearReport', 'comingOfAge'].includes(k) && p[k] && (!Array.isArray(p[k]) || p[k].length)); if (extra.length && process.env.VERBOSE) console.log('  事件', extra.join(',')); }
        catch (e: any) { console.log('S' + n, 'advanceSeason 失敗', e.message); break; }
        if (s._marriageProposal && !s.__seenProp) { console.log('  S' + n + ' 出現提親', JSON.stringify(s._marriageProposal).slice(0, 200)); s.__seenProp = true; }
        try { const rep: any = await session.settleSeasonPayroll(payroll); if (rep) out(`  薪 稅=${rep.taxGold} 發=${rep.paidGold} 欠=${rep.unpaid.length}人/${rep.unpaid.reduce((t: number, u: any) => t + u.owedGold, 0)}金 走=${rep.departedNames.join(',')}`); } catch (err: any) { out('  發薪失敗 ' + err.message); }
        const rb = (p as any)?.rivalBattles; if (rb?.length) out('  被襲 ' + JSON.stringify(rb).slice(0, 200));
        act(); row(n); out('  ' + money());
    }
    if (childId) {
        const pick = (id: string) => { const g: any = roster.getAll().find((x: any) => x.id === id); const b = (k: any) => Math.round(battleStatOf(g, k) ?? 0);
            return g && JSON.stringify({ id: g.id, age: g.age, 戰場武: b('str'), 智: b('int'), 統: b('lea'), 政: b('pol'), 魅: b('cha'), luk: g.luk, ep: g.ep, hp: g.maxHp, 適性: g.troopAptitude ?? g.aptitude, 戰法: g.learnedTactics, 因子: (g.genes ?? g.factors ?? []).length }); };
        console.log('比較', pick(childId), '\n父', pick('zhang-fei'), '\n母', pick('diao-chan'), '\n幼苗', pick('child_starter_seedling'));
        const sd = nurture.checkStart('child_starter_seedling', []); console.log('幼苗能否培育', sd.reasons.join(','));
    }
    out(`戰績 主線 ${tally.w}勝${tally.l}敗 通關 ${cleared}/6；守城 ${tally.dw}勝${tally.dl}敗`);
    session.setNurtureStatePort(nurture as any);
    try { await session.save(); } catch (err: any) { out('存檔失敗 ' + err.message); return; }
    const snap = await new PlayerSaveService(store).load();
    require('fs').writeFileSync(process.env.SAVE_OUT ?? path.join(ROOT, 'decade-save.json'), JSON.stringify((snap as any).snapshot ?? snap));
})().catch((e) => { process.stdout.write('尾段錯誤 ' + (e?.stack ?? e) + '\n'); });
