/**
 * AcademyFlowReentry.test.ts — 學府彈窗呼叫端連點防重入（PROG-2-11773）
 *
 * 學府選擇、外出選單、夏訓方針、換法視窗的 View 都是純函式，每次點選都回呼；
 * 連點兩下只能算一次：由 AcademyFlowController 這個呼叫端擋。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { academySummerSelectModel, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../assets/scripts/ui/core/AcademyOutingMenuView';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import type { MentorCard } from '../assets/scripts/core/models/MentorCard';
import { supportCardAsMentorCard } from '../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../assets/scripts/shared/support/SupportCardConfig';

const ROOT = path.resolve(__dirname, '..');

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    writes = 0;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; this.writes += 1; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }
const newHost = (): FakeHost => ({ node: { active: false }, last: null });

function mentorCard(): MentorCard {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: SupportCardV1[] };
    return supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!, 0);
}

async function harness(opts: { replace?: boolean; enrollPageHide?: () => void } = {}) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll = newHost();
    const session = newHost();
    const replace = newHost();
    const toasts: string[] = [];
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    const card = mentorCard();
    let tokens = 3;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enroll,
        renderSession: (view) => { session.last = view; session.node.active = true; },
        onSessionClosed: () => { session.node.active = false; },
        ...(opts.replace ? { mountTacticReplaceHost: async () => replace } : {}),
        ...(opts.enrollPageHide ? { enrollPageHide: opts.enrollPageHide } : {}),
        tacticName: (id) => `名:${id}`,
        studentPersonality: () => 'Loyal',
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card],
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
    await ctrl.openEnroll();
    return { ctrl, port, toasts, rig };
}

export function createAcademyFlowReentrySuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowReentry');

    suite.test('學府選擇：連點同一所未開放學府只提示一次；換一所、點回潁川後再點才再提示', async () => {
        const h = await harness();
        const base = h.toasts.length; // 開入學畫面時的阿米提示不算
        h.ctrl.pickAcademy(2);
        h.ctrl.pickAcademy(2);
        assert.equals(1, h.toasts.length - base);
        h.ctrl.pickAcademy(3);
        assert.equals(2, h.toasts.length - base);
        h.ctrl.pickAcademy(0);
        h.ctrl.pickAcademy(3);
        assert.equals(3, h.toasts.length - base);
    });

    suite.test('外出選單：同一個事件迴圈連點兩下只送出一次行動', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        h.ctrl.openOuting();
        const index = ACADEMY_OUTING_MENU_ITEM_IDS.indexOf('market');
        const before = h.port.writes;
        await Promise.all([h.ctrl.pickOuting(index), h.ctrl.pickOuting(index)]);
        await new Promise((r) => setTimeout(r, 50)); // pickOuting 不等結算，讓它跑完
        const once = h.port.writes - before;
        assert.isTrue(once >= 1, '第一下要落盤');
        // 單點基準：另開一份只點一次，落盤次數必須相同
        const g = await harness();
        assert.isTrue(await g.ctrl.enroll());
        g.ctrl.openOuting();
        const base = g.port.writes;
        await g.ctrl.pickOuting(index);
        await new Promise((r) => setTimeout(r, 50)); // pickOuting 不等結算，讓它跑完
        assert.equals(g.port.writes - base, once, '連點與單點的落盤次數相同');
    });

    suite.test('夏訓方針：連點兩下只開始一次夏訓', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        await h.ctrl.qaFastForward(18);
        if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
        h.port.record!.committed.energy = 100;
        await h.ctrl.openFromMenu();
        h.ctrl.openSummerSelect();
        const open = academySummerSelectModel(h.port.record!.committed).items.findIndex((item) => item.enabled);
        assert.isTrue(open >= 0, '要有一個能開始的方針');
        const results = await Promise.all([h.ctrl.pickSummerPolicy(open), h.ctrl.pickSummerPolicy(open)]);
        assert.equals(1, results.filter((r) => r).length, '剛好一次成功');
        const turn = h.port.record!.committed.currentTurn;
        assert.isFalse(await h.ctrl.pickSummerPolicy(open), '收起後再點不會再開始');
        assert.equals(turn, h.port.record!.committed.currentTurn);
    });

    suite.test('換法視窗：連點同一列只換一次，之後再點無效', async () => {
        const h = await harness({ replace: true });
        assert.isTrue(await h.ctrl.enroll());
        const rec = h.port.record!;
        rec.committed.learnedTactics = ['TAC_A', 'TAC_B'];
        rec.committed.opportunityPending = { candidateId: 'TAC_NEW', currentTactics: ['TAC_A', 'TAC_B'] };
        await h.ctrl.openFromMenu();
        h.ctrl.pickTacticReplace(1);
        h.ctrl.pickTacticReplace(1);
        h.ctrl.giveUpTacticReplace();
        for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
        const after = h.port.record!.committed;
        assert.equals('TAC_A,TAC_NEW', (after.learnedTactics ?? []).join());
        assert.equals(1, after.chronicles.filter((c) => c.kind === 'OPPORTUNITY_GRANTED').length);
        assert.equals(0, after.chronicles.filter((c) => c.kind === 'OPPORTUNITY_MISSED').length, '連點後的放棄鈕不能再算錯過');
    });

    suite.test('借用帳本：記帳後寫進學府紀錄並落盤；引擎之後的寫入不會洗掉帳本', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        await h.ctrl.recordBorrowLedger({ schema: 'academy.borrowLedger.v1', records: [{ borrowerId: 'player', ownerId: 'F1', generalId: 'G_A', turn: 1 }] });
        assert.equals(1, h.port.record!.borrowLedger.records.length, '落盤後存檔有帳本');
        assert.isTrue(await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' }));
        assert.equals(1, h.port.record!.borrowLedger.records.length, '之後的訓練落盤不洗掉帳本');
    });

    suite.test('失敗訊息：程式或網路例外不露出例外字串；規則擋下的白話原因照原句帶出', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        const before = h.toasts.length;
        const warn = console.warn; console.warn = (): void => undefined;
        try {
            // 讓下一次存檔丟出帶技術字串的例外
            const port = h.port;
            const orig = port.setAcademyRecord.bind(port);
            port.setAcademyRecord = (): void => { throw new Error('E500 internal stack boom'); };
            await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
            port.setAcademyRecord = orig;
        } finally { console.warn = warn; }
        assert.isTrue(h.toasts.length > before, '失敗要有提示');
        assert.isFalse(h.toasts.some((t) => t.indexOf('E500') >= 0 || t.indexOf('boom') >= 0), '不露出例外字串：' + h.toasts.join('/'));
    });

    suite.test('進學府讀取失敗：有白話提示、不丟例外、不開畫面', async () => {
        const h = await harness();
        const orig = h.rig.api.issueSeed;
        h.rig.api.issueSeed = async () => { throw new Error('E500 boom'); };
        const warn = console.warn; console.warn = () => undefined;
        const before = h.toasts.length;
        try { await h.ctrl.openFromMenu(); } finally { console.warn = warn; h.rig.api.issueSeed = orig; }
        assert.isTrue(h.toasts.length - before >= 2, '讀取中＋失敗提示');
        assert.isFalse(h.toasts.some((x) => x.indexOf('boom') >= 0), '不露出例外字串');
    });

    suite.test('離開學府：關閉時呼叫入學頁 hide（歸還頭像與小標的圖），再進入仍可開', async () => {
        let hides = 0;
        const h = await harness({ enrollPageHide: () => { hides += 1; } });
        // 開學府流程內部也會關一次（closeAll），所以比較的是關閉前後的差
        const before = hides;
        h.ctrl.closeAll();
        assert.equals(before + 1, hides, '關閉學府時收起入學頁');
        await h.ctrl.openEnroll();
        assert.isTrue(hides >= before + 1, '再進入仍可開');
    });

    return suite;
}
