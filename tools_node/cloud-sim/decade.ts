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
const ROOT = path.join(__dirname, '..', '..');
const generals = JSON.parse(readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8'));
(async () => {
    const seed = Number(process.argv.includes('--seed') ? process.argv[process.argv.indexOf('--seed') + 1] : 5);
    const store = new MemoryStorageAdapter();
    const roster = new InMemoryRosterStore();
    const session = new GameSession(seed);
    session.setRosterStore(roster);
    session.setSaveService(new PlayerSaveService(store));
    session.setAutoSave(false);
    let a = seed; session.setRandomSource(() => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; });
    await session.startNewGameWithStarters(seed, generals, { beautyGeneralId: 'diao-chan' });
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
    console.log('名冊', session.roster.map((g: any) => `${g.id}(${g.age})`).join(' '), '主將', session.resolveLeadGeneralId('?'));
    act(); row(0);
    for (let n = 1; n <= 40; n++) {
        try { const p: any = await session.advanceSeason(n * 1000); const extra = Object.keys(p).filter((k) => ['lifecycle', 'matchmakerOfferNotice', 'yearReport', 'comingOfAge'].includes(k) && p[k] && (!Array.isArray(p[k]) || p[k].length)); if (extra.length && process.env.VERBOSE) console.log('  事件', extra.join(',')); }
        catch (e: any) { console.log('S' + n, 'advanceSeason 失敗', e.message); break; }
        if (s._marriageProposal && !s.__seenProp) { console.log('  S' + n + ' 出現提親', JSON.stringify(s._marriageProposal).slice(0, 200)); s.__seenProp = true; }
        breeding.advanceSeason(); act(); row(n);
    }
    if (childId) {
        const pick = (id: string) => { const g: any = roster.getAll().find((x: any) => x.id === id); const b = (k: any) => Math.round(battleStatOf(g, k) ?? 0);
            return g && JSON.stringify({ id: g.id, age: g.age, 戰場武: b('str'), 智: b('int'), 統: b('lea'), 政: b('pol'), 魅: b('cha'), luk: g.luk, ep: g.ep, hp: g.maxHp, 適性: g.troopAptitude ?? g.aptitude, 戰法: g.learnedTactics, 因子: (g.genes ?? g.factors ?? []).length }); };
        console.log('比較', pick(childId), '\n父', pick('zhang-fei'), '\n母', pick('diao-chan'), '\n幼苗', pick('child_starter_seedling'));
        const sd = nurture.checkStart('child_starter_seedling', []); console.log('幼苗能否培育', sd.reasons.join(','));
    }
    session.setNurtureStatePort(nurture as any);
    await session.save();
    const snap = await new PlayerSaveService(store).load();
    require('fs').writeFileSync(process.env.SAVE_OUT ?? path.join(ROOT, 'decade-save.json'), JSON.stringify((snap as any).snapshot ?? snap));
})();
