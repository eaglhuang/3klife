/**
 * AcademySessionFourItems.test.ts — 直屏修業頁補四項：商店購買、外出、食堂、夏訓方針、學識帳本
 *
 * 涵蓋：商店買戰法／升學堂有反應（扣學識點、寫回快照、彈提示）；入口鈕、外出選單、夏訓方針選單、
 * 食堂、學識帳本都能從新頁動作分派走到舊控制器的同一批方法；版面不出框。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import type { AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { academySessionPageView, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { canteenEaten } from '../assets/scripts/core/systems/nurture/AcademyCanteenWire';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}
interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }

function child(): AcademyChildLike {
    return { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 };
}

async function harness(opts: { stage?: boolean } = {}) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const session: FakeHost = { node: { active: true }, last: null };
    const enroll: FakeHost = { node: { active: true }, last: null };
    const calls: string[] = [];
    const toasts: string[] = [];
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enroll,
        mountSessionHost: async () => session,
        tacticName: (id) => id,
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => [child()],
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
        onGraduated: (s) => { calls.push(`graduated:${s.childId}`); },
        ...(opts.stage ? { stage: { render: () => undefined, playTrain: () => undefined, stop: () => undefined } as never } : {}),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, session, calls, toasts };
}

const BASE: AcademySessionInput = {
    seasonNo: 1, currentWeek: 2, mentorName: '郭嘉', dialogue: '今天的棋要慢慢下。', canTrain: true, canRest: true,
};


type Ctrl = AcademyFlowController<FakeHost>;
function committed(ctrl: Ctrl): AcademyStateSnapshot {
    return (ctrl as unknown as { _store: { peek(): { committed: AcademyStateSnapshot } } })._store.peek().committed;
}
function giveKnowledge(ctrl: Ctrl, amount: number): void {
    const rec = committed(ctrl);
    rec.knowledgeLedger = (earnKnowledge(createKnowledgeLedger(), 'course', amount, { turn: 1 }) as { ledger: typeof rec.knowledgeLedger }).ledger;
}
function buttonsOf(items: UxItem[]): UxButton[] { return items.filter((it): it is UxButton => it.k === 'button'); }

export function createAcademySessionFourItemsSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionFourItems (直屏修業頁：商店購買／外出／食堂／夏訓／學識帳本)');

    suite.test('商店：買戰法有反應，扣學識點、學會、彈提示', async () => {
        const h = await harness();
        giveKnowledge(h.ctrl, 500);
        h.ctrl['_refreshSession']();
        await h.ctrl.sessionAction('shop');
        const shop = h.ctrl.sessionReadout!.extra.shop!;
        assert.isTrue(shop.rows.length > 0 && shop.rows[0].actionEnabled, '第一列買得起');
        assert.isTrue(shop.rows[0].actionLabel !== '即將開放', '按鈕不再標即將開放');
        const learnedBefore = (committed(h.ctrl).learnedTactics ?? []).length;
        await h.ctrl.sessionAction('shopbuy:0');
        const snap = committed(h.ctrl);
        assert.equals(learnedBefore + 1, (snap.learnedTactics ?? []).length, '學會一招');
        assert.isTrue((snap.knowledgeLedger?.balance ?? 500) < 500, '扣了學識點');
        assert.isTrue(h.toasts.length > 0, '有成功提示');
    });

    suite.test('商店：升學堂有反應，facilityLevel +1、扣點', async () => {
        const h = await harness();
        giveKnowledge(h.ctrl, 500);
        h.ctrl['_refreshSession']();
        await h.ctrl.sessionAction('shop');
        await h.ctrl.sessionAction('shop:shopTabFacility');
        const rows = h.ctrl.sessionReadout!.extra.shop!.rows;
        assert.isTrue(rows.length > 0 && rows[0].actionEnabled, '學堂列可升級');
        const before = committed(h.ctrl).facilityLevel ?? 0;
        await h.ctrl.sessionAction('shopbuy:0');
        const snap = committed(h.ctrl);
        assert.equals(before + 1, snap.facilityLevel ?? 0, '學堂升一級');
        assert.isTrue((snap.knowledgeLedger?.balance ?? 500) < 500, '扣了學識點');
    });

    suite.test('入口鈕：外出、食堂、帳本可見，食堂推薦菜有字', async () => {
        const h = await harness();
        h.ctrl['_refreshSession']();
        const entries = h.ctrl.sessionReadout!.extra.entries!;
        const by = (a: string) => entries.find((e) => e.action === a)!;
        assert.isTrue(by('outing').visible && by('outing').enabled, '外出可按');
        assert.isTrue(by('canteen').visible && by('canteen').enabled && by('canteen').label.length > 0, '食堂可按且有菜名');
        assert.isTrue(by('ledger').visible && by('ledger').enabled, '帳本可按');
        assert.isFalse(by('summer').visible, '第 1 回合沒有夏訓入口');
    });

    suite.test('外出：開選單五列、選一列後執行並收起', async () => {
        const h = await harness();
        await h.ctrl.sessionAction('outing');
        const menu = h.ctrl.sessionReadout!.extra.menu!;
        assert.isTrue(!!menu && menu.rows.length === 5, '四去處加療養');
        assert.equals('outingclose', menu.close.action);
        const pick = menu.rows.findIndex((r) => r.enabled && r.action.startsWith('outingpick:') && r.action !== 'outingpick:4');
        assert.isTrue(pick >= 0, '至少一個去處可去');
        const turn = committed(h.ctrl).currentTurn;
        await h.ctrl.sessionAction(menu.rows[pick].action);
        for (let i = 0; i < 10; i++) await new Promise<void>((r) => setTimeout(r, 0));
        assert.isTrue(h.ctrl.sessionReadout!.extra.menu === null, '選完收起');
        assert.isTrue(h.ctrl.mode === 'settling' || committed(h.ctrl).currentTurn > turn, '外出已執行');
        // 關閉鈕
        await h.ctrl.sessionAction('confirm');
        await h.ctrl.sessionAction('outing');
        await h.ctrl.sessionAction('outingclose');
        assert.isTrue(h.ctrl.sessionReadout!.extra.menu === null, '返回收起');
    });

    suite.test('食堂：吃一次，同回合再按不再可按', async () => {
        const h = await harness();
        assert.isFalse(canteenEaten(committed(h.ctrl)), '一開始沒吃');
        await h.ctrl.sessionAction('canteen');
        assert.isTrue(canteenEaten(committed(h.ctrl)), '吃完記下');
        h.ctrl['_refreshSession']();
        const e = h.ctrl.sessionReadout!.extra.entries!.find((x) => x.action === 'canteen')!;
        assert.isFalse(e.enabled, '同回合不能再吃');
    });

    suite.test('夏訓：窗口內入口出現，方針選單四列，選第一列開始夏訓', async () => {
        const h = await harness();
        const rec = committed(h.ctrl);
        rec.currentTurn = 19;
        rec.energy = 100;
        h.ctrl['_refreshSession']();
        const entry = h.ctrl.sessionReadout!.extra.entries!.find((e) => e.action === 'summer')!;
        assert.isTrue(entry.visible && entry.enabled, '夏訓入口可按');
        await h.ctrl.sessionAction('summer');
        const menu = h.ctrl.sessionReadout!.extra.menu!;
        assert.isTrue(!!menu && menu.rows.length === 4, '四方針');
        assert.isTrue(menu.rows.every((r) => r.effect.length > 0), '每列有倍率說明');
        await h.ctrl.sessionAction('summerpick:0');
        assert.isTrue(!!committed(h.ctrl).summerCamp, '夏訓已開始');
        assert.isTrue(h.ctrl.sessionReadout!.extra.menu === null, '開始後收起');
    });

    suite.test('學識帳本：開著列出各回合入帳，關閉收起', async () => {
        const h = await harness();
        giveKnowledge(h.ctrl, 40);
        h.ctrl['_refreshSession']();
        await h.ctrl.sessionAction('ledger');
        const menu = h.ctrl.sessionReadout!.extra.menu!;
        assert.isTrue(!!menu && menu.rows.length === 0, '帳本只有文字');
        assert.isTrue(menu.lines.join('\n').indexOf('第 1 回合') >= 0, '明細帶回合數');
        await h.ctrl.sessionAction('ledgerclose');
        assert.isTrue(h.ctrl.sessionReadout!.extra.menu === null, '關閉收起');
    });

    suite.test('版面：入口鈕與選單在直屏／橫屏都不出框', async () => {
        const h = await harness();
        await h.ctrl.sessionAction('outing');
        const check = (w: number, hgt: number) => {
            const extra = h.ctrl.sessionReadout!.extra;
            const view = academySessionPageView({ ...BASE, extra }, () => undefined);
            const scr = academySessionScreen(w, hgt, view);
            const bs = buttonsOf(scr.items);
            assert.isTrue(bs.some((b) => b.name === 'SessionMenuClose') && bs.filter((b) => b.name.startsWith('SessionMenuRow')).length === 5, `${w}x${hgt} 選單五列與關閉`);
            for (const b of bs) assert.isTrue(b.x >= 0 && b.y >= 0 && b.x + b.w <= w + 0.5 && b.y + b.h <= hgt + 0.5, `${w}x${hgt} 按鈕 ${b.name} 在畫面內`);
        };
        check(390, 844);
        check(1920, 1080);
        await h.ctrl.sessionAction('outingclose');
        const view = academySessionPageView({ ...BASE, extra: h.ctrl.sessionReadout!.extra }, () => undefined);
        const bs = buttonsOf(academySessionScreen(390, 844, view).items);
        assert.equals(3, bs.filter((b) => b.name.startsWith('SessionEntry')).length, '直屏入口鈕三顆（沒夏訓）');
        const land = buttonsOf(academySessionScreen(1920, 1080, view).items);
        for (const b of land) assert.isTrue(b.x + b.w <= 1920.5 && b.y + b.h <= 1080.5, `橫屏 ${b.name} 在畫面內`);
    });

    return suite;
}
