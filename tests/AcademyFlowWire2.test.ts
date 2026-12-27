/**
 * AcademyFlowWire2.test.ts — 學府 Flow 接四個已合併元件（flowwire2，PROG-2-11701）
 *
 * 涵蓋：進度評量面板（第 6、12 回合結束後跳出、確定鍵收起）、入學前支援編組（先出現、確定才入學、
 * 不合法不動作、關閉不入學）、季初機遇待替換（開換法視窗、換掉／放棄都走 resolveOpportunityReplace 並落盤）、
 * 童言觸發（外出後收錄、休息不收錄、沒接不報錯）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { sessionClickers } from './AcademySessionClickers';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { ACADEMY_FLOW_PENDING_ZH_TW, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW } from '../assets/scripts/ui/core/AcademySupportFormationView';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import type { MentorCard } from '../assets/scripts/core/models/MentorCard';
import { supportCardAsMentorCard } from '../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../assets/scripts/shared/support/SupportCardConfig';
import type { AcademySupportFormationInput } from '../assets/scripts/ui/core/AcademySupportFormationView';
import { createEmptyAcademyBorrowLedger, normalizeAcademyBorrowRules } from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import { normalizeAcademyBorrowGroupRules } from '../assets/scripts/core/systems/nurture/AcademyBorrowCandidates';
import { normalizeKidQuoteTriggerConfig, type AcademyKidQuoteTriggerConfig } from '../assets/scripts/core/systems/nurture/AcademyKidQuoteTrigger';
import { buildAcademyWhimsyCollectionDef, type WhimsyUnlockWrite } from '../assets/scripts/shared/collection/AcademyWhimsyCollection';
import { EMPTY_COLLECTION_STATE } from '../assets/scripts/shared/collection/CollectionRules';

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'assets/resources/data');

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }

const newHost = (): FakeHost => ({ node: { active: false }, last: null });
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')) as T;

function mentorCard(): MentorCard {
    const raw = readJson<{ cards: SupportCardV1[] }>('academy-support-cards.json');
    return supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!, 0);
}

/** 一定擲中的童言設定（機率 1） */
const ALWAYS_QUOTE: AcademyKidQuoteTriggerConfig = (() => {
    const base = normalizeKidQuoteTriggerConfig(readJson<unknown>('academy-kid-quote-trigger.json'));
    return { ...base, pMin: 1, pMax: 1, baseChance: { trainingFail: 1, outing: 1, exam: 1 } };
})();

interface Opts {
    review?: boolean; reviewPage?: boolean;
    summer?: boolean;
    formation?: boolean;
    /** 借用登記被規則擋下（宿主回 false） */
    borrowBlocked?: boolean;
    replace?: boolean;
    quote?: boolean;
    /** 入學令張數（預設 3） */
    tokens?: number;
    /** 學員性格（預設 Loyal；給空字串模擬資料缺漏） */
    personality?: string;
    /** 指定教官候選（預設只有司馬徽一張）；同一武將兩張的情境用 zhaoPair() */
    cards?: MentorCard[];
}

/** 同一位趙雲的兩張卡：SUP_ZHAO_YUN（R）與 SUP_ZHAO_SSR_01（SSR），兩張的 personId 相同 */
function zhaoPair(): MentorCard[] {
    const raw = readJson<{ cards: SupportCardV1[] }>('academy-support-cards.json');
    // sourceGeneralId 用卡號：SUP_ZHAO_YUN 對應 ICARD_ZHAO_YUN（R），SUP_ZHAO_SSR_01 對應 ICARD_ZHAO_YUN_MENTOR（SSR）
    const first = { ...supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_ZHAO_YUN')!, 0), sourceGeneralId: 'SUP_ZHAO_YUN' };
    return [first, { ...first, uid: 'mentor-SUP_ZHAO_SSR_01', sourceGeneralId: 'SUP_ZHAO_SSR_01', name: '趙雲' }];
}

async function harness(opts: Opts = {}) {
    /** 整頁版回顧（大廳實際接法）：記下最後一次畫面與是否開著 */
    const page: { view: AcademyFlowViewState | null; press: () => void; back: string } = { view: null, press: () => undefined, back: '' };
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll = newHost();
    const session = newHost();
    const review = newHost();
    const formation = newHost();
    const replace = newHost();
    const summerEvent = newHost();
    const clickers: Record<string, () => void> = {};
    const reg = (b: { buttonId: string; handler: () => void }[]): void => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); };
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    const cards = opts.cards ?? [mentorCard()];
    const card = cards[0];
    const confirmed: string[][] = [];
    const toasts: string[] = [];
    const unlocked: WhimsyUnlockWrite[] = [];
    const seen = { ownArgs: [] as string[][], teacherArgs: [] as string[][] };
    const whimsy = readJson<{ collectionId: string; entries: { id: string; category: string }[] }>('academy-whimsy-config.json');
    const formationInput: AcademySupportFormationInput = {
        ownCandidates: cards.map((c) => ({ generalId: c.sourceGeneralId, displayName: c.name })),
        snapshots: [],
        ledger: createEmptyAcademyBorrowLedger(),
        rules: normalizeAcademyBorrowRules(readJson<unknown>('academy-borrow-rules.json')),
        groupRules: normalizeAcademyBorrowGroupRules(readJson<unknown>('academy-borrow-rules.json')),
        borrowerId: 'P_ME',
        turn: 1,
    };
    let tokens = opts.tokens ?? 3;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async (b) => { reg(b); return enroll; },
        renderSession: (view) => { session.last = view; session.node.active = true; },
        onSessionClosed: () => { session.node.active = false; },
        ...(opts.summer ? { mountSummerEventHost: async (b: { buttonId: string; handler: () => void }[]) => { reg(b); return summerEvent; } } : {}),
        ...(opts.review ? { mountProgressReviewHost: async (b: { buttonId: string; handler: () => void }[]) => { reg(b); return review; } } : {}),
        ...(opts.reviewPage ? { reviewPage: { render: (v: AcademyFlowViewState, p: () => void, b: string) => { page.view = v; page.press = p; page.back = b; }, hide: () => { page.view = null; } } } : {}),
        ...(opts.formation ? {
            mountSupportFormationHost: async (b: { buttonId: string; handler: () => void }[]) => { reg(b); return formation; },
            supportFormationInput: (_id: string, own: readonly { generalId: string }[]) => { seen.ownArgs.push(own.map((o) => o.generalId)); return formationInput; },
            onSupportFormationConfirm: (s) => { confirmed.push(s.ownSlots.map((g) => g ?? '')); return opts.borrowBlocked ? false : true; },
        } : {}),
        ...(opts.replace ? { mountTacticReplaceHost: async (b: { buttonId: string; handler: () => void }[]) => { reg(b); return replace; } } : {}),
        ...(opts.quote ? {
            kidQuote: {
                state: () => EMPTY_COLLECTION_STATE,
                def: () => buildAcademyWhimsyCollectionDef(whimsy.collectionId, whimsy.entries),
                candidates: () => whimsy.entries,
                config: () => ALWAYS_QUOTE,
                owners: (_id: string, teachers: readonly string[]) => { seen.teacherArgs.push([...teachers]); return ['parent-1', 'teacher-a']; },
                collect: (w: WhimsyUnlockWrite) => { unlocked.push(w); },
            },
        } : {}),
        tacticName: (id) => `名:${id}`,
        studentPersonality: () => opts.personality ?? 'Loyal',
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => cards,
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    Object.assign(clickers, sessionClickers(ctrl));
    await ctrl.openEnroll();
    return { ctrl, page, port, enroll, session, summerEvent, review, formation, replace, clickers, confirmed, unlocked, card, seen, toasts };
}

type H = Awaited<ReturnType<typeof harness>>;

/** 推進一回合：先處理打斷與潁川事件，再訓練並確認 */
async function playTurn(h: H): Promise<void> {
    for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
    const g = h.port.record!.committed.gimmickStatePayload as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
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

/** 修改進行中的紀錄後重新進入畫面，模擬存檔裡有待決替換 */
async function withPendingReplace(h: H): Promise<void> {
    const rec = h.port.record!;
    rec.committed.learnedTactics = ['TAC_A', 'TAC_B'];
    rec.committed.opportunityPending = { candidateId: 'TAC_NEW', currentTactics: ['TAC_A', 'TAC_B'] };
    await h.ctrl.openFromMenu();
}

export function createAcademyFlowWire2Suite(): TestSuite {
    const suite = new TestSuite('AcademyFlowWire2');

    suite.test('進度評量：第 6、12 回合結束確認後跳出，其他回合不跳；確定鍵收起且不動存檔', async () => {
        const h = await harness({ review: true });
        assert.isTrue(await h.ctrl.enroll());
        for (let i = 1; i <= 5; i++) await playTurn(h);
        assert.isFalse(h.review.node.active, '第 5 回合結束不跳');
        await playTurn(h);
        // 結束時若有打斷待處理，評量延後到打斷處理完才跳（M3）
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) { assert.isFalse(h.review.node.active, '打斷待處理時評量先不跳'); await h.ctrl.resolveInterrupt(); }
        assert.isTrue(h.review.node.active, '第 6 回合結束跳出');
        assert.isTrue(h.ctrl.progressReviewOpen);
        assert.isTrue(h.review.last!.enabled.academyProgressConfirm);
        assert.equals('學府進度回顧', h.review.last!.texts.academyProgressTitle);
        const saved = JSON.stringify(h.port.record);
        h.clickers.academyProgressConfirm();
        assert.isFalse(h.review.node.active);
        assert.equals(saved, JSON.stringify(h.port.record), '確定鍵不改存檔');
        for (let i = 7; i <= 12; i++) await playTurn(h);
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        assert.isTrue(h.review.node.active, '第 12 回合結束再跳出');
    });

    suite.test('進度評量（M3）：夏訓選擇開著時先不跳，選擇關掉後補開', async () => {
        const h = await harness({ review: true });
        assert.isTrue(await h.ctrl.enroll());
        for (let i = 1; i <= 5; i++) await playTurn(h);
        (h.ctrl as unknown as { _summerSelectOpen: boolean })._summerSelectOpen = true;
        await playTurn(h);
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        assert.isFalse(h.review.node.active, '夏訓選擇開著時評量不蓋上去');
        h.ctrl.closeSummerSelect();
        assert.isTrue(h.review.node.active, '選擇關掉後補開');
        assert.isTrue(h.ctrl.progressReviewOpen);
    });

    suite.test('夏訓事件（summerwire）：開始夏訓時抽事件、數值落盤並彈窗，確定鍵收起；沒掛宿主就不抽', async () => {
        const h = await harness({ summer: true });
        assert.isTrue(await h.ctrl.enroll());
        const rec = h.port.record!;
        rec.committed.currentTurn = 19;
        rec.committed.energy = 100;
        delete rec.committed.summerCamp;
        await h.ctrl.openFromMenu();
        const before = JSON.stringify(h.port.record!.committed.stats);
        assert.isTrue(await h.ctrl.startSummerCamp('BALANCED'));
        assert.isTrue(h.ctrl.summerEventOpen);
        assert.isTrue(h.summerEvent.node.active);
        assert.isTrue(h.summerEvent.last!.enabled.summerEventConfirm);
        assert.isTrue((h.summerEvent.last!.texts.summerEventTitle ?? '').length > 0);
        const after = h.port.record!.committed;
        for (const k of ['str', 'lea', 'int', 'pol', 'cha'] as const) assert.isTrue(after.stats[k] >= 0 && after.stats[k] <= 500, `${k} 夾限`);
        assert.isTrue((after.mood ?? 0) >= 0 && (after.mood ?? 0) <= 100);
        void before;
        const saved = JSON.stringify(h.port.record);
        h.clickers.summerEventConfirm();
        assert.isFalse(h.summerEvent.node.active);
        assert.isFalse(h.ctrl.summerEventOpen);
        assert.equals(saved, JSON.stringify(h.port.record), '確定鍵不改存檔');

        const h2 = await harness();
        assert.isTrue(await h2.ctrl.enroll());
        h2.port.record!.committed.currentTurn = 19;
        h2.port.record!.committed.energy = 100;
        delete h2.port.record!.committed.summerCamp;
        await h2.ctrl.openFromMenu();
        assert.isTrue(await h2.ctrl.startSummerCamp('BALANCED'));
        assert.isFalse(h2.ctrl.summerEventOpen, '沒掛宿主不彈窗');
    });

    suite.test('進度評量整頁版：第 6 回合畫在全螢幕頁（不掛舊宿主），確定鍵與離開修業都收掉', async () => {
        const h = await harness({ reviewPage: true });
        assert.isTrue(await h.ctrl.enroll());
        for (let i = 1; i <= 6; i++) await playTurn(h);
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        assert.equals('學府進度回顧', h.page.view?.texts.academyProgressTitle);
        assert.isTrue(h.ctrl.progressReviewOpen);
        h.page.press();
        assert.isTrue(h.page.view === null, '確定後收起');
        assert.isFalse(h.ctrl.progressReviewOpen);
        for (let i = 7; i <= 12; i++) await playTurn(h);
        for (let k = 0; k < 4 && h.ctrl.mode === 'interrupt'; k++) await h.ctrl.resolveInterrupt();
        assert.isTrue(h.page.view !== null, '第 12 回合再開');
        h.ctrl.closeAll();
        assert.isTrue(h.page.view === null, '離開修業一併收掉');
    });

    suite.test('學府紀錄鈕：選課時開進度回顧整頁，返回後仍在選課，存檔不動', async () => {
        const h = await harness({ reviewPage: true });
        assert.isTrue(await h.ctrl.enroll());
        assert.isTrue(h.session.node.active, '入學後在選課畫面');
        const before = JSON.stringify(h.port.record);
        await h.ctrl.sessionAction('record');
        assert.isTrue(h.ctrl.progressReviewOpen, '按紀錄開回顧');
        assert.equals('學府進度回顧', h.page.view?.texts.academyProgressTitle);
        h.page.press();
        assert.equals('ui.academy.mobile.back', h.page.back, '返回文字走翻譯鍵（測試夾具回傳鍵名）');
        assert.isFalse(h.ctrl.progressReviewOpen, '返回後收起回顧');
        assert.isTrue(h.page.view === null);
        assert.isTrue(h.session.node.active, '返回後仍在選課畫面');
        assert.equals('idle', h.ctrl.mode);
        assert.equals(before, JSON.stringify(h.port.record), '紀錄鈕只讀，不寫存檔');
    });

    suite.test('進度評量：沒掛宿主就不顯示、不報錯', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        for (let i = 1; i <= 6; i++) await playTurn(h);
        assert.isFalse(h.ctrl.progressReviewOpen);
    });

    suite.test('支援編組：入學前先出現、不立刻入學；確定後才入學並通知宿主', async () => {
        const h = await harness({ formation: true });
        assert.isFalse(await h.ctrl.enroll(), '有編組時第一次入學只開編組');
        assert.isTrue(h.formation.node.active);
        assert.isFalse(isAcademyRecordActive(h.port.record), '還沒入學');
        assert.isTrue(h.formation.last!.enabled.supportFormationConfirm, '預設帶入的編組合法');
        assert.equals(true, h.formation.last!.actives.supportSlotFilled0, '初始格子帶入目前教官');
        h.clickers.supportFormationConfirm();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(isAcademyRecordActive(h.port.record), '確定後入學');
        assert.isFalse(h.formation.node.active);
        assert.equals(1, h.confirmed.length);
        assert.equals(h.card.sourceGeneralId, h.confirmed[0][0]);
        assert.equals(h.card.sourceGeneralId, h.seen.ownArgs[0].join(','), '編組輸入拿到目前挑得到的教官卡當自有候選');
    });

    suite.test('支援編組：借用被規則擋下時提示玩家（review14 #3）；沒被擋不提示', async () => {
        const blocked = await harness({ formation: true, borrowBlocked: true });
        await blocked.ctrl.enroll();
        blocked.clickers.supportFormationConfirm();
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(isAcademyRecordActive(blocked.port.record), '仍然入學');
        assert.isTrue(blocked.toasts.indexOf('ui.academy.flow.sess.err.borrow') >= 0, '被擋要提示');
        const ok = await harness({ formation: true });
        await ok.ctrl.enroll();
        ok.clickers.supportFormationConfirm();
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        assert.equals(-1, ok.toasts.indexOf('ui.academy.flow.sess.err.borrow'));
    });

    suite.test('支援編組（M1）：入學失敗（入學令不足）不通知宿主登記借用；入學成功才登記', async () => {
        const h = await harness({ formation: true, tokens: 0 });
        assert.isFalse(await h.ctrl.enroll());
        h.clickers.supportFormationConfirm();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.equals(0, h.confirmed.length, '入學令不足入學失敗，借用不登記');
        assert.isFalse(isAcademyRecordActive(h.port.record));
    });

    suite.test('支援編組：關閉不入學；點左欄可取下、點空編組不合法時確定鍵停用', async () => {
        const h = await harness({ formation: true });
        await h.ctrl.enroll();
        h.clickers.supportPickOwn0();
        assert.equals(false, h.formation.last!.actives.supportSlotFilled0, '再點一次取下');
        h.clickers.supportPickOwn0();
        assert.equals(true, h.formation.last!.actives.supportSlotFilled0);
        h.clickers.supportSlot0();
        assert.equals(false, h.formation.last!.actives.supportSlotFilled0, '點格子清掉');
        h.clickers.supportFormationClose();
        assert.isFalse(h.formation.node.active);
        assert.isFalse(isAcademyRecordActive(h.port.record), '關閉不入學');
        assert.isFalse(await h.ctrl.confirmSupportFormation(), '編組已關閉，確定不動作');
    });

    suite.test('支援編組：沒接編組輸入時照舊直接入學', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        assert.isTrue(isAcademyRecordActive(h.port.record));
    });

    suite.test('同一武將兩張（舊存檔或預設編組）：入學前開編組、不自動刪；換掉一張後可入學', async () => {
        const h = await harness({ formation: true, cards: zhaoPair() });
        assert.isFalse(await h.ctrl.enroll(), '撞人不入學');
        assert.isTrue(h.formation.node.active, '開編組讓玩家換');
        assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW['ui.academy.supportform.error.DUPLICATE_PERSON'], h.formation.last!.texts.supportFormationError);
        assert.equals(false, h.formation.last!.enabled.supportFormationConfirm, '撞人時確定鈕關');
        assert.equals(true, h.formation.last!.actives.supportSlotFilled1, '兩張都還在，沒被自動刪');
        assert.isFalse(isAcademyRecordActive(h.port.record), '還沒入學');
        h.clickers.supportSlot1();
        assert.equals(true, h.formation.last!.enabled.supportFormationConfirm, '換掉一張後可確定');
        h.clickers.supportFormationConfirm();
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(isAcademyRecordActive(h.port.record), '換掉後入學成功');
        assert.equals(1, h.confirmed.length);
        assert.equals(h.card.sourceGeneralId, h.confirmed[0][0], '留下的那張照編成帶入');
    });

    suite.test('同一武將兩張且沒接編組：入學被擋並提示換掉一張，不動存檔', async () => {
        const h = await harness({ cards: zhaoPair() });
        assert.isFalse(await h.ctrl.enroll());
        assert.isTrue(h.toasts.indexOf(ACADEMY_FLOW_PENDING_ZH_TW['ui.academy.flow.enroll.err.duplicate_person']) >= 0, '要提示');
        assert.isFalse(isAcademyRecordActive(h.port.record));
    });

    suite.test('同一武將兩張：點被擋的列不放入，並顯示「這位武將已在編組中」', async () => {
        const h = await harness({ formation: true, cards: zhaoPair() });
        await h.ctrl.enroll();
        h.clickers.supportSlot1();
        h.clickers.supportPickOwn1();
        assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW['ui.academy.supportform.reason.alreadyInGroup'], h.formation.last!.texts.supportFormationError, '點了要看到原因');
        assert.equals(false, h.formation.last!.actives.supportSlotFilled1, '不放入');
        assert.equals(true, h.formation.last!.enabled.supportFormationConfirm, '仍是合法編組');
    });

    suite.test('同一武將兩張：換掉一張入學後，進行中的修業不再重查、也不再開編組', async () => {
        const h = await harness({ formation: true, cards: zhaoPair() });
        await h.ctrl.enroll();
        h.clickers.supportSlot1();
        h.clickers.supportFormationConfirm();
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(isAcademyRecordActive(h.port.record));
        assert.isFalse(h.formation.node.active);
        assert.isFalse(await h.ctrl.enroll(), '進行中不能再入學');
        assert.isFalse(h.formation.node.active, '進行中不重開編組');
    });

    suite.test('季初機遇：待替換時開換法視窗，選一門換掉＝resolveOpportunityReplace 並落盤', async () => {
        const h = await harness({ replace: true });
        assert.isTrue(await h.ctrl.enroll());
        assert.isFalse(h.replace.node.active, '沒有待決時不開');
        await withPendingReplace(h);
        assert.isTrue(h.replace.node.active, '有待決就開');
        assert.equals('名:TAC_NEW', h.replace.last!.texts.tacticReplaceNewName);
        assert.equals('名:TAC_B', h.replace.last!.texts.tacticReplaceItemName1);
        h.clickers.tacticReplaceItem1();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        const rec = h.port.record!.committed;
        assert.equals('TAC_A,TAC_NEW', rec.learnedTactics.join());
        assert.isTrue(rec.opportunityPending === undefined, '待決清掉');
        assert.isTrue(rec.chronicles.some((c) => c.kind === 'OPPORTUNITY_GRANTED'));
        assert.isFalse(h.replace.node.active);
    });

    suite.test('季初機遇：放棄＝保留原戰法並記錄錯過；再進畫面不重複開', async () => {
        const h = await harness({ replace: true });
        await h.ctrl.enroll();
        await withPendingReplace(h);
        h.clickers.tacticReplaceGiveUp();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        const rec = h.port.record!.committed;
        assert.equals('TAC_A,TAC_B', rec.learnedTactics.join());
        assert.isTrue(rec.chronicles.some((c) => c.kind === 'OPPORTUNITY_MISSED'));
        await h.ctrl.openFromMenu();
        assert.isFalse(h.replace.node.active, '已決定，不再開');
    });

    suite.test('季初機遇保底：沒掛換法宿主時待決自動當成放棄，不會一直擋住之後的機遇', async () => {
        const h = await harness();
        await h.ctrl.enroll();
        await withPendingReplace(h);
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        const rec = h.port.record!.committed;
        assert.isTrue(rec.opportunityPending === undefined, '待決要被清掉');
        assert.equals('TAC_A,TAC_B', rec.learnedTactics.join(), '保留原本的戰法');
        assert.isTrue(rec.chronicles.some((c) => c.kind === 'OPPORTUNITY_MISSED'));
    });

    suite.test('童言：外出結算後擲骰收錄；休息不是事件、不收錄', async () => {
        const h = await harness({ quote: true });
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'REST' });
        assert.equals(0, h.unlocked.length, '休息不觸發');
        await h.ctrl.confirm();
        await h.ctrl.act({ actionType: 'OUTING', selectedOptionId: 'market' });
        assert.isTrue(h.unlocked.length > 0, '外出後機率 1 必收錄');
        assert.equals(h.card.sourceGeneralId, h.seen.teacherArgs[h.seen.teacherArgs.length - 1].join(','), '擁有者查詢帶目前編成的教官 id');
    });

    suite.test('童言（L3）：學員性格未知時略過這次童言，不偷當忠厚型', async () => {
        const h = await harness({ quote: true, personality: '' });
        await h.ctrl.enroll();
        await h.ctrl.act({ actionType: 'OUTING', selectedOptionId: 'market' });
        assert.equals(0, h.unlocked.length, '性格缺漏不收錄');
    });

    suite.test('童言：沒接 kidQuote 時外出照常，不報錯', async () => {
        const h = await harness();
        await h.ctrl.enroll();
        assert.isTrue(await h.ctrl.act({ actionType: 'OUTING', selectedOptionId: 'market' }));
    });

    return suite;
}
