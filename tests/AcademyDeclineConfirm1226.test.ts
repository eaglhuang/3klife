/**
 * 清談手牌面板的「放棄新牌」要按第二次確認（總PM 裁定 2026-12-26）：
 * 第一次只把鈕換成確認字樣、紅底白字，引擎沒收到；第二次才丟。直拿面板、橫拿、舊版 btnAcDecline 同一套。
 */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { EssayCardCategory, yingchuanStateOf, type EssayCard } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { academySessionExtraOf } from '../assets/scripts/ui/core/AcademySessionExtra';
import { openAcademySessionPage } from '../assets/scripts/ui/coreux/AcademySessionPage';
import { CONFIRM_RED } from '../assets/scripts/ui/coreux/AcademyMobileSkin';
import type { AcademySessionExtra } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { UxButton, UxFrame, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const card = (id: string): EssayCard => ({ id, name: `名${id}`, category: EssayCardCategory.SKY, star: 1, debatePower: 10 });
const CONFIRM = '再按一次，確定放棄';

/** 有待收新牌、停在可操作回合；steps＝權威端收到的動作 */
async function rig() {
    const h = await academyFlowBugRig();
    assert.isTrue(await h.ctrl.enroll());
    await clearAcademyBlocks(h);
    const record = JSON.parse(JSON.stringify(h.port.record!)) as NonNullable<typeof h.port.record>;
    const g = yingchuanStateOf(record.committed as AcademyStateSnapshot);
    g.handCards = ['H0', 'H1', 'H2', 'H3', 'H4'].map(card);
    g.pendingCard = card('NEW');
    g.debatePending = false;
    g.eventPending = null;
    h.port.record = record;
    await h.ctrl.openFromMenu();
    assert.equals('idle', h.ctrl.mode);
    const steps: string[] = [];
    const step = h.rig.api.step.bind(h.rig.api);
    h.rig.api.step = async (args) => { steps.push(`${args.action.actionType}:${args.action.selectedOptionId ?? ''}`); return step(args); };
    const host = h.ctrl.sessionHost!;
    const panel = () => academySessionExtraOf({ view: host.last!, stage: null, mode: 'idle' }).panel!;
    const pending = () => yingchuanStateOf(h.port.record!.committed as AcademyStateSnapshot).pendingCard?.id ?? null;
    return { ...h, steps, panel, pending };
}

/** 走修業頁自己的開頁函式，畫布尺寸照實機（方向設計尺寸＋縮放策略）算 */
function draw(panel: AcademySessionExtra['panel'], fw: number, fh: number): { items: UxItem[]; frame: UxFrame; css: number } {
    const [dw, dh] = fw > fh ? [1920, 1080] : [1080, 1920];
    const policy = pickResolutionPolicy(fw, fh, dw, dh);
    const css = policy === ResolutionPolicy.FIXED_WIDTH ? fw / dw : policy === ResolutionPolicy.FIXED_HEIGHT ? fh / dh : Math.min(fw / dw, fh / dh);
    const extra: AcademySessionExtra = {
        energyLine: '', hintLine: '', notice: '', guide: '', courses: [], panel, shop: null,
        shopEntry: { label: '商店', enabled: true, visible: true },
        mobile: { studentId: 'zhao-yun', studentName: '趙雲', turnNo: 5, turnsLeft: 31, energy: 78, energyMax: 100, knowledge: 62, statCap: 500, stats: [], courses: [], mentors: [] },
    };
    let paint!: (size: object) => { items: UxItem[]; frame: UxFrame };
    const node = { isValid: true, on: () => undefined, destroy: () => undefined, getChildByName: () => null, addChild: () => undefined };
    openAcademySessionPage({} as never, {
        load: () => ({ seasonNo: 2, currentWeek: 1, mentorName: '水鏡先生', dialogue: '', canTrain: true, canRest: true, extra }),
        lookup: () => undefined, onAct: () => undefined, onLeave: () => undefined,
    } as never, true, ((_p: unknown, _n: string, d: typeof paint) => {
        paint = d;
        return { node, show: () => undefined, render: () => undefined, hide: () => undefined };
    }) as never);
    return { ...paint({ width: fw / css, height: fh / css, insets: { left: 0, right: 0, top: 0, bottom: 0 }, portrait: fh > fw }), css };
}

const declineButton = (items: readonly UxItem[]): UxButton => items.find((i): i is UxButton => i.k === 'button' && i.action === 'decline')!;

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyDeclineConfirm1226', 1);

    suite.test('面板的放棄：按一次只換成確認、不丟牌；按第二次才丟', async () => {
        const h = await rig();
        await h.ctrl.sessionAction('decline');
        assert.equals('', h.steps.join('|'), '第一下引擎不該收到');
        assert.equals('NEW', h.pending());
        const armed = h.panel().buttons.find((b) => b.action === 'decline')!;
        assert.equals(CONFIRM, armed.label);
        assert.isTrue(!!armed.confirming);
        await h.ctrl.sessionAction('decline');
        assert.equals('GIMMICK_INTERACT:DECLINE', h.steps.join('|'));
        assert.equals(null, h.pending());
    });

    suite.test('舊版 btnAcDecline 同樣要按兩次', async () => {
        const h = await rig();
        await h.ctrl.tapDecline();
        assert.equals('', h.steps.join('|'));
        assert.equals(CONFIRM, h.ctrl.sessionHost!.last!.texts.acDeclineLabel);
        await h.ctrl.tapDecline();
        assert.equals('GIMMICK_INTERACT:DECLINE', h.steps.join('|'));
    });

    suite.test('離開或轉去商店，二次確認不留到下一次', async () => {
        const h = await rig();
        await h.ctrl.sessionAction('decline');
        await h.ctrl.leave();
        await h.ctrl.openFromMenu();
        assert.isFalse(!!h.panel().buttons.find((b) => b.action === 'decline')!.confirming);
        await h.ctrl.sessionAction('decline');
        h.ctrl.openShop();
        await h.ctrl.sessionAction('decline');
        assert.equals('', h.steps.join('|'));
    });

    suite.test('直拿 375×812、橫拿 812×375：確認中是紅底白字，鈕 ≥44、字 ≥12 css px', async () => {
        const h = await rig();
        const calm = h.panel();
        await h.ctrl.sessionAction('decline');
        const armed = h.panel();
        for (const [fw, fh] of [[375, 812], [812, 375]]) {
            const before = declineButton(draw(calm, fw, fh).items);
            assert.isTrue(before.paint?.fill !== CONFIRM_RED.fill, `${fw} 平常不是紅的`);
            const out = draw(armed, fw, fh);
            const b = declineButton(out.items);
            const k = out.frame.scale * out.css;
            assert.equals(CONFIRM_RED.fill, b.paint?.fill, `${fw} 紅底`);
            assert.equals('#ffffff', b.paint?.text, `${fw} 白字`);
            assert.isTrue(b.h * k >= 44 && b.w * k >= 44, `${fw} 可點`);
            assert.isTrue((b.size ?? 0) * k >= 12, `${fw} 字`);
            if (b.material) assert.equals('#ffffff', b.materialTint?.ink, `${fw} 材質鈕要染紅、白字`);
        }
    });

    return suite;
}
