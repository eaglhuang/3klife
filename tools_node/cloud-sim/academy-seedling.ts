/** 15 歲義子趙雲走學府 36 回合到結業：node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/academy-grad.ts */
import * as fs from 'fs';
import * as path from 'path';
import { getAcademyCourseCards } from '../../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { sessionAcademyRig } from '../../tests/AcademyApiRig';
import { AcademyFlowController } from '../../assets/scripts/ui/core/AcademyFlowController';
import { isAcademyRecordActive } from '../../assets/scripts/core/services/GameAcademySaveStore';
import { supportCardAsMentorCard } from '../../assets/scripts/core/systems/SupportCardMentorBridge';
import { AcademyFinalAllocFlow } from '../../assets/scripts/ui/core/AcademyFinalAllocFlow';
import { applyFinalAllocToGeneral, applyOugiFallback, finalAllocStateFor, generalStatsOf, resolveOugiFor, shouldOpenFinalAlloc } from '../../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { battleStatOf, statLayerOf } from '../../assets/scripts/core/systems/StatLayers';
import { buildAcademyMoodHintModel } from '../../assets/scripts/ui/core/AcademyMoodHintBar';

const ROOT = path.join(__dirname, '..', '..');
const json = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data', f), 'utf8'));
const generals = json('generals.json');
const SUPPORT = json('academy-support-cards.json').cards;
const KEYS = ['str', 'int', 'lea', 'pol', 'cha'] as const;
type Mode = 'random' | 'suggest' | 'expert';
/** 假設：新玩家若庫存沒有任何教官卡，只借測試用的一張 SUP_SIMA_HUI（未突破）才能入學 */
const TARGET = 'child_starter_seedling';
const FALLBACK_CARD = 'SUP_SIMA_HUI';
const info: Record<string, unknown> = {};

async function run(mode: Mode, seed: number) {
    let a = seed * 7919 + (mode === 'random' ? 1 : 2);
    const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
    const session: any = new GameSession(seed);
    const store = new InMemoryRosterStore(); session.setRosterStore(store);
    const save = new PlayerSaveService(new MemoryStorageAdapter());
    session.setSaveService(save); session.setAutoSave(false); session.setRandomSource(rnd);
    await session.startNewGameWithStarters(seed, generals, { beautyGeneralId: 'diao-chan' });
    // 開局少主：換季到滿 15 歲再入學；假設「武將身上缺 adoptSource」的 bug 已修
    const kid = () => session.roster.find((g: any) => g.id === TARGET);
    for (let i = 1; i <= 40 && kid().age < 15; i++) await session.advanceSeason(i * 1000);
    info.enrollSeason = session.gameTime.totalSeasonsElapsed; kid().adoptSource = 'starter';
    store.replaceAll(store.getAll().map((g: any) => g.id === TARGET ? { ...g, adoptSource: 'starter' } : g));
    const bundle = createLocalApi(save, { now: () => 1000 });
    const rig = sessionAcademyRig(session, bundle);
    const host = () => ({ node: { active: false }, last: null as any });
    const enrollHost = host(), sessionHost = host();
    const clan = `grad-${seed}`;
    const toasts: string[] = [];
    let tokens = 3;
    const card = supportCardAsMentorCard(SUPPORT.find((c: any) => c.cardId === FALLBACK_CARD), 0);
    const ctrl: any = new AcademyFlowController<any>({
        mountEnrollHost: async () => enrollHost, mountSessionHost: async () => sessionHost,
        apply: (h: any, v: any) => { h.last = v; }, bringToFront: () => {}, lookup: () => (k: string) => k,
        toast: (m: string) => toasts.push(m), roster: () => session.roster, nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card], lockedMentorIds: () => [],
        tokensLeft: () => tokens, consumeToken: () => { tokens -= 1; return true; }, refundToken: () => { tokens += 1; },
        clanUuid: () => clan, clanPrestigeTier: () => session.clanPrestigeTier, admissionTurn: () => session.gameTime.totalSeasonsElapsed,
        api: rig.api, isActive: () => isAcademyRecordActive(session.getAcademyRecord()),
    } as any);
    await ctrl.mount(); await ctrl.openEnroll();
    for (let i = 0; i < 40 && ctrl._currentChild()?.id !== TARGET; i++) await ctrl.selectChild(1);
    if (ctrl._currentChild()?.id !== TARGET) throw new Error('選不到 ' + ctrl.enrollChildren().map((g: any) => g.id).join(',') + ' 原=' + JSON.stringify({ a: kid().adoptSource, age: kid().age, r: kid().graduationRating, s: kid().status }));
    const before: any = session.roster.find((g: any) => g.id === TARGET);
    info.before = { age: before.age, ...Object.fromEntries(KEYS.map((k) => [k, before[k]])) };
    if (!(await ctrl.enroll())) throw new Error('入學失敗 ' + toasts.slice(-2));
    if (ctrl.mode !== 'idle') await ctrl.openSession();
    let stuck = 0, last = '';
    for (let step = 0; step < 400; step++) {
        const snap = session.getAcademyRecord().committed;
        if (snap.graduated) break;
        const g: any = snap.gimmickStatePayload ?? {};
        const sig = `${ctrl.mode}|${snap.currentTurn}|${g.eventPending}|${g.debatePending}|${snap.energy}|${snap.pendingInterrupt}`;
        stuck = sig === last ? stuck + 1 : 0; last = sig;
        if (stuck >= 2 && ctrl.mode === 'idle') { await ctrl.sessionAction('decline'); await ctrl.sessionAction('decline'); }
        if (stuck > 8) throw new Error('卡住 ' + sig + ' ' + toasts.slice(-3));
        if (ctrl.mode === 'settling') { await ctrl.confirm(); continue; }
        if (ctrl.mode === 'interrupt' || snap.pendingInterrupt) { await ctrl.resolveInterrupt(mode === 'random' ? pick<string>(snap.interruptOptions) : undefined); continue; }
        if (g.eventPending) { await ctrl.pickEventOption(mode === 'random' ? pick(['A', 'B']) : 'A'); if (stuck > 2) await ctrl.pickEventOption('B'); continue; }
        if (g.debatePending) {
            if (!g.handCards?.length) { await ctrl.sessionAction('skip'); continue; }
            for (let c = 0; c < Math.min(3, g.handCards.length); c++) await ctrl.pickCard(c);
            await ctrl.playDebate(); continue;
        }
        if (ctrl.mode !== 'idle') { await ctrl.openSession(); continue; }
        const cards: any[] = [...getAcademyCourseCards(snap)];
        const train = (stat: string) => ctrl.act({ actionType: 'TRAIN', targetStat: stat });
        const outing = async () => { for (const i of [0, 1, 2, 3]) { const t0 = session.getAcademyRecord().committed.currentTurn; await ctrl.pickOuting(i); if (session.getAcademyRecord().committed.currentTurn !== t0 || ctrl.mode !== 'idle') return true; } return false; };
        if (mode === 'random') {
            const r = Math.floor(rnd() * 7);
            if (r < 5) await train(KEYS[r]); else if (r === 5 || !(await outing())) await ctrl.act({ actionType: 'REST' });
            continue;
        }
        const hint: any = buildAcademyMoodHintModel(snap);
        if (hint.show ?? hint.visible) { if (await outing()) continue; }
        // suggest：畫面沒有「建議」鈕，照畫面提示：有彩圈就點彩圈，否則任選一項；精力不夠（失敗率 >0 紅黃籤且 >=30）就休息
        // expert：期望值 = 預覽增幅 x (1-失敗率)，彩圈加權 1.5；最好的課失敗率 >=16 就休息
        const score = (c: any) => c.gainPreview * (1 - c.failRatePct / 100) * (c.rainbow ? 1.5 : 1);
        const best = mode === 'expert' ? [...cards].sort((x, y) => score(y) - score(x))[0]
            : (cards.find((c) => c.rainbow) ?? pick(cards));
        if (best.failRatePct >= (mode === 'expert' ? 16 : 30)) await ctrl.act({ actionType: 'REST' }); else await train(best.stat);
    }
    if (!session.getAcademyRecord().committed.graduated) throw new Error('未結業 ' + session.getAcademyRecord().committed.currentTurn);
    // 結業：academy.graduate -> 期末加點（推薦分配）-> 奧義，照 LobbyScene 的順序
    const result: any = await rig.api.graduate(TARGET);
    let general = result.general;
    const state = finalAllocStateFor(general), ougi = resolveOugiFor(general, result.grade);
    if (shouldOpenFinalAlloc(state, ougi)) {
        const flow = new AcademyFinalAllocFlow(generalStatsOf(general), state, ougi);
        flow.recommend();
        const applied = applyFinalAllocToGeneral(general, flow.state, result.grade);
        general = applied.general;
        if (applied.innateUpgradeSkillId) {
            const res: any = await bundle.api.cmd('skill.upgrade', { holder: { kind: 'general', id: general.id }, skillId: applied.innateUpgradeSkillId }, { idemKey: `ougi:${seed}` });
            if (res?.ok === false) { info.upgradeFail = res.reason ?? res.code; general = applyOugiFallback(general).general; }
        }
        info.saved = await session.saveAcademyFinalAllocGeneral(general);
        info.spent = applied.spent;
    }
    const z: any = session.roster.find((g: any) => g.id === TARGET);
    info.layer = statLayerOf(z); info.after = { age: z.age, season: session.gameTime.totalSeasonsElapsed, hp: z.hp ?? z.maxHp, tactics: z.learnedTactics, 可出戰: session.checkDeployable(TARGET) };
    if (mode === 'suggest' && seed === 1) fs.writeFileSync(path.join(ROOT, '..', 'o2', 'seedling.json'), JSON.stringify(z));
    return { grade: result.grade as string, roster: KEYS.map((k) => z[k] as number), battle: KEYS.map((k) => battleStatOf(z, k) as number) };
}

(async () => {
    console.log = ((orig) => (...x: unknown[]) => { if (String(x[0]).startsWith('#')) orig(...x); })(console.log);
    console.warn = () => {};
    const N = Number(process.env.N ?? 30);
    for (const mode of ['random', 'suggest', 'expert'] as Mode[]) {
        const out: Awaited<ReturnType<typeof run>>[] = [];
        const errs: string[] = [];
        for (let s = 1; s <= N; s++) { try { out.push(await run(mode, s)); } catch (e: any) { errs.push(`s${s}:${e.message}`); } }
        const mm = (v: number[]) => { const s = [...v].sort((x, y) => x - y); return s.length ? `${s[0]}/${(s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2}/${s[s.length - 1]}` : '-'; };
        console.log(`# ${mode} 完成 ${out.length}/${N}`, errs.slice(0, 2).join(' | '));
        console.log('# 名冊', KEYS.map((k, i) => `${k} ${mm(out.map((r) => r.roster[i]))}`).join(', '));
        console.log('# 戰場', KEYS.map((k, i) => `${k} ${mm(out.map((r) => r.battle[i]))}`).join(', '));
        console.log('# 評等', JSON.stringify(out.reduce((m: any, r) => ((m[r.grade] = (m[r.grade] ?? 0) + 1), m), {})));
    }
    console.log('# info', JSON.stringify(info));
})();
