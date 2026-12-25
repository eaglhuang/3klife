/** 戰法格已滿時弱冠禮選的戰法：讓玩家決定換哪一招或保留原招，紀事照實寫（雲端抓蟲 O2） */
import { assert, TestSuite } from './TestRunner';
import { chronicleDetailText } from '../assets/scripts/ui/core/AcademyChronicleText';
import { academyFlowBugRig, clearAcademyBlocks, type AcademyFlowBugRig } from './AcademyFlowBugRig';

const FULL = ['KEEP_A', 'KEEP_B', 'KEEP_C'];

/** 走到弱冠禮打斷點（還沒選），戰法格內容換成指定清單 */
async function atRite(learned: string[], opts: { replace?: boolean } = { replace: true }): Promise<AcademyFlowBugRig & { pick: string }> {
    const h = await academyFlowBugRig(opts);
    assert.isTrue(await h.ctrl.enroll());
    await h.ctrl.qaFastForward(25);
    await clearAcademyBlocks(h);
    h.port.record!.committed.learnedTactics = [...learned];
    delete h.port.record!.committed.opportunityPending;
    await h.ctrl.openFromMenu();
    for (let i = 0; i < 8 && h.port.record!.committed.pendingInterrupt !== 'COMING_OF_AGE'; i++) {
        if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
        else if (h.ctrl.mode === 'idle' && !h.port.record!.committed.pendingInterrupt && h.port.record!.committed.currentTurn <= 26) await h.ctrl.act({ actionType: 'REST' });
        else await clearAcademyBlocks(h);
    }
    assert.equals('COMING_OF_AGE', h.port.record!.committed.pendingInterrupt as string);
    if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
    const pick = h.port.record!.committed.interruptOptions.find((o) => o.indexOf('KEEP_') < 0)!;
    return { ...h, pick };
}

const riteLines = (h: AcademyFlowBugRig): string[] => h.port.record!.committed.chronicles
    .filter((c) => c.kind === 'COMING_OF_AGE').map((c) => chronicleDetailText(c));
const tick = (): Promise<unknown> => new Promise((r) => setTimeout(r, 20));

export function createAcademyComingOfAgeSlotFullSuite(): TestSuite {
    const suite = new TestSuite('AcademyComingOfAgeSlotFull (弱冠禮選的戰法不可無聲消失)');
    suite.test('戰法格有空：照舊直接領悟', async () => {
        const h = await atRite(['KEEP_A']);
        await h.ctrl.resolveInterrupt(h.pick);
        assert.isTrue(h.port.record!.committed.learnedTactics.indexOf(h.pick) >= 0);
        assert.isTrue(h.port.record!.committed.opportunityPending === undefined);
        assert.isTrue(riteLines(h).pop()!.startsWith('領悟 '), riteLines(h).join('｜'));
    });
    suite.test('戰法格滿：開換法窗，紀事不寫領悟', async () => {
        const h = await atRite(FULL);
        await h.ctrl.resolveInterrupt(h.pick);
        assert.equals(h.pick, h.port.record!.committed.opportunityPending?.candidateId);
        assert.isTrue(h.replace.node.active, '換法窗要打開');
        assert.isFalse(riteLines(h).some((l) => l.startsWith('領悟 ')), riteLines(h).join('｜'));
    });
    suite.test('戰法格滿、選換掉第 2 招：換上新招，紀事寫換下哪一招；重進後仍在', async () => {
        const h = await atRite(FULL);
        await h.ctrl.resolveInterrupt(h.pick);
        h.ctrl.pickTacticReplace(1);
        await tick();
        await h.ctrl.leave();
        await h.ctrl.openFromMenu();
        const snap = h.port.record!.committed;
        assert.equals(['KEEP_A', h.pick, 'KEEP_C'].join(), snap.learnedTactics.join());
        assert.isTrue(snap.opportunityPending === undefined);
        const line = riteLines(h).pop()!;
        assert.isTrue(line.indexOf('換下') >= 0, line);
        assert.isFalse(snap.chronicles.some((c) => c.kind === 'OPPORTUNITY_GRANTED' && (c.descArgs ?? [])[0] === h.pick), '不可記成季初機緣');
    });
    suite.test('戰法格滿、選保留原招：戰法不變，紀事寫未習得', async () => {
        const h = await atRite(FULL);
        await h.ctrl.resolveInterrupt(h.pick);
        h.ctrl.giveUpTacticReplace();
        await tick();
        assert.equals(FULL.join(), h.port.record!.committed.learnedTactics.join());
        const line = riteLines(h).pop()!;
        assert.isTrue(line.indexOf('未習得') >= 0, line);
        assert.isFalse(h.port.record!.committed.chronicles.some((c) => c.kind === 'OPPORTUNITY_MISSED' && (c.descArgs ?? [])[0] === h.pick), '不可記成季初機緣');
    });
    suite.test('還沒決定就離開：重進後換法窗仍在', async () => {
        const h = await atRite(FULL);
        await h.ctrl.resolveInterrupt(h.pick);
        await h.ctrl.leave();
        h.replace.node.active = false;
        await h.ctrl.openFromMenu();
        assert.equals(h.pick, h.port.record!.committed.opportunityPending?.candidateId);
    });
    return suite;
}
