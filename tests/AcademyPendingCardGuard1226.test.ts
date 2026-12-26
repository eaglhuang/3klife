/**
 * AcademyPendingCardGuard1226.test.ts — 有待收新牌時，會再抽牌的動作先攔下（總PM 裁定 2026-12-26：不可默默蓋掉）
 *
 * 控制器＋本機伺服器走正式接線；「引擎沒被呼叫」＝權威端 academy.step 沒收到、任務沒推進、紀錄沒變。
 */
import { assert, TestSuite } from './TestRunner';
import { academyFlowBugRig, clearAcademyBlocks, type AcademyFlowBugRig } from './AcademyFlowBugRig';
import { AcademyControlMode, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { EssayCardCategory, yingchuanStateOf, type EssayCard, type YingchuanGimmickState } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { academyReplaceScreen } from '../assets/scripts/ui/coreux/AcademyReplaceLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const card = (id: string): EssayCard => ({ id, name: `名${id}`, category: EssayCardCategory.SKY, star: 1, debatePower: 10 });
const HAND = ['H0', 'H1', 'H2', 'H3', 'H4'];
const tick = async (): Promise<void> => { for (let i = 0; i < 60; i++) await new Promise((r) => setTimeout(r, 0)); };

interface Setup { turn?: number; hand?: number; pending?: boolean; event?: string; mode?: AcademyControlMode }

type Rig = AcademyFlowBugRig & { steps: string[] };

async function rigWith(setup: Setup = {}, opts: Parameters<typeof academyFlowBugRig>[0] = {}): Promise<Rig> {
    const h = await academyFlowBugRig(opts);
    assert.isTrue(await h.ctrl.enroll());
    await clearAcademyBlocks(h);
    const record = JSON.parse(JSON.stringify(h.port.record!)) as NonNullable<typeof h.port.record>;
    const snap = record.committed as AcademyStateSnapshot;
    const g = yingchuanStateOf(snap);
    if (setup.turn !== undefined) snap.currentTurn = setup.turn;
    if (setup.mode !== undefined) snap.controlMode = setup.mode;
    snap.energy = 100;
    g.handCards = HAND.slice(0, setup.hand ?? 5).map(card);
    g.pendingCard = setup.pending === false ? null : card('NEW');
    g.debatePending = false;
    g.eventPending = setup.event ?? null;
    g.debatePointsPool = 500;
    h.port.record = record;
    await h.ctrl.openFromMenu();
    assert.equals('idle', h.ctrl.mode);
    const steps: string[] = [];
    const step = h.rig.api.step.bind(h.rig.api);
    h.rig.api.step = async (args) => { steps.push(`${args.action.actionType}:${args.action.targetStat ?? args.action.selectedOptionId ?? ''}`); return step(args); };
    return Object.assign(h, { steps });
}

const gim = (h: Rig): YingchuanGimmickState => yingchuanStateOf(h.port.record!.committed as AcademyStateSnapshot);
const handIds = (h: Rig): string => gim(h).handCards.map((c) => c.id).join(',');

/** 攔下了：引擎沒收到、回合與牌都沒變、視窗開著且列出新牌與 5 張手牌 */
function assertHeld(h: Rig, turn: number): void {
    assert.equals('', h.steps.join('|'), '引擎不該被呼叫');
    assert.equals(turn, h.port.record!.committed.currentTurn);
    assert.equals('NEW', gim(h).pendingCard?.id);
    assert.equals(HAND.join(','), handIds(h));
    assert.isTrue(h.page.press !== null, '要開決定視窗');
    assert.isTrue(h.page.texts.tacticReplaceNewName.includes('名NEW'));
    assert.isTrue(h.page.texts.tacticReplaceItemName4.includes('名H4'));
}

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyPendingCardGuard1226', 1);

    for (const stat of ['int', 'pol', 'lea'] as const) {
        suite.test(`修習 ${stat}（課程鈕）：先攔下`, async () => {
            const h = await rigWith();
            const turn = h.port.record!.committed.currentTurn;
            await h.ctrl.tapCourse(stat);
            assertHeld(h, turn);
        });
    }

    suite.test('課程點兩次再按修習（新修業頁 course:／train）：第二步才攔下', async () => {
        const stage = { render: () => undefined, playTrain: () => undefined, stop: () => undefined };
        const h = await rigWith({}, { stage });
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.sessionAction('course:int');
        assert.equals(null, h.page.press, '第一下只選課');
        await h.ctrl.sessionAction('train');
        assertHeld(h, turn);
        h.page.press!('cancel');
        await h.ctrl.sessionAction('course:int');
        assertHeld(h, turn);
    });

    suite.test('不抽牌的動作不攔：統軍以外的課、休息；手牌未滿也不攔', async () => {
        for (const act of ['course:str', 'course:cha', 'rest']) {
            const h = await rigWith();
            await h.ctrl.sessionAction(act);
            assert.equals(null, h.page.press, act);
            assert.equals(1, h.steps.length, act);
            assert.equals('NEW', gim(h).pendingCard?.id, act);
        }
        const h = await rigWith({ hand: 4 });
        await h.ctrl.tapCourse('int');
        assert.equals(1, h.steps.length);
        assert.equals('NEW', gim(h).pendingCard?.id, '手牌未滿：新抽的進手牌，待收牌不受影響');
        assert.equals(5, gim(h).handCards.length);
    });

    for (const [event, turn, draws, keeps] of [['EVT_XUN_LIBRARY', 15, 'A', 'B'], ['EVT_YINGSHUI_GATHERING', 10, 'B', 'A']] as const) {
        suite.test(`事件 ${event}：選 ${draws} 會抽牌先攔下，選 ${keeps} 照走`, async () => {
            const h = await rigWith({ turn, event });
            await h.ctrl.pickEventOption(draws);
            assertHeld(h, turn);
            h.page.press!('cancel');
            await h.ctrl.sessionAction(`event${draws}`);
            assertHeld(h, turn);
            h.page.press!('cancel');
            await h.ctrl.pickEventOption(keeps);
            assert.equals(`GIMMICK_INTERACT:EVENT:${keeps}`, h.steps.join('|'));
            assert.equals('NEW', gim(h).pendingCard?.id);
        });
    }

    suite.test('AUTO 模式：休息會讓引擎代選藏書閣抽牌，一樣先攔下', async () => {
        const h = await rigWith({ turn: 14, mode: AcademyControlMode.AUTO });
        await h.ctrl.sessionAction('rest');
        assertHeld(h, 14);
    });

    suite.test('收下：換掉第 3 張後，原本的修習自動照做', async () => {
        const h = await rigWith();
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.tapCourse('int');
        h.page.press!('item2');
        await tick();
        assert.equals('GIMMICK_INTERACT:DISCARD:2|TRAIN:int', h.steps.join('|'));
        assert.equals('NEW', gim(h).handCards[2].id);
        assert.isTrue(gim(h).pendingCard !== null && gim(h).pendingCard!.id !== 'NEW', '修習抽到的下一張進待收');
        assert.equals(turn + 1, h.port.record!.committed.currentTurn);
        assert.equals('settling', h.ctrl.mode);
        assert.equals(null, h.page.press, '視窗已收');
    });

    suite.test('放棄要按兩次：第一次只改鈕字，第二次放棄並照做原動作', async () => {
        const h = await rigWith();
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.tapCourse('pol');
        const first = h.page.texts.tacticReplaceGiveUpLabel;
        h.page.press!('giveUp');
        await tick();
        assert.isTrue(h.page.texts.tacticReplaceGiveUpLabel !== first);
        assertHeld(h, turn);
        h.page.press!('giveUp');
        await tick();
        assert.equals('GIMMICK_INTERACT:DECLINE|TRAIN:pol', h.steps.join('|'));
        assert.equals(HAND.join(','), handIds(h));
    });

    suite.test('取消、暫離：原動作取消、牌保留；放棄的二次確認不留到下一次', async () => {
        const h = await rigWith();
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.tapCourse('int');
        const first = h.page.texts.tacticReplaceGiveUpLabel;
        h.page.press!('giveUp');
        h.page.press!('cancel');
        await tick();
        assert.equals(null, h.page.press);
        await h.ctrl.tapCourse('int');
        assert.equals(first, h.page.texts.tacticReplaceGiveUpLabel);
        assertHeld(h, turn);
        const stale = h.page.press!;
        await h.ctrl.leave();
        assert.equals(null, h.page.press);
        stale('giveUp');
        stale('giveUp');
        stale('item0');
        await tick();
        assert.equals('', h.steps.join('|'), '收掉的視窗按不動');
        assert.equals('NEW', gim(h).pendingCard?.id);
        await h.ctrl.openFromMenu();
        assert.equals(null, h.page.press);
    });

    suite.test('沒有全螢幕頁可用：仍不蓋牌，提示先到手牌面板處理', async () => {
        const h = await rigWith({}, { noReplacePage: true });
        await h.ctrl.tapCourse('int');
        assert.equals('', h.steps.join('|'));
        assert.equals('NEW', gim(h).pendingCard?.id);
        assert.isTrue(h.toasts.some((t) => t.includes('新得的策論牌')));
    });

    suite.test('直拿橫拿版面：牌列、放棄、先不決定都 ≥44、字 ≥12、不出安全區', async () => {
        const h = await rigWith();
        await h.ctrl.tapCourse('int');
        const view = { texts: h.page.texts, actives: h.page.actives, enabled: {} };
        for (const [w, ht] of [[360, 640], [390, 844], [812, 375], [718, 354]]) {
            const seen = new Set<string>();
            let pages = 1;
            for (let p = 0; p < pages; p++) {
                const out = academyReplaceScreen(w, ht, 1, view, p);
                pages = out.pages;
                const buttons = out.items.filter((i: UxItem): i is UxButton => i.k === 'button');
                for (const b of buttons) {
                    seen.add(b.action);
                    assert.isTrue(b.h >= 44 && b.w >= 44, `${w}x${ht} ${b.name} 可點`);
                    assert.isTrue((b.size ?? 16) >= 12, `${w}x${ht} ${b.name} 字`);
                    assert.isTrue(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= ht, `${w}x${ht} ${b.name} 在畫面內`);
                }
            }
            for (const action of ['item0', 'item4', 'giveUp', 'cancel']) assert.isTrue(seen.has(action), `${w}x${ht} 缺 ${action}`);
        }
    });

    return suite;
}
