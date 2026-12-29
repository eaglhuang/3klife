/**
 * IdleProposals.test.ts — 閒置武將季初「舉手」提案（QLIFE-04，PROG-2-10347）
 * 驗收：TC-IDLE-01～07
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_IDLE_PROPOSALS as CFG, IdleProposalLedger, normalizeIdleProposalSave, proposalLine, rollIdleProposals, settleIdleProposal, validateIdleProposalsConfig,
} from '../assets/scripts/core/life/IdleProposals';
import type { IdleCandidate, IdleProposal, IdleProposalsConfig, IdleWorld } from '../assets/scripts/core/life/IdleProposals';
import { IdleProposalHost } from '../assets/scripts/core/life/IdleProposalHost';
import type { IdleGeneralView } from '../assets/scripts/core/life/IdleProposalHost';
import { DEFAULT_LIFE_SKILLS as SK, LifeSkillBook } from '../assets/scripts/core/life/LifeSkills';
import { LifeEnergyBook } from '../assets/scripts/core/life/LifeEnergy';
import { InteractionQuota } from '../assets/scripts/core/life/InteractionQuota';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { buildSeasonReportSections, emptySeasonActivity } from '../assets/scripts/core/systems/SeasonReportSections';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA, n), 'utf8'));
const SCENE_IDS: string[] = readJson('life-scenes.json').scenes.map((s: { id: string }) => s.id);

const cand = (id: string, extra: Partial<IdleCandidate> = {}): IdleCandidate => ({
    id, personality: 'Loyal', sociability: 50, energyLevel: 'ok', skillLevels: { smithing: 1, fishing: 1 }, hobby: [], affinityScene: {}, ...extra,
});
const world = (season: number, candidates: IdleCandidate[], extra: Partial<IdleWorld> = {}): IdleWorld => ({
    season, candidates, visitTargets: candidates.map(c => c.id), sceneIds: SCENE_IDS, pairFriendship: () => 0, ...extra,
});
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `g${String(i).padStart(2, '0')}`);

/** 假宿主：共用技能帳本＋真互動次數框架＋記錄友誼呼叫 */
function makeHost(season: { v: number }, roster: IdleGeneralView[], busy: Set<string> = new Set(), quota = new InteractionQuota(), book = new LifeSkillBook()) {
    const calls: string[] = [];
    const host = new IdleProposalHost({
        season: () => season.v,
        adults: () => roster,
        isBusy: (id) => busy.has(id),
        skills: () => book,
        consumeInteraction: () => { const r = quota.consume(); return r === 'free' || r === 'extra'; },
        pairFriendship: () => 0,
        applyPairFriendship: (a, b, act) => { calls.push(`pair:${act}:${a}:${b}`); },
        applyAdopted: (id, act) => { calls.push(`adopted:${act}:${id}`); },
    });
    return { host, quota, book, calls };
}
const view = (id: string, over: Partial<IdleGeneralView> = {}): IdleGeneralView => ({ id, name: `將${id}`, personality: 'Loyal', stats: { str: 80, int: 50, lea: 60, pol: 40, cha: 50 }, ...over });

export function createIdleProposalsSuite(): TestSuite {
    const suite = new TestSuite('IdleProposals (QLIFE-04, PROG-2-10347)');

    suite.test('TC-IDLE-01 設定 fail-fast：缺欄位、機率不為 1、台詞含禁用詞都丟錯（含拜訪回應男女句）；四類型×四個性都有台詞', () => {
        const base = (): IdleProposalsConfig => JSON.parse(JSON.stringify(CFG));
        const a = base(); a.pickCount = [[1, 0.5], [2, 0.2]];
        assert.throws(() => validateIdleProposalsConfig(a), '機率總和');
        const b = base(); delete (b.types as unknown as Record<string, unknown>).rest;
        assert.throws(() => validateIdleProposalsConfig(b), 'types.rest');
        const c = base(); c.lines.visit.Wise = ['這是系統安排的拜訪'];
        assert.throws(() => validateIdleProposalsConfig(c), '禁用詞');
        const d = base(); delete (d.weights as Record<string, number>).tiredRest;
        assert.throws(() => validateIdleProposalsConfig(d), 'weights.tiredRest');
        for (const t of ['practice', 'pair', 'visit', 'rest'] as const) {
            for (const p of ['Loyal', 'Brave', 'Wise', 'Playful'] as const) assert.isTrue(CFG.lines[t][p].length >= 2, `${t}.${p} 至少兩句`);
        }
        const all = JSON.stringify(readJson('idle-proposals.json').lines) + JSON.stringify(readJson('idle-proposals.json').doneLines) + JSON.stringify(readJson('idle-proposals.json').visitReplies);
        for (const w of ['AI', '系統', '血統', '遺傳']) assert.isTrue(all.indexOf(w) < 0, `台詞不得含 ${w}`);
    });

    suite.test('TC-IDLE-02 每季 1～3 位；同季同輸入結果一致（讀檔不重抽）；不同季分布不同；沒人閒置為 0', () => {
        const pool = ids(12).map(i => cand(i));
        const seen = new Set<number>();
        for (let s = 1; s <= 60; s++) {
            const r = rollIdleProposals(CFG, SK, world(s, pool));
            assert.isTrue(r.length >= 1 && r.length <= 3, `第 ${s} 季人數 ${r.length}`);
            assert.equals(new Set(r.map(p => p.generalId)).size, r.length, '同一人不重複提案');
            seen.add(r.length);
            assert.equals(JSON.stringify(r), JSON.stringify(rollIdleProposals(CFG, SK, world(s, [...pool].reverse()))), '候選順序不影響結果，同季同結果');
        }
        assert.isTrue(seen.has(1) && seen.has(2) && seen.has(3), '60 季內 1、2、3 人都出現過');
        const a = rollIdleProposals(CFG, SK, world(5, pool)).map(p => p.generalId).join();
        const diff = [6, 7, 8, 9].some(s => rollIdleProposals(CFG, SK, world(s, pool)).map(p => p.generalId).join() !== a);
        assert.isTrue(diff, '不同季挑到不同人');
        assert.equals(0, rollIdleProposals(CFG, SK, world(1, [])).length);
        assert.isTrue(rollIdleProposals(CFG, SK, world(1, [cand('only')])).length === 1);
    });

    suite.test('TC-IDLE-03 加權：累癱只休養；愛好技能更常被練；約同好一定有共同技能且夥伴不重複', () => {
        const tired = [cand('a', { energyLevel: 'exhausted' }), cand('b', { energyLevel: 'exhausted' })];
        for (let s = 1; s <= 40; s++) {
            for (const p of rollIdleProposals(CFG, SK, world(s, tired))) assert.isTrue(p.type === 'rest' || p.type === 'visit', `累癱不練技能：${p.type}`);
        }
        const only = [cand('h', { skillLevels: { smithing: 1, fishing: 1 }, hobby: ['fishing'], sociability: 0 })];
        let fish = 0; let smith = 0;
        for (let s = 1; s <= 300; s++) {
            for (const p of rollIdleProposals(CFG, SK, world(s, only, { visitTargets: [] }))) {
                if (p.type === 'practice') { if (p.skillId === 'fishing') fish++; else if (p.skillId === 'smithing') smith++; }
            }
        }
        assert.isTrue(fish > smith, `愛好垂釣應更常被練：${fish} vs ${smith}`);
        const mates = ids(8).map(i => cand(i, { personality: 'Playful', sociability: 90 }));
        let pairs = 0;
        for (let s = 1; s <= 120; s++) {
            const r = rollIdleProposals(CFG, SK, world(s, mates));
            const used = new Set<string>();
            for (const p of r) {
                assert.isTrue(!used.has(p.generalId), '提案人不被別人約走');
                used.add(p.generalId);
                if (p.type === 'pair') {
                    pairs++;
                    assert.isTrue(!!p.partnerId && !used.has(p.partnerId!), '夥伴不重複');
                    used.add(p.partnerId!);
                    assert.isTrue(!!p.skillId && SK.skills.find(x => x.id === p.skillId)!.scenes.indexOf(p.sceneId!) >= 0, '場景屬於該技能');
                }
            }
        }
        assert.isTrue(pairs > 0, '愛玩愛交際的人出現約同好');
    });

    suite.test('TC-IDLE-04 帳本：回覆後同季不再問；snapshot／restore 不重抽；壞資料丟棄', () => {
        const l = new IdleProposalLedger();
        let rolled = 0;
        const roll = (): IdleProposal[] => { rolled++; return [{ season: 3, generalId: 'x', type: 'rest', lineIdx: 0, status: 'pending' }, { season: 3, generalId: 'y', type: 'visit', partnerId: 'x', lineIdx: 1, status: 'pending' }]; };
        l.ensure(3, roll); l.ensure(3, roll);
        assert.equals(1, rolled, '同季只擲一次');
        assert.isTrue(!!l.answer('x', 'declined'));
        assert.equals(null, l.pendingFor('x'), '下次吧後同季不再問');
        assert.equals(null, l.answer('x', 'accepted'), '已回覆不能再改');
        const l2 = new IdleProposalLedger();
        l2.restore(JSON.parse(JSON.stringify(l.snapshot())));
        let rolled2 = 0;
        l2.ensure(3, () => { rolled2++; return []; });
        assert.equals(0, rolled2, '讀檔後同季不重抽');
        assert.equals('declined', l2.of('x')!.status);
        assert.equals('pending', l2.of('y')!.status);
        const bad = new IdleProposalLedger();
        bad.restore({ season: 4, entries: [{ generalId: 'z', season: 4, type: 'fly', status: 'pending' }, { generalId: 'w', season: 4, type: 'rest', status: 'oops' }, 'junk', null] });
        assert.equals(0, bad.entries().length);
        assert.equals(null, normalizeIdleProposalSave({ foo: 1 }), '全空存檔不寫入');
    });

    suite.test('TC-IDLE-05 宿主：准了＝只花 1 次互動＋好感；下次吧＝不花次數無懲罰；次數用完＝提案保留；拜訪回一句帶性別', () => {
        const season = { v: 1 };
        const roster = ids(6).map(i => view(i));
        const { host, quota, calls } = makeHost(season, roster);
        const pend = host.pendingIds();
        assert.isTrue(pend.length >= 1 && pend.length <= 3);
        const first = host.view(pend[0])!;
        assert.isTrue(first.text.length > 0 && first.text.indexOf('{') < 0, '台詞已填好欄位');
        assert.equals('准了', first.acceptLabel);
        assert.equals('下次吧', first.declineLabel);
        const free0 = quota.freeRemaining;
        const r = host.answer(pend[0], true);
        assert.isTrue(r.ok && r.reply.length > 0);
        assert.equals(free0 - 1, quota.freeRemaining, '只花 1 次互動');
        assert.isTrue(calls.some(c => c.startsWith(`adopted:${CFG.adoptedAction}:${pend[0]}`)), '好感走友誼框架');
        assert.equals(null, host.view(pend[0]), '回覆後同季不再問');
        if (pend.length > 1) {
            const calls0 = calls.length;
            const d = host.answer(pend[1], false);
            assert.isTrue(d.ok);
            assert.equals(free0 - 1, quota.freeRemaining, '下次吧不花次數');
            assert.equals(calls0, calls.length, '下次吧不動好感');
        }
        // 次數用完：准了回 quota、提案仍待回覆（可改選下次吧）
        const s3 = makeHost({ v: 3 }, [view('x1'), view('x2')]);
        const f3 = new IdleProposalLedger();
        f3.restore({ season: 3, entries: [{ season: 3, generalId: 'x1', type: 'rest', lineIdx: 0, status: 'pending' }] });
        s3.host.ledger.restore(f3.snapshot());
        while (s3.quota.consume() === 'free') { /* 用光免費次數 */ }
        const noq = s3.host.answer('x1', true);
        assert.isTrue(!noq.ok && noq.reason === 'quota');
        assert.equals('pending', s3.host.ledger.of('x1')!.status);
        assert.isTrue(s3.host.answer('x1', false).ok, '仍可選下次吧');
        // 拜訪：被拜訪者回一句，男女句不同
        const vs = makeHost({ v: 5 }, [view('v1'), view('v2', { gender: 'female' }), view('v3', { gender: 'male' })]);
        vs.host.ledger.restore({ season: 5, entries: [
            { season: 5, generalId: 'v1', type: 'visit', partnerId: 'v2', lineIdx: 0, status: 'pending' },
            { season: 5, generalId: 'v3', type: 'visit', partnerId: 'v1', lineIdx: 0, status: 'pending' }] });
        const rf = vs.host.answer('v1', true);
        assert.equals('v2', rf.visitReply!.generalId);
        assert.isTrue(CFG.visitReplies.female.some(l => l.replace('{general}', '將v1') === rf.visitReply!.text), '女性被拜訪者用女句');
        const rm = vs.host.answer('v3', true);
        assert.isTrue(CFG.visitReplies.male.some(l => l.replace('{general}', '將v3') === rm.visitReply!.text), '男性被拜訪者用男句');
        assert.isTrue(rf.visitReply!.text.indexOf('{') < 0);
    });

    suite.test('TC-IDLE-06 結算：練技能經驗進共用帳本、精力變化、約同好雙方長經驗＋配對友誼、休養回精力', () => {
        const season = { v: 2 };
        const roster = [view('a'), view('b')];
        const { host, calls, book } = makeHost(season, roster);
        const set = (entries: IdleProposal[]): void => { host.ledger.restore({ season: 2, entries }); };
        set([{ season: 2, generalId: 'a', type: 'pair', partnerId: 'b', skillId: 'smithing', sceneId: 'mkt_smithy', lineIdx: 0, status: 'pending' }]);
        const beforeA = book.exp('a', 'smithing', roster[0].stats);
        const beforeB = book.exp('b', 'smithing', roster[1].stats);
        const e0 = host.energy.raw('a');
        assert.isTrue(host.answer('a', true).ok);
        const res = host.settleAll();
        assert.equals(1, res.length);
        assert.isTrue(book.exp('a', 'smithing') > beforeA, '提案人技能經驗寫進共用帳本');
        assert.isTrue(book.exp('b', 'smithing') > beforeB, '同好技能經驗增加');
        assert.isTrue(calls.some(c => c.indexOf('idle_proposal_pair') >= 0), '配對友誼走友誼框架');
        assert.isTrue(host.energy.raw('a') < e0, '練功耗精力');
        assert.equals('settled', host.ledger.of('a')!.status);
        assert.isTrue(res[0].text.indexOf('{') < 0 && res[0].text.indexOf('將a') >= 0);
        // 休養：精力回升；累癱練技能經驗為 0
        const book2 = new LifeSkillBook(); const en = new LifeEnergyBook(undefined, { c: 5 });
        const rest = settleIdleProposal(CFG, { season: 2, generalId: 'c', type: 'rest', lineIdx: 0, status: 'accepted' }, { skills: book2, energy: en, applyPairFriendship: () => undefined }, { general: 'c' });
        assert.isTrue(rest.energyAfter >= 40, `休養後精力 ${rest.energyAfter}`);
        const en2 = new LifeEnergyBook(undefined, { d: 3 });
        const lazy = settleIdleProposal(CFG, { season: 2, generalId: 'd', type: 'practice', skillId: 'smithing', sceneId: 'mkt_smithy', lineIdx: 0, status: 'accepted' }, { skills: book2, energy: en2, applyPairFriendship: () => undefined }, { general: 'd' });
        assert.equals(0, lazy.gained.reduce((s, r) => s + r.gained, 0), '累癱學不進去');
        const vis = settleIdleProposal(CFG, { season: 2, generalId: 'e', type: 'visit', partnerId: 'f', lineIdx: 0, status: 'accepted' }, { skills: book2, energy: new LifeEnergyBook(), applyPairFriendship: (a, b, act) => { calls.push(`v:${act}:${a}:${b}`); } }, { general: 'e', partner: 'f' });
        assert.isTrue(calls.indexOf('v:idle_proposal_visit:e:f') >= 0 && vis.text.indexOf('f') >= 0, '拜訪提升友誼');
        assert.isTrue(proposalLine(CFG, { season: 1, generalId: 'x', type: 'rest', lineIdx: 7, status: 'pending' }, 'Brave', {}).length > 0, 'lineIdx 超出也取得到句子');
    });

    suite.test('TC-IDLE-07 資料接線：不占整季、友誼權重表、精力事件、存檔 roundtrip', () => {
        const matrix = readJson('occupancy-matrix.json');
        assert.isTrue(matrix.activities.indexOf('idleProposal') < 0 && !matrix.rules.idleProposal, '准了不再占整季，矩陣不放 idleProposal');
        const fw = readJson('friendship-action-weights.json').actions as Array<{ actionId: string; delta: number }>;
        for (const k of [CFG.adoptedAction, CFG.types.pair.pairAction!, CFG.types.visit.pairAction!]) assert.isTrue(fw.some(a => a.actionId === k && a.delta > 0), `友誼表缺 ${k}`);
        const ev = readJson('life-energy.json').events as Record<string, number>;
        for (const t of ['practice', 'pair', 'visit', 'rest'] as const) assert.isTrue(typeof ev[CFG.types[t].energyEvent] === 'number', `精力事件缺 ${CFG.types[t].energyEvent}`);
        assert.isTrue(ev[CFG.types.rest.energyEvent] > 0 && ev[CFG.types.practice.energyEvent] < 0);
        const season = { v: 4 };
        const a = makeHost(season, ids(5).map(i => view(i)));
        const pend = a.host.pendingIds();
        a.host.answer(pend[0], true);
        const saved = JSON.parse(JSON.stringify(a.host.save()));
        const b = new IdleProposalHost({
            season: () => 4, adults: () => ids(5).map(i => view(i)), isBusy: () => false, skills: () => new LifeSkillBook(), consumeInteraction: () => true,
            pairFriendship: () => 0, applyPairFriendship: () => undefined, applyAdopted: () => undefined,
        }, undefined, undefined, saved);
        assert.equals(JSON.stringify(pend.filter(id => id !== pend[0]).sort()), JSON.stringify(b.pendingIds().sort()), '讀檔後待回覆名單一致、已准的不再問');
        assert.equals('accepted', b.ledger.of(pend[0])!.status);
    });

    suite.test('TC-IDLE-08 季報接線：換季結算的閒置提案摘要進「本季行動」，面板看得到（PROG-2-10376）', async () => {
        const session = new GameSession(1);
        const adult = (id: string) => ({ id, name: `武將${id}`, faction: 'player', gender: '男', age: 30, hp: 1000, ep: 99, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 60, status: 'alive' }) as unknown as import('../assets/scripts/core/models/GeneralUnit').GeneralConfig;
        session.setRosterStore(new InMemoryRosterStore(['i1', 'i2', 'i3'].map(adult)));
        // 開局先換一季：新一季閒置舉手在換季末才擲出（與實際流程相同）
        await session.advanceSeason(0);
        const pend = session.idleProposalIds();
        assert.isTrue(pend.length > 0, '首季應有閒置武將舉手');
        let accepted = 0;
        for (const id of pend) { if ((await session.answerIdleProposal(id, true)).ok) accepted++; }
        assert.isTrue(accepted > 0, '至少准一件提案才會有結算');
        const payload = await session.advanceSeason(0);
        const lines = payload.idleProposalLines ?? [];
        assert.isTrue(lines.length > 0, '換季 payload 帶上結算摘要');
        const actions = (payload.seasonReportSections ?? []).find((s) => s.id === 'actions');
        assert.isTrue(!!actions, '季報有本季行動區段');
        for (const line of lines) assert.isTrue(actions!.lines.indexOf(line) >= 0, `季報行動區段缺：${line}`);
        const quiet = buildSeasonReportSections({ activity: emptySeasonActivity(), population: { before: 1, after: 1 }, morale: { before: 1, after: 1 }, idleLines: ['阿明練習了武藝'] });
        assert.equals(1, quiet.length, '沒有其他行動時也不漏掉');
        assert.equals('阿明練習了武藝', quiet[0].lines[0]);
    });

    suite.test('TC-IDLE-09 年齡不明不放行：舉手名單只收已知年齡 ≥16 的武將；年齡不明者不舉手，15 歲不舉手（抽籤時）、16 歲以上照常', async () => {
        // 季初會先長一歲再抽籤：14 歲抽籤時是 15 歲，應不舉手；每次用新局（不同種子）各推一季
        const gen = (id: string, age?: number) => ({ id, name: `武將${id}`, faction: 'player', gender: '男', ...(age === undefined ? {} : { age }), hp: 1000, ep: 99, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 60, status: 'alive' }) as unknown as import('../assets/scripts/core/models/GeneralUnit').GeneralConfig;
        const seen = new Set<string>();
        for (let i = 0; i < 10; i++) {
            const session = new GameSession(i + 1);
            session.setRosterStore(new InMemoryRosterStore([gen('noage'), gen('kid14', 14), gen('adult30', 30), gen('teen16', 16)]));
            await session.advanceSeason(0);
            for (const id of session.idleProposalIds()) seen.add(id);
        }
        assert.isFalse(seen.has('noage'), '年齡不明的武將不可舉手');
        assert.isFalse(seen.has('kid14'), '抽籤時 15 歲不在舉手名單（minAge 16）');
        assert.isTrue(seen.has('teen16') || seen.has('adult30'), '已知年齡 ≥16 的武將仍會舉手（對照）');
    });

    return suite;
}
