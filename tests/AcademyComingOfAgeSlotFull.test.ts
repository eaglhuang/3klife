/** 戰法格已滿時弱冠禮選的戰法：讓玩家決定換哪一招或保留原招，紀事照實寫（雲端抓蟲 O2） */
import { assert, TestSuite } from './TestRunner';
import { chronicleDetailText } from '../assets/scripts/ui/core/AcademyChronicleText';
import { academyFlowBugRig, clearAcademyBlocks, type AcademyFlowBugRig } from './AcademyFlowBugRig';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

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
    const trait = (owned: string[]) => {
        const seed = 'TRT_GANGYI_GUOGAN';
        const base = createAcademySnapshot({ worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 } });
        const next = resolveAcademyAction({
            ...base, pendingInterrupt: 'COMING_OF_AGE', interruptOptions: [seed], learnedTraits: [...owned],
            legacySupport: { statBonusPct: {}, traitSeeds: [seed] },
        } as unknown as AcademyStateSnapshot, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: seed });
        const line = next.chronicles.filter((c) => c.kind === 'COMING_OF_AGE').map((c) => chronicleDetailText(c, undefined, () => '剛毅果敢')).pop()!;
        return { seed, traits: next.learnedTraits, line };
    };
    suite.test('特質格滿：門風特質沒有寫入，紀事照實寫未承襲', () => {
        const r = trait(['TRT_A', 'TRT_B']);
        assert.equals('TRT_A,TRT_B', r.traits.join(','));
        assert.equals('弱冠禮選了門風剛毅果敢，因特質格已滿未承襲', r.line);
    });
    suite.test('特質格有空：照舊承襲', () => {
        const r = trait(['TRT_A']);
        assert.isTrue(r.traits.indexOf(r.seed) >= 0);
        assert.equals('承襲先祖門風 剛毅果敢', r.line);
    });

    const SEED = 'valor';
    const OWNED = ['TRT_YINGSHUI_QINGLIU', 'TRT_SAIWAI_BAIZHAN'];
    /** 弱冠禮打斷點、特質格已滿、候選裡有先祖門風 */
    async function atTraitRite(): Promise<AcademyFlowBugRig> {
        const h = await atRite(['KEEP_A']);
        const snap = h.port.record!.committed;
        snap.learnedTraits = [...OWNED];
        snap.legacySupport = { statBonusPct: {}, traitSeeds: [SEED] };
        snap.interruptOptions = [SEED, ...snap.interruptOptions];
        await h.ctrl.leave();
        await h.ctrl.openFromMenu();
        return h;
    }
    const lastRite = (h: AcademyFlowBugRig): string => riteLines(h).pop() ?? '';

    suite.test('特質格滿：開換特質窗，打斷點還沒送出；視窗看得到兩個原特質的名字', async () => {
        const h = await atTraitRite();
        await h.ctrl.resolveInterrupt(SEED);
        assert.isTrue(h.replace.node.active, '換特質窗要打開');
        assert.equals('COMING_OF_AGE', h.port.record!.committed.pendingInterrupt as string);
        assert.equals(OWNED.join(), h.port.record!.committed.learnedTraits.join());
        const texts = h.replace.last!.texts;
        assert.equals('勇烈', texts.tacticReplaceNewName);
        assert.equals('潁水清流', texts.tacticReplaceItemName0);
        assert.equals('塞外百戰', texts.tacticReplaceItemName1);
        assert.equals('保留原有', texts.tacticReplaceGiveUpLabel);
    });
    suite.test('特質格滿、選換掉第 2 個：換上門風特質，紀事寫換下哪一個', async () => {
        const h = await atTraitRite();
        await h.ctrl.resolveInterrupt(SEED);
        h.ctrl.pickTacticReplace(1);
        await tick();
        const snap = h.port.record!.committed;
        assert.equals([OWNED[0], SEED].join(), snap.learnedTraits.join());
        assert.isTrue(snap.pendingInterrupt !== 'COMING_OF_AGE');
        assert.isFalse(h.replace.node.active);
        assert.equals('弱冠禮承襲門風勇烈，換下塞外百戰', lastRite(h));
    });
    suite.test('特質格滿、選保留原有：特質不變，紀事寫未承襲', async () => {
        const h = await atTraitRite();
        await h.ctrl.resolveInterrupt(SEED);
        h.ctrl.giveUpTacticReplace();
        await tick();
        assert.equals(OWNED.join(), h.port.record!.committed.learnedTraits.join());
        assert.isTrue(h.port.record!.committed.pendingInterrupt !== 'COMING_OF_AGE');
        assert.equals('弱冠禮選了門風勇烈，因特質格已滿未承襲', lastRite(h));
    });
    suite.test('換特質窗還沒回答就離開：重進後仍停在弱冠禮，可再選', async () => {
        const h = await atTraitRite();
        await h.ctrl.resolveInterrupt(SEED);
        await h.ctrl.leave();
        await h.ctrl.openFromMenu();
        assert.isFalse(h.replace.node.active);
        assert.equals('COMING_OF_AGE', h.port.record!.committed.pendingInterrupt as string);
        assert.isTrue(h.port.record!.committed.interruptOptions.indexOf(SEED) >= 0);
        await h.ctrl.resolveInterrupt(SEED);
        assert.isTrue(h.replace.node.active);
    });
    suite.test('換特質窗交給全螢幕頁：收到內容，按列即換，收掉時一併關', async () => {
        const h = await atTraitRite();
        await h.ctrl.resolveInterrupt(SEED);
        assert.isTrue(h.page.press !== null, '全螢幕頁要收到內容');
        assert.equals('潁水清流', h.page.texts.tacticReplaceItemName0);
        h.page.press!('item0');
        await tick();
        assert.equals([SEED, OWNED[1]].join(), h.port.record!.committed.learnedTraits.join());
        assert.isTrue(h.page.press === null, '選完要收掉');
    });
    suite.test('要換下的特質不在清單內：拒絕，不動快照', () => {
        const base = createAcademySnapshot({ worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 } });
        const state = { ...base, pendingInterrupt: 'COMING_OF_AGE', interruptOptions: [SEED], learnedTraits: [...OWNED], legacySupport: { statBonusPct: {}, traitSeeds: [SEED] } } as unknown as AcademyStateSnapshot;
        let threw = false;
        try { resolveAcademyAction(state, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: `${SEED}>NOPE` }); } catch { threw = true; }
        assert.isTrue(threw);
    });

    return suite;
}
