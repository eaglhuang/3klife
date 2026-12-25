// O2 修正（efdaa353f6）的追加驗證：換下、保留、真的存檔讀檔後再決定、和其他戰法機遇撞在一起。紅＝沒守住。
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { prodWiring } from '../prod-wiring';
import { generals, data } from '../life-save/common';
import { harness, clearBlocks } from './harness';

const FULL = ['KEEP_A', 'KEEP_B', 'KEEP_C'];
type H = Awaited<ReturnType<typeof harness>>;
const snap = (h: H) => h.port.getAcademyRecord()!.committed;
const tick = () => new Promise((r) => setTimeout(r, 30));

async function atRite(opts: Parameters<typeof harness>[0] = {}, older?: string) {
    const h = await harness({ replace: true, ...opts });
    assert.isTrue(await h.ctrl.enroll());
    await h.ctrl.qaFastForward(25);
    await clearBlocks(h);
    snap(h).learnedTactics = [...FULL];
    delete snap(h).opportunityPending;
    await h.ctrl.openFromMenu();
    for (let i = 0; i < 8 && snap(h).pendingInterrupt !== 'COMING_OF_AGE'; i++) {
        if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
        else if (h.ctrl.mode === 'idle' && !snap(h).pendingInterrupt && snap(h).currentTurn <= 26) await h.ctrl.act({ actionType: 'REST' });
        else await clearBlocks(h);
    }
    assert.equals('COMING_OF_AGE', snap(h).pendingInterrupt as string);
    if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
    if (older) snap(h).opportunityPending = { candidateId: older, currentTactics: [...FULL] };
    const pick = snap(h).interruptOptions.find((o) => FULL.indexOf(o) < 0)!;
    await h.ctrl.resolveInterrupt(pick);
    await tick();
    return { h, pick };
}

const rite = (h: H) => snap(h).chronicles.filter((c) => c.kind === 'COMING_OF_AGE').pop()!.description;

function sessionOn(db: MemoryStorageAdapter) {
    const service = new PlayerSaveService(db);
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore());
    s.setSaveService(prodWiring(service).gateway);
    s.setAutoSave(false);
    s.setRandomSource(() => 0.5);
    s.setGeneralTemplates(generals);
    s.configureFamily(data('family-config'));
    s.configureOccupancyMatrix(data('occupancy-matrix'));
    return s;
}

export function createRiteTacticFollowupSuite(): TestSuite {
    const suite = new TestSuite('O2 追加');

    suite.test('換下第 2 招', async () => {
        const { h, pick } = await atRite();
        h.ctrl.pickTacticReplace(1); await tick();
        assert.equals(['KEEP_A', pick, 'KEEP_C'].join(), snap(h).learnedTactics.join());
        assert.isTrue(snap(h).opportunityPending === undefined);
        assert.isTrue(rite(h).indexOf('swapped') >= 0, rite(h));
    });

    suite.test('保留原招', async () => {
        const { h } = await atRite();
        h.ctrl.giveUpTacticReplace(); await tick();
        assert.equals(FULL.join(), snap(h).learnedTactics.join());
        assert.isTrue(snap(h).opportunityPending === undefined);
        assert.isTrue(rite(h).indexOf('kept') >= 0, rite(h));
    });

    suite.test('還沒決定就存檔、重開遊戲讀檔，再換下第 1 招', async () => {
        const db = new MemoryStorageAdapter();
        const s1 = sessionOn(db);
        await s1.startNewGameWithStarters(5, generals, {});
        const { pick } = await atRite({ port: s1 });
        await s1.save();
        const s2 = sessionOn(db);
        assert.isTrue(await s2.load());
        const h = await harness({ replace: true, port: s2 });
        await h.ctrl.openFromMenu(); await tick();
        assert.equals(pick, snap(h).opportunityPending?.candidateId);
        assert.isTrue(h.replace.node.active, '讀檔後換法窗要再打開');
        h.ctrl.pickTacticReplace(0); await tick();
        assert.equals([pick, 'KEEP_B', 'KEEP_C'].join(), snap(h).learnedTactics.join());
        assert.isTrue(rite(h).indexOf('swapped') >= 0, rite(h));
    });

    suite.test('弱冠禮時還有一筆季初機緣沒回答：以親手選的為準，舊的記放棄', async () => {
        const { h, pick } = await atRite({}, 'OLDER');
        assert.equals(pick, snap(h).opportunityPending?.candidateId);
        assert.isTrue(snap(h).chronicles.some((c) => c.kind === 'OPPORTUNITY_MISSED' && (c.descArgs ?? [])[0] === 'OLDER'));
    });

    suite.test('弱冠禮待決時不理會、繼續往後幾季：選的招不會被新機緣蓋掉', async () => {
        const { h, pick } = await atRite();
        for (let i = 0; i < 12 && snap(h).currentTurn < 34; i++) {
            await clearBlocks(h);
            if (h.ctrl.mode === 'idle') await h.ctrl.act({ actionType: 'REST' });
        }
        assert.isTrue(snap(h).currentTurn >= 30, `前提：只走到 ${snap(h).currentTurn}`);
        assert.equals(pick, snap(h).opportunityPending?.candidateId);
    });

    return suite;
}
