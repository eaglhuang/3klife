/** 學府結業量測（量具）：多名學生 × 多亂數種子 × 三種操作模式，印六圍與戰場刻度統計。node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/academy-grad.ts（N=每名學生的種子數，預設 5） */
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
import { battleStatOf, powerStatOf, statLayerOf, toPower } from '../../assets/scripts/core/systems/StatLayers';
import { academyEnrollRules, configureAcademyEnrollRules } from '../../assets/scripts/core/systems/nurture/AcademyEnrollRules';
import { buildAcademyMoodHintModel } from '../../assets/scripts/ui/core/AcademyMoodHintBar';
import { buildStarterSeedling, getStarterSeedlingConfig } from '../../assets/scripts/core/services/StarterSeedlingService';

const ROOT = path.join(__dirname, '..', '..');
const json = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data', f), 'utf8'));
const generals = json('generals.json');
// 入學門檻讀遊戲的設定檔（AcademyEnrollRules），不寫死
configureAcademyEnrollRules(json('academy-enroll-rules.json'));
const MIN_AGE = academyEnrollRules().minEnrollAge;
// 學生樣本：趙雲（開局名冊中唯一已達入學年齡的武將）＋ 5 名用遊戲的幼苗產生器（buildStarterSeedling）造出、年齡設為入學年齡的子嗣
const STUDENT_IDS = ['zhao-yun', 'sample-1', 'sample-2', 'sample-3', 'sample-4', 'sample-5'];
const LUK_KEY = 'luk';
const SUPPORT = json('academy-support-cards.json').cards;
const KEYS = ['str', 'int', 'lea', 'pol', 'cha'] as const;
type Mode = 'random' | 'suggest' | 'expert';
/** 假設：新玩家若庫存沒有任何教官卡，只借測試用的一張 SUP_SIMA_HUI（未突破）才能入學 */
const FALLBACK_CARD = 'SUP_SIMA_HUI';
const info: Record<string, unknown> = {};

async function run(mode: Mode, seed: number, childId: string) {
    let a = seed * 7919 + (mode === 'random' ? 1 : 2);
    const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
    const session: any = new GameSession(seed);
    session.setRosterStore(new InMemoryRosterStore());
    const save = new PlayerSaveService(new MemoryStorageAdapter());
    session.setSaveService(save); session.setAutoSave(false); session.setRandomSource(rnd);
    await session.startNewGameWithStarters(seed, generals, { beautyGeneralId: 'diao-chan' });
    // 非趙雲的學生：遊戲的幼苗產生器造子嗣，年齡設為入學年齡，再走 addGenerals 入冊
    if (childId !== 'zhao-yun') {
        const config = { ...getStarterSeedlingConfig(), childId, age: MIN_AGE };
        const kid = buildStarterSeedling([], { config, random: rnd, birthSeason: -(MIN_AGE * 4) });
        await session.addGenerals([kid as any]);
    }
    const child: any = session.roster.find((g: any) => g.id === childId);
    if ((child.age ?? 0) < MIN_AGE) child.age = MIN_AGE;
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
        renderSession: () => {},
        apply: (h: any, v: any) => { h.last = v; }, bringToFront: () => {}, lookup: () => (k: string) => k,
        toast: (m: string) => toasts.push(m), roster: () => session.roster, nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card], lockedMentorIds: () => [],
        tokensLeft: () => tokens, consumeToken: () => { tokens -= 1; return true; }, refundToken: () => { tokens += 1; },
        clanUuid: () => clan, clanPrestigeTier: () => session.clanPrestigeTier, admissionTurn: () => session.gameTime.totalSeasonsElapsed,
        api: rig.api, isActive: () => isAcademyRecordActive(session.getAcademyRecord()),
    } as any);
    await ctrl.mount(); await ctrl.openEnroll();
    for (let i = 0; i < 40 && ctrl._currentChild()?.id !== childId; i++) await ctrl.selectChild(1);
    if (ctrl._currentChild()?.id !== childId) throw new Error('選不到 ' + childId);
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
    const result: any = await rig.api.graduate(childId);
    let general = result.general;
    let upgradeFail: string | undefined;
    const state = finalAllocStateFor(general), ougi = resolveOugiFor(general, result.grade);
    if (shouldOpenFinalAlloc(state, ougi)) {
        const flow = new AcademyFinalAllocFlow(generalStatsOf(general), state, ougi);
        flow.recommend();
        const applied = applyFinalAllocToGeneral(general, flow.state, result.grade);
        general = applied.general;
        if (applied.innateUpgradeSkillId) {
            const res: any = await bundle.api.cmd('skill.upgrade', { holder: { kind: 'general', id: general.id }, skillId: applied.innateUpgradeSkillId }, { idemKey: `ougi:${seed}` });
            if (res?.ok === false) { upgradeFail = res.reason ?? res.code; general = applyOugiFallback(general).general; }
        }
        await session.saveAcademyFinalAllocGeneral(general);
    }
    const z: any = session.roster.find((g: any) => g.id === childId);
    // 六圍：五項實力層＋ luk（學府不練運，取名冊值）；戰場刻度用 StatLayers 的 battleStatOf（不自己換算）
    const roster = [...KEYS, LUK_KEY].map((k) => Number(z[k]));
    const battle = [...KEYS.map((k) => battleStatOf(z, k) as number), Number(battleStatOf(z, LUK_KEY as any) ?? z[LUK_KEY])];
    const acad = [...KEYS, LUK_KEY].map((k) => Number(powerStatOf(z, k as any) ?? z[k]));
    return { student: childId, grade: result.grade as string, upgradeFail, acad, battle, layer: statLayerOf(z) };
}

/** 六圍 = [str,int,lea,pol,cha,luk]；武=str、智=int、統=lea。戰場刻度上限 120（StatLayers.battleStatOf 內建截頂） */
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const sumWIT = (v: number[]) => v[0] + v[1] + v[2];
const st = (v: number[]) => {
    if (!v.length) return 'n=0';
    const s = [...v].sort((x, y) => x - y), m = sum(s) / s.length;
    const med = (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
    return `平均 ${m.toFixed(1)}、中位 ${med.toFixed(1)}、範圍 ${s[0].toFixed(0)}～${s[s.length - 1].toFixed(0)}、局數 ${s.length}`;
};
/** 歷史武將（成年版）：同一換算（powerStatOf＝學府刻度、battleStatOf＝戰場刻度） */
function historyRows() {
    return generals.filter((g: any) => (g.age ?? 0) >= MIN_AGE).map((g: any) => ({
        acad: [...KEYS, LUK_KEY].map((k) => Number(powerStatOf(g, k as any) ?? g[k])),
        battle: [...KEYS.map((k) => battleStatOf(g, k) as number), Number(battleStatOf(g, LUK_KEY as any) ?? g[LUK_KEY])],
    }));
}

(async () => {
    console.log = ((orig) => (...x: unknown[]) => { if (String(x[0]).startsWith('#')) orig(...x); })(console.log);
    console.warn = () => {};
    const N = Number(process.env.N ?? 10);
    const block = (label: string, rows: { acad: number[]; battle: number[] }[]) => {
        console.log(`#   ${label} 學府刻度 六圍總和：${st(rows.map((r) => sum(r.acad)))}`);
        console.log(`#   ${label} 學府刻度 武+智+統：${st(rows.map((r) => sumWIT(r.acad)))}`);
        console.log(`#   ${label} 戰場刻度 六圍總和：${st(rows.map((r) => sum(r.battle)))}`);
        console.log(`#   ${label} 戰場刻度 武+智+統：${st(rows.map((r) => sumWIT(r.battle)))}`);
    };
    console.log(`# 學生 ${STUDENT_IDS.join(',')}；每名 ${N} 種子；入學年齡 ${MIN_AGE}；戰場刻度＝battleStatOf（上限 120/項）；學府刻度＝powerStatOf`);
    for (const mode of ['random', 'suggest', 'expert'] as Mode[]) {
        const out: any[] = [];
        const errs: string[] = [];
        for (const id of STUDENT_IDS) for (let s = 1; s <= N; s++) {
            try { out.push(await run(mode, s, id)); } catch (e: any) { errs.push(`${id}#${s}:${String(e.message).slice(0, 80)}`); }
        }
        const total = STUDENT_IDS.length * N;
        const grads = out.filter((r) => r.grade).length;
        console.log(`# [${mode}] 畢業生 ${STUDENT_IDS.length} 位（不同學生），局數 ${total}，結業 ${grads}，結業率 ${(100 * grads / total).toFixed(1)}%，失敗 ${errs.length}`);
        block(`[${mode}]`, out);
        console.log(`#   [${mode}] 各學生戰場六圍總和：${STUDENT_IDS.map((id) => { const v = out.filter((r) => r.student === id).map((r) => sum(r.battle)); return `${id} ${st(v)}`; }).join('；')}`);
        console.log(`#   [${mode}] 評等：${JSON.stringify(out.reduce((m: any, r) => ((m[r.grade] = (m[r.grade] ?? 0) + 1), m), {}))}；升級奧義失敗 ${out.filter((r) => r.upgradeFail).length}`);
        if (errs.length) console.log(`#   [${mode}] 失敗前 3：${errs.slice(0, 3).join(' | ')}`);
    }
    const hist = historyRows();
    console.log(`# [歷史武將成年版] ${hist.length} 位（age≥${MIN_AGE}，同一換算）`);
    block('[歷史]', hist);
})();
