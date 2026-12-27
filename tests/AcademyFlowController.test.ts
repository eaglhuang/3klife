/**
 * AcademyFlowController — 學府入學與 36 回合修業畫面（PROG-2-9189）
 *
 * 涵蓋：入學資格（最低 15 歲、設定檔可調）、入學令與落盤失敗還原、動作先 commit 再落盤、
 * 結算未確認離開後 recover 接續、離開再回來停在同一回合、打斷點呼叫點、版面 id 與語系鍵對照。
 *
 * Unity 對照：EditMode Test 驗證 Presenter 的狀態機與 ViewModel。
 */
import { AcademyActionError } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_SCHOOL_EVENTS } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import type { AcademyEventPageView } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { AcademyEventPage } from '../assets/scripts/ui/coreux/AcademyEventPage';
import type { UxPage } from '../assets/scripts/ui/coreux/UxPage';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { ACADEMY_FLOW_FALLBACK_ZH_TW, ACADEMY_ORDER, enrollView, sessionView, settleText, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { standaloneAcademyRig, type AcademyApiRig } from './AcademyApiRig';
import { type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { academyEnrollRules, checkEnrollAge, configureAcademyEnrollRules, resetAcademyEnrollRules, shouldRecommendAncestor } from '../assets/scripts/core/systems/nurture/AcademyEnrollRules';
import { isAcademyRecordActive } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { MentorCard } from '../assets/scripts/core/models/MentorCard';
import { supportCardAsMentorCard } from '../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../assets/scripts/shared/support/SupportCardConfig';
import { academyEventContextKey, type AcademyLineEvent } from '../assets/scripts/core/dialogue/AcademyLineSelector';
import { getAcademyLastTrainFx } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import { academyTutorBonds, isTutorBondUnlocked } from '../assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel';
import { ACADEMY_ONBOARDING_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import { summerCampStartTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { ACADEMY_MIDTERM_TURN, type AcademyLegacySupport, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

import { createKnowledgeLedger, earnKnowledge, readSnapshotKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

const ROOT = path.resolve(__dirname, '..');

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }

/** 先祖遺風開獎的一次呼叫紀錄：結算前後的開獎紀錄筆數與回合、先祖名 */
interface DrawCall { beforeHistory: number[]; afterHistory: number[]; afterTurn: number; name?: string }

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function child(patch: Partial<AcademyChildLike> = {}): AcademyChildLike {
    return { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30, ...patch };
}

interface Harness {
    ctrl: AcademyFlowController<FakeHost>;
    port: FakePort;
    enroll: FakeHost;
    session: FakeHost;
    toasts: string[];
    saves: { count: number; fail: boolean };
    rig: AcademyApiRig;
    tokens: { left: number };
    roster: AcademyChildLike[];
    calls: string[];
    clickers: Record<string, () => void>;
    interruptHost: FakeHost;
    draws: DrawCall[];
}

/** 台詞庫替身：記錄每次取句的情境，每個情境兩句，避開 lastLineId */
interface FakeLineBank {
    calls: { contextKey: string; personality: string; lastLineId: string | null; locale?: string }[];
    pickByContext(contextKey: string, personality: string, locale?: string, lastLineId?: string | null): { text: string; key: string; lineId: string } | null;
}

function fakeLineBank(): FakeLineBank {
    const calls: FakeLineBank['calls'] = [];
    return {
        calls,
        pickByContext(contextKey, personality, locale, lastLineId) {
            calls.push({ contextKey, personality, lastLineId: lastLineId ?? null, locale });
            const id = `${contextKey}:0` === lastLineId ? `${contextKey}:1` : `${contextKey}:0`;
            return { text: `台詞「${id}」`, key: contextKey, lineId: id };
        },
    };
}

async function harness(opts: { roster?: AcademyChildLike[]; tokens?: number; interrupt?: boolean; mentors?: MentorCard[]; lineBank?: FakeLineBank; extra?: Partial<AcademyFlowDeps<FakeHost>> } = {}): Promise<Harness> {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll: FakeHost = { node: { active: true }, last: null };
    const session: FakeHost = { node: { active: true }, last: null };
    const toasts: string[] = [];
    // 落盤次數與失敗注入走 save.write 的 persist（rig.saves／rig.fail），保留原本的 h.saves.count／h.saves.fail 寫法
    const saves = {
        get count(): number { return rig.saves.count; },
        get fail(): boolean { return rig.fail.on; },
        set fail(value: boolean) { rig.fail.on = value; },
    };
    const tokens = { left: opts.tokens ?? 1 };
    const roster = opts.roster ?? [child()];
    const calls: string[] = [];
    const clickers: Record<string, () => void> = {};
    const interruptHost: FakeHost = { node: { active: false }, last: null };
    const draws: DrawCall[] = [];
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async (b) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return enroll; },
        mountSessionHost: async (b) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return session; },
        ...(opts.interrupt ? { mountInterruptHost: async (b: { buttonId: string; handler: () => void }[]) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return interruptHost; } } : {}),
        tacticName: (id) => (id === 'TAC_TEST' ? '測試戰法' : undefined),
        onInheritDraw: (b, a, name) => {
            draws.push({
                beforeHistory: (b.ancestralInheritHistory ?? []).map((r) => r.turn),
                afterHistory: (a.ancestralInheritHistory ?? []).map((r) => r.turn),
                afterTurn: a.currentTurn,
                name,
            });
        },
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => opts.mentors ?? [],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens.left,
        consumeToken: () => { if (tokens.left <= 0) return false; tokens.left -= 1; return true; },
        refundToken: () => { tokens.left += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
        onGraduated: (s) => { calls.push(`graduated:${s.childId}`); },
        ...(opts.lineBank ? { lineBank: opts.lineBank } : {}),
        ...(opts.extra ?? {}),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    return { ctrl, port, enroll, session, toasts, saves, rig, tokens, roster, calls, clickers, interruptHost, draws };
}

/** 從目前狀態推進到指定打斷點（沿用 playTurns 的潁川事件與清談處理，不自動結算目標打斷） */
async function stepTo(h: Harness, kind: string): Promise<void> {
    for (let guard = 0; guard < 200; guard++) {
        const snap = h.port.record!.committed;
        if (h.ctrl.mode === 'interrupt' && snap.pendingInterrupt === kind) return;
        if (h.ctrl.mode === 'interrupt') { await h.ctrl.resolveInterrupt(); continue; }
        if (h.ctrl.mode === 'settling') { await h.ctrl.confirm(); continue; }
        const g = snap.gimmickStatePayload as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
        if (g.eventPending) {
            await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' });
        } else if (g.debatePending) {
            const hand = (g.handCards ?? []).length;
            const picks = Array.from({ length: Math.min(3, hand) }, (_, k) => k);
            await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: hand === 0 ? 'SKIP' : `DEBATE:${picks.join(',')}` });
        } else {
            // 有待收新牌時修習會先被攔下問玩家（AcademyPendingCardGuard1226）；這裡代答放棄
            if ((h.port.record!.committed.gimmickStatePayload as { pendingCard?: unknown }).pendingCard) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
            await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        }
    }
    throw new Error(`推進不到打斷點 ${kind}`);
}

/**
 * 模擬大廳的層級：修業頁在第一次畫修業畫面時建節點、關閉時移除；事件頁用真的 AcademyEventPage（節點只建一次），
 * 只把 UxPage 換成假節點（cc 替身畫不出來）。layers 由下到上。
 */
async function eventScreenHarness(): Promise<{ h: Harness; layers: string[]; page: { active: boolean; act: (action: 'opt0' | 'confirm') => void } }> {
    const probe = { active: false, act: (_action: 'opt0' | 'confirm'): void => {} };
    const layers: string[] = [];
    const move = (name: string): void => {
        const i = layers.indexOf(name);
        if (i >= 0) layers.splice(i, 1);
        layers.push(name);
    };
    const parent = { children: layers };
    const eventPage = new AcademyEventPage((_parent, name) => {
        move(name);
        const node = { isValid: true, active: true, parent, setSiblingIndex: () => move(name) };
        return { node, show: () => { node.active = probe.active = true; }, hide: () => { node.active = probe.active = false; }, render: () => {} } as unknown as UxPage;
    });
    const h = await harness({ extra: {
        apply: (host, view) => {
            host.last = view;
            if (host === h.session && layers.indexOf('AcademySessionPage') < 0) layers.push('AcademySessionPage');
        },
        onSessionClosed: () => {
            eventPage.hide();
            const i = layers.indexOf('AcademySessionPage');
            if (i >= 0) layers.splice(i, 1);
        },
        eventPage: {
            render: (view, onAction) => { probe.act = onAction; return eventPage.render(parent as never, view, onAction); },
            hide: () => eventPage.hide(),
        },
    } });
    return { h, layers, page: probe };
}

/** 一路按「訓練 str → 確認」推進 n 回合 */
async function playTurns(h: Harness, n: number): Promise<void> {
    for (let i = 0; i < n; i++) {
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        // 潁川有清談事件與清談大會時先處理
        const rec = h.port.record!.committed;
        const g = rec.gimmickStatePayload as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
        if (g.eventPending) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' });
        if (g.debatePending) {
            const hand = (g.handCards ?? []).length;
            const picks = Array.from({ length: Math.min(3, hand) }, (_, k) => k);
            await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: hand === 0 ? 'SKIP' : `DEBATE:${picks.join(',')}` });
        }
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        // 有待收新牌時修習會先被攔下問玩家（AcademyPendingCardGuard1226）；這裡代答放棄
        if ((h.port.record!.committed.gimmickStatePayload as { pendingCard?: unknown }).pendingCard) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        await h.ctrl.confirm();
    }
}

function layoutIds(name: string): Set<string> {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/ui-spec/layouts/${name}.json`), 'utf8')) as { root: unknown };
    const ids = new Set<string>();
    const walk = (n: { id?: string; children?: unknown[] }): void => {
        if (n.id) ids.add(n.id);
        for (const c of n.children ?? []) walk(c as { id?: string; children?: unknown[] });
    };
    walk(json.root as { id?: string; children?: unknown[] });
    return ids;
}

export function createAcademyFlowControllerSuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowController (學府入學與修業 PROG-2-9189)');

    suite.test('入學規則：最低 15 歲來自設定；未滿回傳還差幾年；及冠才推薦先祖教官', () => {
        resetAcademyEnrollRules();
        assert.equals(15, academyEnrollRules().minEnrollAge);
        assert.equals(3, checkEnrollAge(12).yearsShort);
        assert.isTrue(checkEnrollAge(15).ok);
        assert.isTrue(checkEnrollAge(14.9).yearsShort === 1);
        assert.isFalse(shouldRecommendAncestor(14));
        assert.isTrue(shouldRecommendAncestor(15));
        configureAcademyEnrollRules({ minEnrollAge: 18 });
        assert.equals(2, checkEnrollAge(16).yearsShort);
        configureAcademyEnrollRules({ minEnrollAge: 'x' as unknown as number });
        assert.equals(15, academyEnrollRules().minEnrollAge, '壞值退回預設');
        resetAcademyEnrollRules();
    });

    suite.test('設定檔 academy-enroll-rules.json 與內建預設一致，且 ServiceLoader 有載入它', () => {
        const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-enroll-rules.json'), 'utf8')) as Record<string, number>;
        configureAcademyEnrollRules(json);
        assert.equals(json.minEnrollAge, academyEnrollRules().minEnrollAge);
        assert.equals(json.mentorSlotsBase, academyEnrollRules().mentorSlotsBase);
        resetAcademyEnrollRules();
        const loader = fs.readFileSync(path.join(ROOT, 'assets/scripts/core/managers/ServiceLoader.ts'), 'utf8');
        assert.isTrue(loader.indexOf('ACADEMY_ENROLL_RULES_JSON') >= 0 && loader.indexOf('configureAcademyEnrollRules') >= 0);
    });

    suite.test('入學令不足：前往商城收起入學畫面並打開商城；商城關閉後回到入學畫面，張數更新', async () => {
        resetAcademyEnrollRules();
        const opened: string[] = [];
        const h = await harness({ roster: [child({ age: 15 })], tokens: 0, extra: { openShop: () => { opened.push('shop'); } } });
        await h.ctrl.openEnroll();
        assert.equals('缺入學令：下一季會再發一張，也可以到商城買', h.enroll.last!.texts.acEnrollNotice);
        h.clickers.btnAcEnrollShop();
        assert.equals(1, opened.length);
        assert.isFalse(h.enroll.node.active);
        h.tokens.left = 1;
        await h.ctrl.returnFromShop();
        assert.isTrue(h.enroll.node.active);
        assert.equals('', h.enroll.last!.texts.acEnrollNotice);
        assert.isTrue(h.enroll.last!.enabled.btnAcEnrollConfirm);
    });

    suite.test('未滿 15 歲：入學鈕不可按並顯示還差幾年；強行呼叫 enroll 也不成立，入學令不扣', async () => {
        resetAcademyEnrollRules();
        const h = await harness({ roster: [child({ age: 12 })] });
        await h.ctrl.openEnroll();
        assert.isFalse(h.enroll.last!.enabled.btnAcEnrollConfirm);
        assert.equals('15 歲及冠方可入學（還差 3 年）', h.enroll.last!.texts.acEnrollHint);
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(1, h.tokens.left);
        assert.equals(null, h.port.record);
    });

    suite.test('滿 15 歲可入學：潁川、客卿任教、扣 1 張入學令、紀錄落盤、5 所學府只開潁川', async () => {
        resetAcademyEnrollRules();
        const h = await harness({ roster: [child({ age: 15 })] });
        await h.ctrl.openEnroll();
        assert.isTrue(h.enroll.last!.enabled.btnAcEnrollConfirm);
        assert.equals(ACADEMY_ORDER.filter((a) => a.open).length, 1);
        assert.isTrue(h.enroll.last!.texts.acAcademyLabel1.indexOf('即將開放') >= 0);
        // 未開放學府灰階停用，潁川仍可點（新手報告 #9）
        assert.isFalse(h.enroll.last!.enabled!.btnAcAcademy1);
        assert.isTrue(h.enroll.last!.enabled!.btnAcAcademy0);
        assert.isTrue(await h.ctrl.enroll());
        assert.equals(0, h.tokens.left);
        const rec = h.port.record!;
        assert.equals('ACAD_YINGCHUAN', rec.committed.academyId);
        assert.equals(1, rec.committed.currentTurn);
        assert.isTrue(rec.acknowledged);
        assert.isTrue(h.saves.count >= 1);
        assert.isTrue(h.session.node.active && !h.enroll.node.active);
        assert.equals('第 1 / 36 回合', h.session.last!.texts.acSessTurn);
    });

    suite.test('帶支援卡入學：卡上的提示戰法固定進快照（G07）', async () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: SupportCardV1[] };
        const card = raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!;
        const h = await harness({ mentors: [supportCardAsMentorCard(card, 0)] });
        await h.ctrl.openEnroll();
        assert.isTrue(await h.ctrl.enroll());
        assert.equals('TACA_01,TACA_03', (h.port.record!.committed.academyHintCandidates ?? []).join());
        assert.equals(20, h.port.record!.committed.knowledgeLedger?.balance);
    });

    suite.test('沒有入學令不能入學；其他學府點了只提示即將開放', async () => {
        const h = await harness({ tokens: 0 });
        await h.ctrl.openEnroll();
        assert.isFalse(h.enroll.last!.enabled.btnAcEnrollConfirm);
        assert.isFalse(await h.ctrl.enroll());
        h.ctrl.pickAcademy(2);
        assert.isTrue(h.toasts[h.toasts.length - 1].indexOf('江東督府') >= 0);
        assert.equals(null, h.port.record);
    });

    suite.test('入學落盤失敗：紀錄還原成沒有、入學令退回、不進修業畫面', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        h.saves.fail = true;
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(null, h.port.record);
        assert.equals(1, h.tokens.left);
        assert.isFalse(h.session.node.active);
        assert.isTrue(h.enroll.last!.texts.acEnrollNotice.length > 0);
    });

    suite.test('動作先 commit 再落盤：訓練後進結算畫面，確認後回到可操作；落盤失敗則回到動作前', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const turn0 = h.port.record!.committed.currentTurn;
        h.saves.fail = true;
        assert.isFalse(await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' }));
        assert.equals(turn0, h.port.record!.committed.currentTurn, '落盤失敗：回合不前進');
        assert.isTrue(h.port.record!.acknowledged);
        assert.equals('idle', h.ctrl.mode);
        h.saves.fail = false;
        assert.isTrue(await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' }));
        assert.equals('settling', h.ctrl.mode);
        assert.isFalse(h.port.record!.acknowledged, '結算確認前紀錄是未確認');
        assert.equals(turn0 + 1, h.port.record!.committed.currentTurn);
        assert.isTrue(h.session.last!.actives.btnAcConfirm);
        assert.isFalse(h.session.last!.enabled.btnAcTrain_str === undefined);
        await h.ctrl.confirm();
        assert.equals('idle', h.ctrl.mode);
        assert.isTrue(h.port.record!.acknowledged);
    });

    suite.test('結算中暫離＝確認後離開；回來停在同一回合，不算異常中斷', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'REST' });
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.leave();
        assert.isFalse(h.session.node.active);
        assert.isTrue(h.port.record!.acknowledged);
        await h.ctrl.openFromMenu();
        assert.isTrue(h.session.node.active);
        assert.equals(turn, h.port.record!.committed.currentTurn);
        assert.equals(0, h.port.record!.committed.sessionCrashCounter);
        assert.equals('idle', h.ctrl.mode);
    });

    suite.test('異常中斷（結算沒確認就關閉）：重開接續同一回合、直接顯示上次結果並累計中斷次數', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'str' });
        const turn = h.port.record!.committed.currentTurn;
        // 模擬重新載入：換一個新控制器，紀錄還在 port 裡且是未確認
        const h2 = await harness();
        h2.port.record = JSON.parse(JSON.stringify(h.port.record)) as PersistedAcademyRecord;
        await h2.ctrl.openFromMenu();
        assert.equals(turn, h2.port.record!.committed.currentTurn);
        assert.equals(1, h2.port.record!.committed.sessionCrashCounter);
        assert.equals('settling', h2.ctrl.mode);
        assert.isTrue(h2.session.last!.texts.acSessLog.indexOf('settle.recovered') >= 0 || h2.session.last!.texts.acSessLog.indexOf('尚未確認') >= 0);
    });

    suite.test('修業無法放棄：沒有放棄入口；進行中再次入學被擋', async () => {
        const h = await harness({ tokens: 2 });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.isTrue(h.clickers.btnAcLeave !== undefined);
        assert.isTrue(Object.keys(h.clickers).every((id) => id.toLowerCase().indexOf('abandon') < 0 && id.toLowerCase().indexOf('giveup') < 0));
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(1, h.tokens.left, '第二次入學不扣令');
    });

    suite.test('打得完 36 回合：第 18／27 回合與結業都由打斷彈窗宿主呈現；結業時呼叫 onGraduated', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await playTurns(h, 17);
        // 第 18 回合開始前：期中考評打斷
        assert.equals(18, h.port.record!.committed.currentTurn);
        assert.equals('interrupt', h.ctrl.mode);
        assert.isTrue(h.interruptHost.node.active, '期中打斷由彈窗宿主顯示');
        assert.isTrue(h.interruptHost.last!.actives.interruptOption0, '期中有三個方針');
        for (let guard = 0; guard < 80 && h.ctrl.mode !== 'graduated'; guard++) {
            // 結業確認打斷一解完就停：之後再按「確認」會關畫面並清掉祈禱面板（離開畫面本來就要清）
            if (h.ctrl.mode === 'interrupt') { await h.ctrl.resolveInterrupt(); if ((h.ctrl.mode as string) === 'graduated') break; }
            await playTurns(h, 1);
        }
        assert.isTrue(h.port.record!.committed.graduated);
        assert.equals('graduated', h.ctrl.mode);
        // 結業年女神祈禱先演（結果面板），玩家按確定後才進結業結算
        assert.isFalse(h.calls.indexOf('graduated:c1') >= 0, '祈禱確認前不開結業結算');
        await h.ctrl.dismissPrayer();
        assert.isTrue(h.calls.indexOf('graduated:c1') >= 0, '預留給 9191 的呼叫點');
        assert.isFalse(isAcademyRecordActive(h.port.record), '結業後不再凍結外界時間');
    });

    suite.test('沒有彈窗接手時打斷點顯示占位並可用預設選項繼續', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await playTurns(h, 17);
        assert.equals('interrupt', h.ctrl.mode);
        assert.isTrue(h.session.last!.actives.acInterruptBox);
        assert.isFalse(h.session.last!.actives.acTrainBox);
        h.clickers.btnAcInterrupt();
        await new Promise((r) => setTimeout(r, 0));
        assert.equals('idle', h.ctrl.mode);
    });

    suite.test('期中打斷：未點選方針時確認鈕不可按；點選 BALANCE 後確認，寫入快照並關閉彈窗', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await playTurns(h, 17);
        assert.equals('interrupt', h.ctrl.mode);
        assert.isFalse(h.interruptHost.last!.enabled.interruptConfirm, '選擇型未點選前不可確認');
        h.clickers.interruptConfirm();
        await flush();
        assert.equals('interrupt', h.ctrl.mode, '未點選時確認無效');
        h.clickers.interruptOption1();
        await flush();
        assert.isTrue(h.interruptHost.last!.enabled.interruptConfirm);
        assert.isTrue(h.interruptHost.last!.texts.interruptOptionLabel1.indexOf('ui.academy.int.picked') === 0, '已選項高亮');
        h.clickers.interruptConfirm();
        await flush();
        assert.equals('BALANCE', h.port.record!.committed.midtermPolicy);
        assert.equals('idle', h.ctrl.mode);
        assert.isFalse(h.interruptHost.node.active, '結算後彈窗關閉');
    });

    suite.test('弱冠禮：點選第二個戰法再確認，戰法寫入學到清單（RESOLVE_INTERRUPT 對應 selectedOptionId）', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'COMING_OF_AGE');
        const options = h.port.record!.committed.interruptOptions;
        assert.isTrue(options.length >= 2, '弱冠禮有候選');
        h.clickers.interruptOption1();
        await flush();
        h.clickers.interruptConfirm();
        await flush();
        const c = h.port.record!.committed;
        assert.isTrue(c.learnedTactics.indexOf(options[1]) >= 0 || c.learnedTraits.indexOf(options[1]) >= 0, '選中的候選寫入');
        assert.equals('idle', h.ctrl.mode);
    });

    suite.test('先祖遺風開獎：第 18、27 回合打斷結算後各呼叫一次，傳入結算前後快照（先祖有遺風時）', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'MIDTERM');
        // 掛上先祖遺風（無先祖時引擎不記開獎），再從大廳重進讓快取吃到新快照
        const legacy: AcademyLegacySupport = { statBonusPct: {}, traitSeeds: [], weightedBlueStars: 70, primaryStat: 'int', pinkStars: 3, pinkAptitudeTarget: 'cavalry' };
        h.port.record!.committed.legacySupport = legacy;
        await h.ctrl.openFromMenu();
        assert.equals('interrupt', h.ctrl.mode);
        await h.ctrl.resolveInterrupt('STRENGTH');
        assert.equals(1, h.draws.length, '第 18 回合呼叫一次');
        assert.equals(18, h.draws[0].afterTurn);
        assert.equals(0, h.draws[0].beforeHistory.length, '結算前沒有開獎紀錄');
        assert.equals(1, h.draws[0].afterHistory.length, '結算後多一筆第 18 回合紀錄');
        assert.equals(18, h.draws[0].afterHistory[0]);
        await stepTo(h, 'COMING_OF_AGE');
        h.clickers.interruptOption0();
        await flush();
        h.clickers.interruptConfirm();
        await flush();
        assert.equals(2, h.draws.length, '第 27 回合再呼叫一次，共兩次');
        assert.equals(27, h.draws[1].afterTurn);
        assert.equals(1, h.draws[1].beforeHistory.length);
        assert.equals(2, h.draws[1].afterHistory.length);
    });

    suite.test('重進還原打斷：暫離後回來仍停在同一打斷點並重新彈出彈窗', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'MIDTERM');
        assert.isTrue(h.interruptHost.node.active);
        await h.ctrl.leave();
        assert.isFalse(h.interruptHost.node.active, '暫離後彈窗收起');
        await h.ctrl.openFromMenu();
        assert.equals('interrupt', h.ctrl.mode);
        assert.equals(18, h.port.record!.committed.currentTurn);
        assert.isTrue(h.interruptHost.node.active, '重進後重新彈出');
        assert.isTrue(h.interruptHost.last!.actives.interruptOption2, '方針仍是三選一');
    });

    suite.test('版面 id 對照：入學與修業兩個 view 的每個 key 都在對應 layout 的節點 id 裡', async () => {
        const enrollIds = layoutIds('academy-enroll-main');
        const sessionIds = layoutIds('academy-session-main');
        const h = await harness();
        await h.ctrl.openEnroll();
        const missing: string[] = [];
        const check = (view: AcademyFlowViewState, ids: Set<string>, tag: string): void => {
            for (const group of [view.texts, view.actives, view.enabled, view.fills ?? {}]) {
                for (const key of Object.keys(group)) if (!ids.has(key)) missing.push(`${tag}:${key}`);
            }
        };
        check(h.enroll.last!, enrollIds, 'enroll');
        await h.ctrl.enroll();
        check(h.session.last!, sessionIds, 'session');
        // 每個綁定的按鈕 id 也必須存在
        for (const id of Object.keys(h.clickers)) if (!enrollIds.has(id) && !sessionIds.has(id)) missing.push(`button:${id}`);
        assert.equals('', missing.join(','));
        // 無子嗣時的空畫面也只用合法 id
        const empty = enrollView({ childCount: 0, child: null, childIndex: 0, yearsShort: 0, ancestorRecommended: false, mentorSlots: 3, mentors: [], guestTeaching: false, controlMode: 'MANUAL' as never, tokens: 0, notice: '', canEnroll: false });
        check(empty, enrollIds, 'empty');
        assert.isTrue(empty.actives.acEnrollEmpty);
    });

    suite.test('語系：fallback 表的每個 ui.academy.flow.* 鍵四語系 JSON 都有；佔位符個數一致', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const bundles = langs.map((l) => JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${l}.json`), 'utf8')) as Record<string, string>);
        const problems: string[] = [];
        for (const key of Object.keys(ACADEMY_FLOW_FALLBACK_ZH_TW)) {
            if (key.indexOf('ui.academy.flow.') !== 0) continue;
            const holders = (s: string): number => (s.match(/\{\d+\}/g) ?? []).length;
            bundles.forEach((b, i) => {
                if (typeof b[key] !== 'string') problems.push(`${langs[i]}缺${key}`);
                else if (holders(b[key]) !== holders(ACADEMY_FLOW_FALLBACK_ZH_TW[key])) problems.push(`${langs[i]}佔位符不同${key}`);
            });
            assert.equals(ACADEMY_FLOW_FALLBACK_ZH_TW[key], bundles[0][key], `zh-TW 與 fallback 一致：${key}`);
        }
        assert.equals('', problems.join(';'));
    });

    suite.test('修業畫面：潁川清談手牌與事件選項顯示；blocked 時訓練與休息仍可按（按下去跳提示）', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const snap = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        const g = snap.gimmickStatePayload as unknown as { eventPending: string | null; handCards: unknown[] };
        g.eventPending = 'EVT_SHUIJING_QUESTION';
        const view = sessionView({ snapshot: snap, childName: '少主', mode: 'idle', settle: null, notice: '', pickedCards: [] });
        assert.isTrue(view.actives.btnAcEventA && view.actives.btnAcEventB);
        assert.isTrue(view.enabled.btnAcRest);
        assert.isTrue(view.enabled.btnAcTrain_int);
        assert.isTrue(view.texts.acEventALabel.indexOf('兵爭') >= 0);
    });

    suite.test('被清談／事件擋住的失敗：提示白話「請先完成清談或事件」，不顯示操作失敗', async () => {
        const h = await harness();
        const failText = (h.ctrl as unknown as { _failText(e: unknown, k: string): string })._failText.bind(h.ctrl);
        const blocked = failText(new AcademyActionError('須先完成學府專屬互動 EVENT'), 'sess.err.action');
        assert.contains(blocked, '請先完成清談或事件');
        assert.isTrue(blocked.indexOf('失敗') < 0, blocked);
    });

    suite.test('期中考三選一做完：跳出期中結果，其他打斷不跳', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const prev = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        prev.pendingInterrupt = 'MIDTERM';
        const next = JSON.parse(JSON.stringify(prev)) as AcademyStateSnapshot;
        next.pendingInterrupt = null;
        next.chronicles = [...prev.chronicles, { turn: 18, kind: 'MIDTERM_MISSED', title: 'x', description: 'ui.academy.chronicle.desc.midterm_missed', descArgs: [1000, -10, 5] } as never];
        const report = (h.ctrl as unknown as { _reportMidtermResult(a: unknown, p: unknown, n: unknown): void })._reportMidtermResult.bind(h.ctrl);
        const before = h.toasts.length;
        report({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'BALANCE' }, prev, next);
        assert.equals(before + 1, h.toasts.length);
        report({ actionType: 'TRAIN', targetStat: 'str' }, prev, next);
        report({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'a' }, { ...prev, pendingInterrupt: 'SEASON_EVENT' }, next);
        assert.equals(before + 1, h.toasts.length, '訓練與其他打斷不跳期中結果');
    });

    suite.test('學識點與師承提示：畫面顯示餘額、提示用戰法名，紀事不露原始 id', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const snap = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        snap.academyHintCandidates = ['TACA_01', 'TACA_02', 'TACA_03', 'TACA_04', 'TACA_99'];
        snap.academyHintCounts = {};
        const base = { childName: '少主', mode: 'idle' as const, settle: null, notice: '', pickedCards: [] };
        const empty = sessionView({ ...base, snapshot: snap });
        assert.equals('學識點 20', empty.texts.acSessPoints);
        assert.equals('', empty.texts.acSessHints);

        snap.academyHintCounts = { TACA_01: 2, TACA_99: 1 };
        snap.chronicles = [{ turn: 3, title: '師承提示', description: '獲得提示 TACA_01（Lv 2）', highlightScore: 1 }];
        const view = sessionView({ ...base, snapshot: snap });
        assert.equals('師承提示：識人慧眼 Lv2（便宜 20%）、未命名戰法 Lv1（便宜 10%）', view.texts.acSessHints);
        assert.equals('紀事：師承提示 識人慧眼（Lv 2）（3）', view.texts.acSessLog);

        snap.academyHintCounts = { TACA_01: 1, TACA_02: 1, TACA_03: 1, TACA_04: 1 };
        assert.contains(sessionView({ ...base, snapshot: snap }).texts.acSessHints, '等 4 項');

        const settle = settleText((key) => key, {
            turn: 3, gains: [], energyBefore: 80, energyAfter: 60, pointsBefore: 20, pointsAfter: 22,
            hintsGained: [{ tacticId: 'TACA_01', level: 1, discountPct: 10 }],
            chronicles: [
                { turn: 3, title: '師承提示', description: '獲得提示 TACA_01（Lv 1）' },
                { turn: 3, title: '重大共鳴' }, { turn: 3, title: '天賦覺醒' },
            ],
            recovered: false, crashWarning: 0,
        });
        assert.contains(settle, '學識點 20 → 22');
        assert.contains(settle, '師承提示：識人慧眼 Lv1（便宜 10%）');
        assert.contains(settle, '天賦覺醒');
        assert.isTrue(settle.indexOf('TACA_') < 0);
        assert.isTrue(settle.indexOf('紀事：師承提示') < 0);
    });

    suite.test('學識點：訓練結算畫面顯示前後值', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        assert.equals('settling', h.ctrl.mode);
        assert.contains(h.session.last!.texts.acSessLog, '學識點 20 → 22');
        assert.equals('學識點 22', h.session.last!.texts.acSessPoints);
    });

    suite.test('季事件打斷點：借用 A／B 按鈕二選一，顯示事件名與兩個選項，並顯示心情數值', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const snap = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        snap.pendingInterrupt = 'SEASON_EVENT';
        snap.interruptOptions = ['A', 'B'];
        snap.seasonEventPending = 'SE_STUDY_CIRCLE';
        snap.mood = 80;
        const view = sessionView({ snapshot: snap, childName: '少主', mode: 'interrupt', settle: null, notice: '', pickedCards: [] });
        assert.equals('讀書會缺人手', view.texts.acGimmickTitle);
        assert.equals('硬著頭皮加入（至少有點心）', view.texts.acEventALabel);
        assert.equals('裝忙溜回宿舍', view.texts.acEventBLabel);
        assert.isTrue(view.actives.btnAcEventA && view.actives.btnAcEventB && view.enabled.btnAcEventA && view.enabled.btnAcEventB);
        assert.isFalse(view.actives.acInterruptBox);
        assert.isFalse(view.enabled.btnAcRest);
        assert.equals('絕佳', view.texts.acMoodChip_EXCELLENT);
        assert.contains(view.texts.acSessEnergy, '精力 100 / 100');
    });

    suite.test('季事件彈窗：標題與兩個選項有字；沒點選按確認不結算，點 B 再確認就結算 B', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SEASON_EVENT');
        const eventId = h.port.record!.committed.seasonEventPending!;
        // 入學有一半機率先接連鎖開頭（段 id 不在一般季事件池）；兩種都要能選、能結算
        const poolDef = ACADEMY_GROWTH_RULES.seasonEvent.pool.find((e) => e.id === eventId);
        const def = poolDef ?? { title: '', options: [{ label: '' }, { label: '' }] };
        const shown = h.interruptHost.last!;
        assert.isTrue(h.interruptHost.node.active);
        assert.equals('季事件', shown.texts.interruptTitle);
        if (poolDef) assert.equals(def.title, shown.texts.interruptBody);
        assert.isTrue(shown.actives.interruptOption0 && shown.actives.interruptOption1);
        if (poolDef) assert.equals(def.options[1].label, shown.texts.interruptOptionLabel1);

        h.clickers.interruptConfirm();
        await flush();
        assert.equals('SEASON_EVENT', h.port.record!.committed.pendingInterrupt, '沒點選不可結算');

        h.clickers.interruptOption1();
        h.clickers.interruptConfirm();
        await flush();
        const after = h.port.record!.committed;
        assert.isFalse(after.pendingInterrupt === 'SEASON_EVENT');
        if (poolDef) {
            assert.isTrue((after.seasonEventDoneIds ?? []).indexOf(eventId) >= 0);
            assert.contains(after.chronicles.map((c) => (c.descArgs ?? []).join('|')).join('／'), def.options[1].label);
        } else {
            assert.isTrue((after.eventChainTriggered ?? []).some((t) => t.segmentId === eventId), '連鎖段記入已觸發');
        }
        assert.isFalse(h.interruptHost.node.active);
    });

    suite.test('季事件只出現一次：有彈窗宿主時以彈窗為主，修業畫面不再同時顯示 A／B 選項框', async () => {
        const h = await harness({ interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SEASON_EVENT');
        assert.isTrue(h.interruptHost.node.active, '彈窗應顯示');
        const view = h.session.last!;
        assert.isFalse(view.actives.acGimmickBox === true, '彈窗已顯示，修業畫面的選項框不可重複出現');
        assert.isFalse(view.actives.btnAcEventA === true || view.actives.btnAcEventB === true, '修業畫面的 A／B 鈕不可重複出現');
        assert.isFalse(view.actives.acInterruptBox === true, '占位框也不可出現');
    });

    suite.test('季事件只出現一次：沒有彈窗宿主時，由修業畫面 A／B 選項框承接', async () => {
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SEASON_EVENT');
        const view = h.session.last!;
        assert.isTrue(view.actives.acGimmickBox === true && view.actives.btnAcEventA === true && view.actives.btnAcEventB === true);
    });

    suite.test('先祖遺風：不帶先祖教官的子嗣，入學時寫入祖位藍因子星數，期中結算後開獎一次', async () => {
        const blue = (id: string, level: number): { id: string; type: string; level: number } => ({ id, type: 'blue', level });
        const roster = [
            child({ fatherId: 'dad', motherId: 'mom' } as Partial<AcademyChildLike>),
            { id: 'dad', name: '父', age: 50, status: 'dead', genes: [blue('gene_command', 4)] },
            { id: 'mom', name: '母', age: 48, status: 'dead', genes: [blue('gene_discipline', 3)] },
        ] as unknown as AcademyChildLike[];
        const h = await harness({ roster, interrupt: true });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.equals(7, h.port.record!.committed.legacySupport?.weightedBlueStars);
        await stepTo(h, 'MIDTERM');
        await h.ctrl.resolveInterrupt();
        const history = h.port.record!.committed.ancestralInheritHistory ?? [];
        assert.equals(1, history.length);
        assert.equals(ACADEMY_MIDTERM_TURN, history[0].turn);
        assert.equals(1, h.draws.length);
    });

    suite.test('PROG-2-9609 開局義子（adoptSource=starter）：14 歲納入名冊且差 1 年被擋，滿 15 歲解鎖入學', async () => {
        resetAcademyEnrollRules();
        const starterZhaoyun: AcademyChildLike = {
            id: 'zhaoyun',
            name: '趙雲',
            age: 14,
            adoptSource: 'starter',
            str: 85,
            lea: 80,
            int: 75,
            pol: 70,
            cha: 88,
        };
        const h = await harness({ roster: [starterZhaoyun] });
        const list = h.ctrl.enrollChildren();
        assert.equals(1, list.length);
        assert.equals('趙雲', list[0].name);

        await h.ctrl.openEnroll();
        assert.isFalse(h.enroll.last!.enabled.btnAcEnrollConfirm, '14 歲不可按入學');
        assert.equals('15 歲及冠方可入學（還差 1 年）', h.enroll.last!.texts.acEnrollHint);
        assert.isFalse(await h.ctrl.enroll(), '14 歲強行入學失敗');

        // 第二年滿 15 歲
        starterZhaoyun.age = 15;
        await h.ctrl.openEnroll();
        assert.isTrue(h.enroll.last!.enabled.btnAcEnrollConfirm, '滿 15 歲解鎖入學按鈕');
        assert.isTrue(await h.ctrl.enroll(), '滿 15 歲可正常入學');
        assert.equals(0, h.tokens.left);
        assert.equals('ACAD_YINGCHUAN', h.port.record!.committed.academyId);
    });

    suite.test('PROG-2-9609 學府籌備看板：名冊無可入學子嗣時展示倒數名單與三項推薦導流（教官池、結緣、入學令）', async () => {
        resetAcademyEnrollRules();
        // 名冊只有 14 歲趙雲與 13 歲小兒，但均無 fate.choice/youth，且未標記 starter（模擬無適齡可入學子嗣）
        const roster: AcademyChildLike[] = [
            { id: 'zy', name: '趙雲', age: 14, str: 80, lea: 80, int: 70, pol: 70, cha: 80 },
            { id: 'kid', name: '小寶', age: 13, str: 20, lea: 20, int: 20, pol: 20, cha: 20 },
        ];
        const h = await harness({ roster });
        assert.equals(0, h.ctrl.enrollChildren().length);

        const upcoming = h.ctrl.prepUpcomingStudents();
        assert.equals(2, upcoming.length);
        assert.equals('趙雲', upcoming[0].name);
        assert.equals(1, upcoming[0].yearsUntilEnroll);
        assert.equals('小寶', upcoming[1].name);
        assert.equals(2, upcoming[1].yearsUntilEnroll);

        await h.ctrl.openEnroll();
        const emptyText = h.enroll.last!.texts.acEnrollEmpty;
        assert.isTrue(emptyText.indexOf('【學府籌備看板】') >= 0, '應包含學府籌備看板標題');
        assert.isTrue(emptyText.indexOf('趙雲（14 歲，距入學還差 1 年）') >= 0, '應包含即將及冠倒數名單');
        assert.isTrue(emptyText.indexOf('前往轉蛋教官池') >= 0, '應包含教官池導流');
        assert.isTrue(emptyText.indexOf('前往結緣') >= 0, '應包含結緣導流');
        assert.isTrue(emptyText.indexOf('備妥入學令') >= 0, '應包含入學令提示');
    });

    // ---- linewire（PROG-2-11573）：主流程呼叫選句器並顯示台詞 ----
    const bubbleOf = (h: Harness): string => h.session.last!.texts.acLineBubble ?? '';
    const ctxOf = (event: AcademyLineEvent): string => academyEventContextKey(event)!;
    const expectLine = (h: Harness, bank: FakeLineBank, event: AcademyLineEvent, label: string): void => {
        const ctx = ctxOf(event);
        assert.isTrue(bank.calls.some((c) => c.contextKey === ctx), `${label}：應以情境 ${ctx} 呼叫選句器`);
        assert.isTrue(bubbleOf(h).indexOf(`台詞「${ctx}:`) >= 0, `${label}：泡泡應顯示該情境的句子，實際「${bubbleOf(h)}」`);
        assert.isTrue(h.session.last!.actives.acLineBubble === true, `${label}：泡泡節點應顯示`);
    };
    const startWithBank = async (): Promise<{ h: Harness; bank: FakeLineBank }> => {
        resetAcademyEnrollRules();
        const bank = fakeLineBank();
        const h = await harness({ lineBank: bank });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        return { h, bank };
    };

    suite.test('linewire：版面有 acLineBubble 節點（相對比例定位），沒有台詞時不顯示', async () => {
        assert.isTrue(layoutIds('academy-session-main').has('acLineBubble'));
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.equals('', bubbleOf(h));
        assert.isFalse(h.session.last!.actives.acLineBubble);
    });

    suite.test('linewire：入學後修業畫面顯示入學台詞', async () => {
        const { h, bank } = await startWithBank();
        expectLine(h, bank, { kind: 'enroll' }, '入學');
    });

    suite.test('linewire：訓練成功顯示成功台詞', async () => {
        const { h, bank } = await startWithBank();
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        const fx = getAcademyLastTrainFx(h.port.record!.committed)!;
        assert.isFalse(fx.failed, '第一次訓練體力充足，應成功');
        expectLine(h, bank, { kind: 'training_success' }, '訓練成功');
    });

    suite.test('linewire：訓練失敗顯示失敗台詞', async () => {
        const { h, bank } = await startWithBank();
        let failedSeen = false;
        for (let i = 0; i < 24 && !failedSeen; i++) {
            if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
            if (h.ctrl.mode === 'interrupt') { await h.ctrl.resolveInterrupt(); continue; }
            const g = h.port.record!.committed.gimmickStatePayload as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
            if (g.eventPending) { await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' }); continue; }
            if (g.debatePending) { await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: (g.handCards ?? []).length === 0 ? 'SKIP' : `DEBATE:${Array.from({ length: Math.min(3, (g.handCards ?? []).length) }, (_, k) => k).join(',')}` }); continue; }
            await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
            failedSeen = getAcademyLastTrainFx(h.port.record!.committed)?.failed === true;
        }
        assert.isTrue(failedSeen, '連續訓練不休息，體力見底後應出現失敗');
        expectLine(h, bank, { kind: 'training_fail' }, '訓練失敗');
    });

    suite.test('linewire：休息顯示休息台詞', async () => {
        const { h, bank } = await startWithBank();
        await h.ctrl.act({ actionType: 'REST' });
        expectLine(h, bank, { kind: 'rest' }, '休息');
    });

    suite.test('linewire：進入夏訓回合時顯示夏訓開始台詞（優先於一般訓練台詞）', async () => {
        const { h, bank } = await startWithBank();
        const start = summerCampStartTurn();
        let guard = 0;
        while (h.port.record!.committed.currentTurn < start && guard++ < 200) {
            const before = h.port.record!.committed.currentTurn;
            await playTurns(h, 1);
            if (before < start && h.port.record!.committed.currentTurn >= start) break;
        }
        assert.isTrue(h.port.record!.committed.currentTurn >= start, '應推進到夏訓回合');
        expectLine(h, bank, { kind: 'summer_camp' }, '夏訓開始');
    });

    suite.test('linewire：弱冠打斷結算後顯示弱冠台詞', async () => {
        const { h, bank } = await startWithBank();
        await stepTo(h, 'COMING_OF_AGE');
        assert.equals('COMING_OF_AGE', h.port.record!.committed.pendingInterrupt);
        await h.ctrl.resolveInterrupt();
        assert.equals(null, h.port.record!.committed.pendingInterrupt ?? null);
        expectLine(h, bank, { kind: 'coming_of_age' }, '弱冠');
    });

    suite.test('linewire：買戰法、升學堂、師恩三個通知入口各顯示對應台詞', async () => {
        const { h, bank } = await startWithBank();
        const events: { kind: 'buy_skill' | 'hall_upgrade' | 'mentor_thanks'; label: string }[] = [
            { kind: 'buy_skill', label: '買戰法' }, { kind: 'hall_upgrade', label: '升學堂' }, { kind: 'mentor_thanks', label: '師恩' },
        ];
        for (const e of events) {
            assert.isTrue(await h.ctrl.noticeLine(e.kind), `${e.label}：應成功顯示`);
            expectLine(h, bank, { kind: e.kind }, e.label);
        }
    });

    suite.test('linewire：台詞 lineId 記進快照 recentLineIds，同情境連續出現時避開上一句，且不超過上限', async () => {
        const { h, bank } = await startWithBank();
        const enrollCtx = ctxOf({ kind: 'enroll' });
        assert.isTrue((h.port.record!.committed as { recentLineIds?: string[] }).recentLineIds?.includes(`${enrollCtx}:0`) === true, '入學句應入 recentLineIds');
        await h.ctrl.noticeLine('mentor_thanks');
        await h.ctrl.noticeLine('mentor_thanks');
        const thanks = bank.calls.filter((c) => c.contextKey === ctxOf({ kind: 'mentor_thanks' }));
        assert.equals(2, thanks.length);
        assert.equals(`${ctxOf({ kind: 'mentor_thanks' })}:0`, thanks[1].lastLineId, '第二次取句應避開第一次的 lineId');
        for (let i = 0; i < 12; i++) await h.ctrl.noticeLine('buy_skill');
        const ids = (h.port.record!.committed as { recentLineIds?: string[] }).recentLineIds ?? [];
        assert.isTrue(ids.length > 0 && ids.length <= 8, `recentLineIds 應有上限，實際 ${ids.length}`);
    });

    suite.test('linewire：沒接台詞庫或取不到句時不顯示也不出錯', async () => {
        const empty: FakeLineBank = { calls: [], pickByContext: () => null };
        const h = await harness({ lineBank: empty });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'REST' });
        assert.equals('', bubbleOf(h));
        assert.isFalse(h.session.last!.actives.acLineBubble);
        assert.isFalse(await h.ctrl.noticeLine('buy_skill'));
    });

    // campui：夏訓入口與剩餘回合、升學堂與師恩台詞（PROG-2-11584）
    const campStart = summerCampStartTurn();
    /** 把存檔拉到指定回合與精力後重新進入修業畫面（回合與精力直接改權威端紀錄，只為驗畫面） */
    const jumpTo = async (h: Harness, turn: number, energy: number): Promise<void> => {
        const rec = h.port.record!;
        rec.committed.currentTurn = turn;
        rec.committed.energy = energy;
        delete rec.committed.summerCamp;
        await h.ctrl.openFromMenu();
    };
    const startFlow = async (): Promise<Harness> => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        return h;
    };

    suite.test('campui：版面有夏訓入口鈕與剩餘回合標籤（相對比例定位）', () => {
        const ids = layoutIds('academy-session-main');
        for (const id of ['btnAcSummerCamp', 'acSummerLabel', 'acSummerStatus']) assert.isTrue(ids.has(id), `版面缺 ${id}`);
    });

    suite.test('campui：夏訓入口只在窗口回合（第 19～23 回合）出現，窗口外隱藏', async () => {
        const h = await startFlow();
        const last = campStart + 4;
        for (const [turn, expected] of [[campStart - 1, false], [campStart, true], [last, true], [last + 1, false]] as const) {
            await jumpTo(h, turn, 100);
            assert.equals(expected, h.session.last!.actives.btnAcSummerCamp === true, `第 ${turn} 回合入口顯示應為 ${expected}`);
        }
        await jumpTo(h, campStart, 100);
        assert.isTrue(h.session.last!.enabled.btnAcSummerCamp === true, '精力足夠時可按');
        assert.equals('開始夏訓', h.session.last!.texts.acSummerLabel);
    });

    suite.test('campui：精力不足時入口顯示但不可按，不會開始夏訓', async () => {
        const h = await startFlow();
        await jumpTo(h, campStart, 5);
        assert.isTrue(h.session.last!.actives.btnAcSummerCamp === true);
        assert.isFalse(h.session.last!.enabled.btnAcSummerCamp === true);
        assert.isFalse(await h.ctrl.startSummerCamp());
        assert.isTrue(!h.port.record!.committed.summerCamp, '精力不足不應寫入夏訓狀態');
    });

    suite.test('campui：按下入口呼叫引擎開始夏訓、落盤，入口收起並顯示剩餘 4 回合', async () => {
        const h = await startFlow();
        await jumpTo(h, campStart, 100);
        h.clickers.btnAcSummerCamp();
        await flush();
        assert.isTrue(h.session.last!.actives.acSummerSelectRoot === true, '入口鈕打開方針選擇');
        h.clickers.summerCampItemPick3();
        await flush();
        await flush();
        const camp = h.port.record!.committed.summerCamp;
        assert.isTrue(!!camp, '夏訓狀態應已落盤');
        const last = h.session.last!;
        assert.isFalse(last.actives.btnAcSummerCamp === true, '開始後入口收起');
        assert.isTrue(last.actives.acSummerStatus === true);
        assert.equals('夏訓進行中，還剩 4 回合', last.texts.acSummerStatus);
    });

    suite.test('campui：夏訓每過一回合剩餘回合減 1，練完後狀態標籤收起且入口不再出現', async () => {
        const h = await startFlow();
        await jumpTo(h, campStart, 100);
        await h.ctrl.startSummerCamp();
        for (const left of [3, 2, 1]) {
            await playTurns(h, 1);
            assert.equals(`夏訓進行中，還剩 ${left} 回合`, h.session.last!.texts.acSummerStatus);
        }
        await playTurns(h, 1);
        assert.isFalse(h.session.last!.actives.acSummerStatus === true, '練完收起狀態標籤');
        assert.isFalse(h.session.last!.actives.btnAcSummerCamp === true, '同一學年不能再開第二次');
    });

    suite.test('campui：落盤失敗時夏訓不生效並提示', async () => {
        const h = await startFlow();
        await jumpTo(h, campStart, 100);
        h.saves.fail = true;
        assert.isFalse(await h.ctrl.startSummerCamp());
        h.saves.fail = false;
        assert.isTrue(!h.port.record!.committed.summerCamp);
        assert.isTrue(h.toasts.length > 0);
        assert.isTrue(await h.ctrl.startSummerCamp(), '落盤恢復後可再開始');
    });

    suite.test('campui：升學堂後再回修業畫面顯示升學堂台詞；沒變等級不說話', async () => {
        resetAcademyEnrollRules();
        const bank = fakeLineBank();
        const h = await harness({ lineBank: bank });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const hallCalls = (): number => bank.calls.filter((c) => c.contextKey === ctxOf({ kind: 'hall_upgrade' })).length;
        await h.ctrl.openFromMenu();
        assert.equals(0, hallCalls());
        h.port.record!.committed.facilityLevel = 1;
        await h.ctrl.openFromMenu();
        assert.equals(1, hallCalls());
        expectLine(h, bank, { kind: 'hall_upgrade' }, '升學堂');
        await h.ctrl.openFromMenu();
        assert.equals(1, hallCalls(), '等級沒再變不重複說');
    });

    suite.test('campui：師恩（教官好感上升）的動作結束後顯示師恩台詞，好感沒變不說', async () => {
        const { h, bank } = await startWithBank();
        const snap = h.port.record!.committed;
        const raised = { ...snap, schoolMentorBond: { ...(snap.schoolMentorBond ?? {}), m1: 10 } };
        const lineEventOf = (h.ctrl as unknown as { _lineEventOf(a: unknown, p: unknown, n: unknown): AcademyLineEvent | null })._lineEventOf.bind(h.ctrl);
        assert.equals('mentor_thanks', lineEventOf({ actionType: 'OUTING' }, snap, raised)?.kind);
        assert.equals(null, lineEventOf({ actionType: 'OUTING' }, snap, snap));
    });

    // outingwire：外出選單接進修業主畫面（PROG-2-11630）
    suite.test('outingwire：版面有外出按鈕與選單節點（同一張主畫面版面）', () => {
        const ids = layoutIds('academy-session-main');
        for (const id of ['btnAcOuting', 'acOutingMenuRoot', 'outingMenuClose', 'outingItem0', 'outingItem4']) assert.isTrue(ids.has(id), `版面缺 ${id}`);
    });

    suite.test('outingwire：按外出鈕打開選單，返回鈕收起', async () => {
        const h = await startFlow();
        assert.isFalse(h.session.last!.actives.acOutingMenuRoot === true, '一開始選單收著');
        h.clickers.btnAcOuting();
        await flush();
        assert.isTrue(h.session.last!.actives.acOutingMenuRoot === true, '按外出後選單打開');
        h.clickers.outingMenuClose();
        await flush();
        assert.isFalse(h.session.last!.actives.acOutingMenuRoot === true, '按返回後收起');
    });

    suite.test('outingwire：選可去的去處會呼叫引擎外出、回合推進，然後關閉選單', async () => {
        const h = await startFlow();
        const before = h.port.record!.committed.currentTurn;
        h.clickers.btnAcOuting();
        await flush();
        h.clickers.outingItem0();
        await flush();
        await flush();
        const snap = h.port.record!.committed;
        assert.equals(before + 1, snap.currentTurn, '外出後回合應 +1');
        assert.equals(1, (snap.outingUsedSeasons ?? []).length, '本季外出次數應記下一次');
        assert.isFalse(h.session.last!.actives.acOutingMenuRoot === true, '選完應關閉選單');
    });

    suite.test('outingwire：不能去的項目按了沒有反應（回合不變、選單仍開、次數不記）', async () => {
        const h = await startFlow();
        const before = h.port.record!.committed.currentTurn;
        h.clickers.btnAcOuting();
        await flush();
        const snap0 = h.port.record!.committed;
        assert.equals(isTutorBondUnlocked(snap0, academyTutorBonds(snap0)), h.session.last!.enabled.outingItem3 === true, '庭園可不可去與羈絆（含保底）判定一致');
        assert.isFalse(h.session.last!.enabled.outingItem4 === true, '沒有負面狀態時療養不可按');
        h.clickers.outingItem4();
        await flush();
        await flush();
        const snap = h.port.record!.committed;
        assert.equals(before, snap.currentTurn, '不能去的項目不推進回合');
        assert.equals(0, (snap.outingUsedSeasons ?? []).length, '不能去的項目不記外出次數');
        assert.isTrue(h.session.last!.actives.acOutingMenuRoot === true, '選單仍開著');
    });

    // flowwire（PROG-2-11683）：心情提示條、期中進度條、夏訓方針選擇、學識點商店入口、台詞語系
    suite.test('flowwire：版面有四個元件的節點與入口鈕（同一張主畫面版面）', () => {
        const ids = layoutIds('academy-session-main');
        for (const id of ['moodHintBar', 'moodHintText', 'midtermBarRoot', 'midtermBarFill', 'midtermBarStatus',
            'acSummerSelectRoot', 'summerCampSelectClose', 'summerCampItemPick0', 'summerCampItemPick3',
            'btnAcShop', 'acShopLabel', 'acShopRoot', 'shopClose', 'shopTabTactic', 'shopTabFacility', 'shopTabSpend', 'shopPagePrev', 'shopPageNext', 'shopRowAct0', 'shopRowAct4']) {
            assert.isTrue(ids.has(id), `版面缺 ${id}`);
        }
    });

    /** 打開面板後，畫面狀態的每個 key 都要在主畫面版面裡 */
    const assertKeysInLayout = (v: AcademyFlowViewState): void => {
        const ids = layoutIds('academy-session-main');
        const missing: string[] = [];
        for (const group of [v.texts, v.actives, v.enabled, v.fills ?? {}]) for (const key of Object.keys(group)) if (!ids.has(key)) missing.push(key);
        assert.equals('', missing.join(','));
    };

    suite.test('flowwire：心情低落時顯示提示條，心情正常時收起', async () => {
        const h = await startFlow();
        assert.isFalse(h.session.last!.actives.moodHintBar === true, '入學時心情正常不顯示');
        h.port.record!.committed.mood = 0;
        await h.ctrl.openFromMenu();
        assert.isTrue(h.session.last!.actives.moodHintBar === true, '心情低落要顯示');
        assert.isTrue(h.session.last!.texts.moodHintText.length > 0, '提示句不可空白');
        assertKeysInLayout(h.session.last!);
        h.port.record!.committed.mood = ACADEMY_GROWTH_RULES.mood.initial;
        await h.ctrl.openFromMenu();
        assert.isFalse(h.session.last!.actives.moodHintBar === true, '恢復後收起');
    });

    suite.test('flowwire：期中進度條第 1～18 回合常駐並帶填色比例，過了期中收起', async () => {
        const h = await startFlow();
        const goalTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const v = h.session.last!;
        assert.isTrue(v.actives.midtermBarRoot === true, '第 1 回合要顯示');
        assert.isTrue(typeof v.fills?.midtermBarFill === 'number', '要有填色比例');
        assert.isTrue(v.texts.midtermBarNow.length > 0);
        for (const [turn, expected] of [[goalTurn, true], [goalTurn + 1, true], [goalTurn + 2, true], [goalTurn + 3, false]] as const) {
            h.port.record!.committed.currentTurn = turn;
            await h.ctrl.openFromMenu();
            assert.equals(expected, h.session.last!.actives.midtermBarRoot === true, `第 ${turn} 回合進度條顯示應為 ${expected}`);
        }
    });

    suite.test('flowwire：夏訓窗口可開時自動跳出方針選擇；同一回合關掉後不再跳', async () => {
        const h = await startFlow();
        assert.isFalse(h.session.last!.actives.acSummerSelectRoot === true, '窗口外不跳');
        await jumpTo(h, campStart, 100);
        assert.isTrue(h.session.last!.actives.acSummerSelectRoot === true, '第 19 回合可開時跳出');
        assert.isTrue(h.session.last!.enabled.summerCampItemPick0 === true, '精力足夠時方針可選');
        assertKeysInLayout(h.session.last!);
        h.clickers.summerCampSelectClose();
        await flush();
        assert.isFalse(h.session.last!.actives.acSummerSelectRoot === true, '關閉後收起');
        await h.ctrl.openFromMenu();
        assert.isFalse(h.session.last!.actives.acSummerSelectRoot === true, '同一回合不再自動跳出');
        h.clickers.btnAcSummerCamp();
        await flush();
        assert.isTrue(h.session.last!.actives.acSummerSelectRoot === true, '入口鈕可再打開');
    });

    suite.test('flowwire：精力不足時不自動跳出；選方針後照該方針開始夏訓並收起', async () => {
        const h = await startFlow();
        await jumpTo(h, campStart, 5);
        assert.isFalse(h.session.last!.actives.acSummerSelectRoot === true, '精力不足不跳');
        await jumpTo(h, campStart + 1, 100);
        assert.isTrue(h.session.last!.actives.acSummerSelectRoot === true);
        h.clickers.summerCampItemPick0();
        await flush();
        await flush();
        const camp = h.port.record!.committed.summerCamp as { policy?: string } | undefined;
        assert.equals('WEN', camp?.policy, '第一列是文院方針');
        assert.isFalse(h.session.last!.actives.acSummerSelectRoot === true, '開始後收起');
    });

    const shopWithFullSlots = async () => {
        resetAcademyEnrollRules();
        const replaceHost: FakeHost = { node: { active: false }, last: null };
        const picks: Record<string, () => void> = {};
        const h = await harness({ extra: { mountTacticReplaceHost: async (b) => { b.forEach((x) => { picks[x.buttonId] = x.handler; }); return replaceHost; } } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const record = h.port.record!;
        record.committed.learnedTactics = ['OLD_A', 'OLD_B', 'OLD_C'];
        record.committed.knowledgeLedger = earnKnowledge(createKnowledgeLedger(), 'course', 500).ledger;
        await h.ctrl.openFromMenu();
        h.ctrl.openShop();
        h.ctrl.tapShop('shopRowAct0');
        const balance = (): number => readSnapshotKnowledgeLedger(h.port.record!.committed).balance;
        return { h, replaceHost, picks, balance };
    };

    const shopWithOwned = async (owned: readonly string[], academy: readonly string[] = []) => {
        resetAcademyEnrollRules();
        const replaceHost: FakeHost = { node: { active: false }, last: null };
        const h = await harness({ roster: [child({ learnedTactics: owned })], extra: { mountTacticReplaceHost: async () => replaceHost } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const record = h.port.record!;
        record.committed.learnedTactics = [...academy];
        record.committed.academyHintCandidates = ['tactic-insp-lance-thrust'];
        record.committed.knowledgeLedger = earnKnowledge(createKnowledgeLedger(), 'course', 500).ledger;
        await h.ctrl.openFromMenu();
        h.ctrl.openShop();
        const balance = (): number => readSnapshotKnowledgeLedger(h.port.record!.committed).balance;
        return { h, replaceHost, balance };
    };

    suite.test('商店：武將名冊已會的招（含另一個代號）顯示已學會、不能買、不扣點', async () => {
        for (const owned of ['tactic-insp-lance-thrust', 'TAC_LANCE_THRUST']) {
            const { h, balance } = await shopWithOwned([owned]);
            assert.equals('已經學會了', h.session.last!.texts.shopRowReason0, owned);
            assert.isFalse(h.session.last!.enabled.shopRowAct0 === true, owned);
            h.ctrl.tapShop('shopRowAct0');
            await flush();
            assert.equals(500, balance(), owned);
            assert.equals(0, h.port.record!.committed.learnedTactics.length, owned);
        }
    });

    suite.test('商店：名冊沒有的招照常可買；名冊已會的招不佔學府戰法格', async () => {
        const { h, replaceHost, balance } = await shopWithOwned(['OLD_A', 'OLD_B', 'OLD_C']);
        assert.isTrue(h.session.last!.enabled.shopRowAct0 === true);
        h.ctrl.tapShop('shopRowAct0');
        await flush();
        assert.isFalse(replaceHost.node.active, '不開換法視窗');
        assert.isTrue(balance() < 500);
        assert.equals('tactic-insp-lance-thrust', h.port.record!.committed.learnedTactics.join(','));
    });

    suite.test('商店：戰法格滿時開換法視窗，選定才扣點，新戰法放在被換下的那一格', async () => {
        const { h, replaceHost, picks, balance } = await shopWithFullSlots();
        assert.isTrue(replaceHost.node.active, '開換法視窗');
        assert.equals(500, balance(), '還沒選不扣點');
        picks.tacticReplaceItem1();
        await flush();
        const learned = h.port.record!.committed.learnedTactics;
        assert.equals(3, learned.length);
        assert.equals('OLD_A', learned[0]);
        assert.isTrue(learned[1].indexOf('OLD_') < 0, '第二格換成新戰法');
        assert.equals('OLD_C', learned[2]);
        assert.isTrue(balance() < 500, '扣學識點');
        assert.isFalse(replaceHost.node.active);
    });

    suite.test('商店：戰法格滿時按放棄，不扣點、戰法不變', async () => {
        const { h, replaceHost, picks, balance } = await shopWithFullSlots();
        picks.tacticReplaceGiveUp();
        await flush();
        assert.equals('OLD_A,OLD_B,OLD_C', h.port.record!.committed.learnedTactics.join(','));
        assert.equals(500, balance());
        assert.isFalse(replaceHost.node.active);
    });

    suite.test('flowwire：學識點商店入口打開／關閉，可切頁籤；沒有學識點時購買鈕不可按', async () => {
        const h = await startFlow();
        assert.isTrue(h.session.last!.actives.btnAcShop === true, '主畫面有商店入口');
        assert.isFalse(h.session.last!.actives.acShopRoot === true, '預設收起');
        h.clickers.btnAcShop();
        await flush();
        let v = h.session.last!;
        assert.isTrue(v.actives.acShopRoot === true, '按入口打開商店');
        assert.isTrue(v.actives.shopTabTacticOn === true, '預設在買戰法頁');
        assertKeysInLayout(v);
        assert.isFalse(v.enabled.shopRowAct0 === true, '沒有學識點，購買鈕不可按');
        if (v.actives.shopRow0) assert.isTrue(v.texts.shopRowActLabel0 !== '即將開放', '購買鈕不再標即將開放（購買已接線）');
        h.clickers.shopTabFacility();
        await flush();
        v = h.session.last!;
        assert.isTrue(v.actives.shopTabFacilityOn === true, '切到升學堂頁');
        assert.isTrue(v.texts.shopRowActLabel0 !== '即將開放', '升級鈕不再標即將開放');
        h.clickers.shopTabSpend();
        await flush();
        assert.isTrue(h.session.last!.actives.shopTabSpendOn === true, '切到花用明細頁');
        assertKeysInLayout(h.session.last!);
        const ledger = JSON.stringify(h.port.record!.committed.knowledgeLedger ?? null);
        assert.isFalse(h.clickers.shopRowAct0 !== undefined, '購買鈕不綁點擊');
        h.clickers.shopClose();
        await flush();
        assert.isFalse(h.session.last!.actives.acShopRoot === true, '關閉後收起');
        assert.equals(ledger, JSON.stringify(h.port.record!.committed.knowledgeLedger ?? null), '開關商店不動學識點');
    });

    suite.test('flowwire（M1）：台詞取句帶目前語系；沒接語系時用繁中', async () => {
        resetAcademyEnrollRules();
        const bank = fakeLineBank();
        const h = await harness({ lineBank: bank, extra: { locale: () => 'en' } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.isTrue(bank.calls.length > 0, '入學要取一句');
        assert.isTrue(bank.calls.every((c) => c.locale === 'en'), `語系應為 en：${bank.calls.map((c) => c.locale).join(',')}`);
        const bank2 = fakeLineBank();
        const h2 = await harness({ lineBank: bank2, extra: { locale: () => 'fr' } });
        await h2.ctrl.openEnroll();
        await h2.ctrl.enroll();
        assert.isTrue(bank2.calls.every((c) => c.locale === 'zh-TW'), '不支援的語系退回繁中');
    });

    suite.test('出身天賦：入學時依 childOrigin 套用開局五維；沒有出身來源就原樣（12/12 傳承專家裁決）', async () => {
        resetAcademyEnrollRules();
        const base = child();
        const h0 = await harness({ roster: [base] });
        await h0.ctrl.openEnroll();
        await h0.ctrl.enroll();
        const plain = h0.port.record!.committed.stats;
        const h1 = await harness({ roster: [base], extra: { childOrigin: () => 'biological' } });
        await h1.ctrl.openEnroll();
        await h1.ctrl.enroll();
        const s1 = h1.port.record!.committed;
        assert.equals(plain.str + 2, s1.stats.str, '親生開局力 +2');
        assert.equals(plain.lea + 1, s1.stats.lea, '親生開局統 +1');
        assert.equals('biological', s1.childOrigin);
        const h2 = await harness({ roster: [base], extra: { childOrigin: () => null } });
        await h2.ctrl.openEnroll();
        await h2.ctrl.enroll();
        assert.equals(plain.str, h2.port.record!.committed.stats.str, '取不到出身就沒有天賦');
    });

    suite.test('傳承提示：入學時帶父母戰法，快照有起手提示；沒有父母戰法就沒有（接線）', async () => {
        resetAcademyEnrollRules();
        const base = child();
        const h0 = await harness({ roster: [base] });
        await h0.ctrl.openEnroll();
        await h0.ctrl.enroll();
        const none = h0.port.record!.committed.academyHintCounts ?? {};
        const h1 = await harness({ roster: [base], extra: { parentTactics: () => ['tactic-legacy-x', 'tactic-legacy-x'] } });
        await h1.ctrl.openEnroll();
        await h1.ctrl.enroll();
        const s1 = h1.port.record!.committed;
        assert.equals(1, s1.academyHintCounts?.['tactic-legacy-x'], '父母戰法成為起手提示 Lv1');
        assert.isTrue(s1.academyHintCandidates?.includes('tactic-legacy-x') ?? false, '併入提示候選');
        assert.isTrue(none['tactic-legacy-x'] === undefined, '沒父母戰法就沒有');
    });

    suite.test('適性徽章：快照有適性時訓練區小字顯示等級；沒有（旗標關閉或舊存檔）就不顯示（接線 #7）', async () => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.isFalse(String(h.session.last!.texts.acBias_str).includes('適性'), '沒有適性不顯示');
        const store = (h.ctrl as unknown as { _store: { read(): { committed: { aptitude?: Record<string, string> } }; write(r: unknown): void } })._store;
        const rec = store.read();
        rec.committed.aptitude = { str: 'S', lea: 'A', int: 'B', pol: 'C', cha: 'D' };
        store.write(rec);
        h.ctrl.toggleLedger(true);
        h.ctrl.toggleLedger(false);
        assert.isTrue(String(h.session.last!.texts.acBias_str).includes('適性 S'), `acBias_str：${h.session.last!.texts.acBias_str}`);
        assert.isTrue(String(h.session.last!.texts.acBias_cha).includes('適性 D'));
    });

    suite.test('導覽彈窗：剛處理完打斷的同一回合不連彈（新手 #7）', async () => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'MIDTERM');
        await h.ctrl.resolveInterrupt();
        if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
        assert.equals('idle', h.ctrl.mode);
        const guide = (h.ctrl as unknown as { _guideStep(s: unknown): unknown })._guideStep(h.port.record!.committed);
        assert.equals(null, guide, '打斷剛處理完，同一回合不再彈導覽');
    });

    suite.test('新手按鈕高亮（PROG-2-11725）：彈窗關掉後框訓練區；開面板時收起；訓練後換下一步；引導用的按鈕 id 都在版面裡', async () => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.equals(null, h.session.last!.highlight, '阿米彈窗在時不框按鈕');
        await h.ctrl.dismissGuide(false);
        assert.equals('acTrainBox', h.session.last!.highlight);
        h.ctrl.toggleLedger(true);
        assert.equals(null, h.session.last!.highlight, '帳本打開時收起');
        h.ctrl.toggleLedger(false);
        assert.equals('acTrainBox', h.session.last!.highlight, '還沒訓練，帳本步驟不會先出現');
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        await h.ctrl.confirm();
        assert.isTrue(h.port.record!.onboardingDone.includes('train'), '訓練後標記完成並進存檔紀錄');
        assert.isTrue(h.session.last!.highlight !== 'acTrainBox');
        const ids = layoutIds('academy-session-main');
        assert.isTrue(ids.has('tutorialHighlight'), '版面要有高亮框節點');
        for (const step of ACADEMY_ONBOARDING_CONFIG.steps) assert.isTrue(ids.has(step.buttonId), `${step.id} 的 ${step.buttonId} 不在修業版面`);
    });

    suite.test('新手高亮的阿米提示文字：框出按鈕時顯示在獨立提示氣泡；語系缺鍵不顯示', async () => {
        resetAcademyEnrollRules();
        const h = await harness({ extra: { lookup: () => (key: string) => (key === 'academy.onboard.train.hint' ? '阿米：先點一門課程' : key) } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        assert.isTrue(h.session.last!.texts.acHintText !== '阿米：先點一門課程', '阿米彈窗在時不顯示提示');
        await h.ctrl.dismissGuide(false);
        assert.equals('阿米：先點一門課程', h.session.last!.texts.acHintText, '框訓練區時顯示阿米提示');
        assert.isTrue(h.session.last!.actives.acHintBubble, '氣泡顯示');
        h.ctrl.toggleLedger(true);
        assert.isTrue(h.session.last!.texts.acHintText !== '阿米：先點一門課程', '面板打開時收起');
        const h2 = await harness();
        await h2.ctrl.openEnroll();
        await h2.ctrl.enroll();
        await h2.ctrl.dismissGuide(false);
        assert.isTrue(h2.session.last!.texts.acHintText.indexOf('academy.onboard') < 0, '語系缺鍵（查回原鍵）不顯示');
        assert.isFalse(h2.session.last!.actives.acHintBubble, '沒有提示字時氣泡收起');
    });

    suite.test('略過導覽（review12 #3）：連新手按鈕高亮一起關掉，onboardingDone 全部標完成', async () => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.dismissGuide(true);
        assert.equals(null, h.session.last!.highlight, '略過後不再框按鈕');
        assert.equals(ACADEMY_ONBOARDING_CONFIG.steps.length, h.port.record!.onboardingDone.length, '全部步驟標完成');
    });

    suite.test('庭園羈絆（L4）：教官羈絆取自修業快照，達門檻在保底回合前就開放', async () => {
        resetAcademyEnrollRules();
        const h = await harness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const snap = h.port.record!.committed;
        const bonds = academyTutorBonds(snap);
        assert.isTrue(bonds.length > 0, '有教官就有羈絆值');
        assert.isTrue(bonds.every((b) => Number.isFinite(b)));
        assert.isFalse(isTutorBondUnlocked({ currentTurn: 1 }, bonds.map(() => 0)), '羈絆都是 0、未到保底回合 → 關');
        assert.isTrue(isTutorBondUnlocked({ currentTurn: 1 }, [999]), '羈絆達門檻 → 第 1 回合就開');
    });

    suite.test('培育一步改送 academy.step：權威端紀錄＝畫面端紀錄，失敗不推進（PROG-2-12700）', async () => {
        resetAcademyEnrollRules();
        const h = await harness({ roster: [child({ age: 15 })] });
        await h.ctrl.openEnroll();
        assert.isTrue(await h.ctrl.enroll());
        const sent: string[] = [];
        let stepped = '';
        const unackedSaves: string[] = [];
        const realStep = h.rig.api.step.bind(h.rig.api);
        const realSave = h.rig.api.saveRecord.bind(h.rig.api);
        h.rig.api.step = async (args) => { sent.push(`step:${args.action.actionType}`); const r = await realStep(args); stepped = JSON.stringify(r.committed); return r; };
        h.rig.api.saveRecord = async (r) => { if (r && !r.acknowledged) unackedSaves.push(JSON.stringify(r.committed)); sent.push('save'); return realSave(r); };
        const before = JSON.stringify(h.port.record!.committed);
        assert.isTrue(await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'str' }));
        assert.isTrue(sent.indexOf('step:TRAIN') >= 0, '這一步走 academy.step');
        // 之後若補存導覽進度，送的快照必須就是權威端算出的那一份（畫面端不另算結果）
        assert.isTrue(unackedSaves.every((c) => c === stepped), '補存不改權威端算出的結果');
        assert.equals(stepped, JSON.stringify(h.port.record!.committed));
        assert.isTrue(before !== JSON.stringify(h.port.record!.committed));
        assert.equals(false, h.port.record!.acknowledged);
        await h.ctrl.confirm();
        assert.isTrue(h.port.record!.acknowledged);
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        assert.equals('idle', h.ctrl.mode);
        // 權威端落盤失敗：動作不生效，畫面端維持上一步
        const kept = JSON.stringify(h.port.record);
        h.saves.fail = true;
        assert.isFalse(await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'str' }));
        assert.equals(kept, JSON.stringify(h.port.record));
        h.saves.fail = false;
        assert.equals('idle', h.ctrl.mode, '失敗後仍可操作');
        assert.isTrue(await h.ctrl.act({ actionType: 'REST' }), '恢復後可以繼續');
    });

    suite.test('校內事件：刷新後事件頁在最上層，修業畫面不再畫舊的兩顆鈕', async () => {
        const { h, layers } = await eventScreenHarness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SCHOOL_EVENT');
        assert.equals(layers[layers.length - 1], 'AcademyEventPage');
        const actions = (h.ctrl.sessionReadout!.extra.panel?.buttons ?? []).map((b) => b.action);
        assert.isFalse(actions.indexOf('eventA') >= 0 || actions.indexOf('eventB') >= 0, `修業畫面仍有舊鈕：${actions.join(',')}`);
    });

    suite.test('校內事件：離開再回學府，事件頁仍在新建的修業頁之上', async () => {
        const { h, layers, page } = await eventScreenHarness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SCHOOL_EVENT');
        h.ctrl.closeAll();
        await h.ctrl.openSession();
        await flush();
        assert.equals(layers[layers.length - 1], 'AcademyEventPage');
        assert.isTrue(page.active, '停在事件上的存檔重進後事件頁沒打開');
    });

    suite.test('校內事件打斷（mode=interrupt）會呼叫 eventPage.render，帶點了就結算的兩個選項', async () => {
        const views: { mode: string; labels: readonly string[] }[] = [];
        const h = await harness({ extra: { eventPage: { render: (view) => { views.push(view); }, hide: () => {} } } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SCHOOL_EVENT');
        assert.equals('interrupt', h.ctrl.mode);
        assert.isTrue(views.length > 0, 'eventPage.render 沒被呼叫');
        assert.equals('direct', views[views.length - 1].mode);
        assert.equals(2, views[views.length - 1].labels.length);
    });

    suite.test('三選項校內事件：事件頁按第三顆鈕，結算第三個選項', async () => {
        const views: AcademyEventPageView[] = [];
        let act: (action: 'opt2') => void = () => {};
        const h = await harness({ extra: { eventPage: { render: (view, onAction) => { views.push(view); act = onAction; return true; }, hide: () => {} } } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SCHOOL_EVENT');
        const ev = ACADEMY_SCHOOL_EVENTS.find((e) => e.options.length === 3)!;
        const record = (h.ctrl as unknown as { _snapshot(): { schoolEventPending: string | null; interruptOptions: string[] } })._snapshot();
        record.schoolEventPending = ev.id;
        record.interruptOptions = ev.options.map((o) => o.id);
        const picked: string[] = [];
        const resolve = h.ctrl.resolveInterrupt.bind(h.ctrl);
        h.ctrl.resolveInterrupt = async (optionId?: string): Promise<void> => { picked.push(optionId ?? ''); await resolve(optionId); };
        (h.ctrl as unknown as { _refreshInterrupt(): void })._refreshInterrupt();
        assert.equals(3, views[views.length - 1].labels.length);
        act('opt2');
        await flush();
        assert.equals(ev.options[2].id, picked.join(','));
        assert.isTrue(h.port.record!.committed.schoolEventPending !== ev.id, '第三個選項沒結算');
    });

    suite.test('事件頁收掉後再遇到事件，節點要重新打開（否則整頁不見、卡關）', () => {
        let active = false;
        const parent = { children: [] as string[] };
        const page = new AcademyEventPage(() => ({
            node: { isValid: true, parent, setSiblingIndex: () => {} },
            show: () => { active = true; }, hide: () => { active = false; }, render: () => {},
        } as unknown as UxPage));
        page.render(parent as never, {} as never, () => {});
        assert.isTrue(active, '第一次沒打開');
        page.hide();
        assert.isTrue(!active, '沒收掉');
        page.render(parent as never, {} as never, () => {});
        assert.isTrue(active, '第二次事件頁沒重新打開');
    });

    suite.test('36 回合走完：每一次校內／季事件，事件頁都開著、選得下去、之後能前進', async () => {
        const { h, layers, page } = await eventScreenHarness();
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const snap = (): { currentTurn: number; pendingInterrupt: string | null } | null => (h.ctrl as unknown as { _snapshot(): never })._snapshot();
        const seen: string[] = [];
        let maxTurn = 0;
        for (let i = 0; i < 500; i++) {
            const s = snap();
            if (!s) break;
            maxTurn = Math.max(maxTurn, s.currentTurn);
            const kind = s.pendingInterrupt;
            const event = kind === 'SEASON_EVENT' ? h.ctrl.mode === 'interrupt' : kind === 'SCHOOL_EVENT' && h.ctrl.mode !== 'settling';
            if (event) {
                assert.isTrue(page.active, `第 ${s.currentTurn} 回合 ${kind} 事件頁沒打開`);
                assert.equals(layers[layers.length - 1], 'AcademyEventPage');
                seen.push(`${kind}@${s.currentTurn}`);
                page.act('opt0');
                await flush();
                if (kind === 'SEASON_EVENT') { page.act('confirm'); await flush(); }
                assert.isTrue(snap()?.pendingInterrupt !== kind, `第 ${s.currentTurn} 回合 ${kind} 選了沒結算`);
                continue;
            }
            const before = JSON.stringify(h.port.record?.committed);
            if (h.ctrl.mode === 'interrupt') await h.ctrl.resolveInterrupt();
            else if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
            else {
                const g = (h.port.record!.committed.gimmickStatePayload ?? {}) as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
                if (g.eventPending) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' });
                else if (g.debatePending) {
                    const hand = (g.handCards ?? []).length;
                    const picks = Array.from({ length: Math.min(3, hand) }, (_, k) => k);
                    await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: hand === 0 ? 'SKIP' : `DEBATE:${picks.join(',')}` });
                } else {
                    // 有待收新牌時修習會先被攔下問玩家（AcademyPendingCardGuard1226）；這裡代答放棄
                    if ((h.port.record!.committed.gimmickStatePayload as { pendingCard?: unknown }).pendingCard) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
                    await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
                    await h.ctrl.confirm();
                }
            }
            await flush();
            if (JSON.stringify(h.port.record?.committed) === before && maxTurn >= 36) break;
        }
        const school = seen.filter((x) => x.indexOf('SCHOOL') === 0).length;
        assert.isTrue(maxTurn >= 36, `只走到第 ${maxTurn} 回合；事件 ${seen.join(',')}`);
        assert.isTrue(school >= 3 && seen.length >= 4, `事件太少：${seen.join(',')}`);
        console.log('36 回合事件', seen.join(','));
    });

    suite.test('事件頁畫不出來：舊的兩顆選項鈕要留著，不能只剩選課頁', async () => {
        const h = await harness({ extra: { eventPage: { render: () => false, hide: () => {} } } });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await stepTo(h, 'SCHOOL_EVENT');
        const actions = (h.ctrl.sessionReadout!.extra.panel?.buttons ?? []).map((b) => b.action);
        assert.isTrue(actions.indexOf('eventA') >= 0 && actions.indexOf('eventB') >= 0, `舊鈕不見：${actions.join(',')}`);
    });

    suite.test('事件頁畫不出來：三選項校內事件，舊鈕要多一顆 eventC，按了會結算第三項', async () => {
        // 抽籤不一定給三選項：換小孩 id（亂數種子跟著變、結果仍確定）照正常流程走，直到抽到三選項的校內事件
        let found: { h: Harness; ev: (typeof ACADEMY_SCHOOL_EVENTS)[number] } | undefined;
        for (let i = 1; i <= 20 && !found; i++) {
            const tried = await harness({ roster: [child({ id: `c${i}` })], extra: { eventPage: { render: () => false, hide: () => {} } } });
            await tried.ctrl.openEnroll();
            await tried.ctrl.enroll();
            await stepTo(tried, 'SCHOOL_EVENT');
            const drawn = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === tried.port.record!.committed.schoolEventPending)!;
            if (drawn.options.length >= 3) found = { h: tried, ev: drawn };
        }
        if (!found) throw new Error('20 個小孩都沒抽到三選項校內事件');
        const { h, ev } = found;
        const actions = (h.ctrl.sessionReadout!.extra.panel?.buttons ?? []).map((b) => b.action);
        assert.isTrue(['eventA', 'eventB', 'eventC'].every((a) => actions.indexOf(a) >= 0), `舊鈕不齊：${actions.join(',')}`);
        const third = ev.options[2].id;
        const picked: (string | undefined)[] = [];
        const ctrl = h.ctrl as unknown as { resolveInterrupt: (id?: string) => Promise<void> };
        const orig = ctrl.resolveInterrupt.bind(h.ctrl);
        ctrl.resolveInterrupt = (id?: string) => { picked.push(id); return orig(id); };
        await h.ctrl.sessionAction('eventC');
        assert.equals(third, picked[0], `eventC 應結算第三項，實際：${picked.join(',')}`);
        assert.isTrue(h.port.record!.committed.pendingInterrupt !== 'SCHOOL_EVENT', 'eventC 沒結算');
    });

    suite.test('idleline：確認結算後換一句新的待機台詞，不沿用結算那句', async () => {
        resetAcademyEnrollRules();
        const bank = fakeLineBank();
        const h = await harness({ lineBank: bank });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'REST' });
        const settled = h.ctrl.sessionReadout!.lineText;
        await h.ctrl.confirm();
        const idle = h.ctrl.sessionReadout!.lineText;
        assert.isTrue(idle !== '' && idle !== settled, `結算「${settled}」待機「${idle}」`);
    });

    suite.test('idleline：紀錄沒帶 recentLineIds 時，最近講過的句子也不重複', async () => {
        resetAcademyEnrollRules();
        let cycle = 0;
        const bank: FakeLineBank = {
            calls: [],
            pickByContext(contextKey, _p, _l, lastLineId) {
                // 模擬選句器只避開上一句：沒指定就永遠回第一句
                cycle = lastLineId ? (Number(lastLineId.split(':')[1]) + 1) % 3 : 0;
                return { text: `第${cycle}句`, key: contextKey, lineId: `${contextKey}:${cycle}` };
            },
        };
        const h = await harness({ lineBank: bank });
        await h.ctrl.openEnroll();
        await h.ctrl.enroll();
        const said = [h.ctrl.sessionReadout!.lineText];
        for (let i = 0; i < 2; i++) {
            const store = (h.ctrl as unknown as { _store: { read(): { committed: { recentLineIds?: string[] } }; replace(r: unknown): void } })._store;
            const rec = store.read();
            delete rec.committed.recentLineIds;
            store.replace(rec);
            await h.ctrl.noticeLine('buy_skill');
            said.push(h.ctrl.sessionReadout!.lineText);
        }
        assert.equals(3, new Set(said).size, said.join('／'));
    });

    suite.test('大廳有把 eventPage 接給學府流程（合併時不能掉）', () => {
        const lobby = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(lobby.indexOf('eventPage: {') >= 0);
        assert.isTrue(lobby.indexOf('this._academyEventPage.render(this.node, view, onAction, (node) => this._bringNodeToFront(node))') >= 0);
    });

    return suite;
}
