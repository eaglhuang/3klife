// 出戰遇未完成戰鬥：直接接續、補存、連續失敗收掉、守城戰、放棄後可再出戰
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { TestSuite, assert } from './TestRunner';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleResumeRecorder, gateUnfinishedBattle } from '../assets/scripts/battle/views/BattleResumeSession';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

function setupBattle(entry: object = ENTRY): { ctrl: BattleController; recorder: BattleResumeRecorder; ok: boolean } {
    services().initialize();
    const session = services().session as unknown as { _seeded: { next(): number } };
    services().session.setRandomSource(() => session._seeded.next());
    const recorder = new BattleResumeRecorder(entry as { entrySource?: string; tutorial?: boolean }, false);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.publishEnemyIntent();
    const ok = recorder.ready(ctrl, 1234);
    return { ctrl, recorder, ok };
}

function playTurn(ctrl: BattleController): void {
    ctrl.tryDeployTroop(TroopType.Cavalry, 1);
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
}

async function withStorage(run: (data: Map<string, string>, toasts: string[]) => Promise<void>): Promise<void> {
    const host = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(host, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(host, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    setBattleResumeOverride(true);
    services().initialize();
    new BattleResumeRecorder(ENTRY, false).settle();
    const toasts: string[] = [];
    const off = services().event.on('SHOW_TOAST', (p: unknown) => { toasts.push(String((p as { message?: string }).message ?? '')); });
    try { await run(data, toasts); } finally {
        off();
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(host, 'localStorage', had); else delete host.localStorage;
    }
}

/** 假裝結算還沒寫進存檔：補存成功（flush）後變已入帳 */
function fakeUnsaved(battleId: string, flushFails: boolean): { flushes: () => number; restore: () => void } {
    const s = services().session as unknown as Record<string, unknown> & { _lastBattleClaimId: string | null; flushBattleClaim: () => Promise<void> };
    const last = s._lastBattleClaimId;
    let unsaved = true;
    let flushes = 0;
    s._lastBattleClaimId = battleId;
    Object.defineProperty(s, 'battleClaimUnsaved', { configurable: true, get: () => unsaved });
    Object.defineProperty(s, 'savedBattleClaimId', { configurable: true, get: () => (unsaved ? null : battleId) });
    s.flushBattleClaim = async () => {
        flushes += 1;
        if (flushFails) throw new Error('disk full');
        unsaved = false;
    };
    return {
        flushes: () => flushes,
        restore: () => {
            Reflect.deleteProperty(s, 'battleClaimUnsaved');
            Reflect.deleteProperty(s, 'savedBattleClaimId');
            Reflect.deleteProperty(s, 'flushBattleClaim');
            s._lastBattleClaimId = last;
        },
    };
}

export function createSortieResumeV65Suite(): TestSuite {
    const suite = new TestSuite('SortieResumeV65');

    suite.test('有未完成戰鬥：出戰直接進該場、不跳詢問，戰場端也接得上', () => withStorage(async (data, toasts) => {
        playTurn(setupBattle().ctrl);
        const before = data.get(BATTLE_RESUME_KEY);
        let entered: unknown = null;
        let calls = 0;
        const gate = await gateUnfinishedBattle((e) => { entered = e; calls += 1; });
        assert.equals('entered', gate);
        assert.equals(1, calls);
        assert.equals(JSON.stringify(ENTRY), JSON.stringify(entered));
        assert.equals(before, data.get(BATTLE_RESUME_KEY));
        const again = new BattleResumeRecorder(ENTRY, false);
        assert.isTrue(!!again.resuming);
        assert.isTrue(again.refusedMessage === null);
        again.settle();
        assert.equals(0, toasts.length);
    }));

    suite.test('連續 2 次開不起來：第 3 次收掉、留在大廳並提示一次', () => withStorage(async (data, toasts) => {
        playTurn(setupBattle().ctrl);
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        const third = await gateUnfinishedBattle(() => { throw new Error('不應再進戰場'); });
        assert.equals('held', third);
        assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '');
        assert.equals(1, toasts.length);
    }));

    suite.test('進場前寫入後當掉：計數不歸零，第 3 次開遊戲不再自動進場', () => withStorage(async (data, toasts) => {
        playTurn(setupBattle().ctrl);
        const id = JSON.parse(data.get(BATTLE_RESUME_KEY)!).battleId;
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.equals(`${id}|1`, data.get(`${BATTLE_RESUME_KEY}.attempt`));
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.equals(`${id}|2`, data.get(`${BATTLE_RESUME_KEY}.attempt`));
        assert.equals('held', await gateUnfinishedBattle(() => { throw new Error('第 3 次不應再進戰場'); }));
        assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '');
        assert.equals(1, toasts.length);
    }));

    suite.test('進場成功（畫面掛好）後計數歸零，之後的當掉重新計', () => withStorage(async (data) => {
        playTurn(setupBattle().ctrl);
        const enterOk = (): void => {
            const rec = new BattleResumeRecorder(ENTRY, false);
            const ctrl = new BattleController();
            ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
            ctrl.publishEnemyIntent();
            assert.isTrue(rec.ready(ctrl, 1234));
        };
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.isTrue((data.get(`${BATTLE_RESUME_KEY}.attempt`) ?? '') !== '');
        assert.equals('entered', await gateUnfinishedBattle(() => enterOk()));
        assert.equals('', data.get(`${BATTLE_RESUME_KEY}.attempt`) ?? '');
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        assert.equals('held', await gateUnfinishedBattle(() => { throw new Error('第 3 次當掉後不應再進戰場'); }));
    }));

    suite.test('補存成功：只補寫一次、照常出戰、不重複領獎（不再進戰場）', () => withStorage(async (data) => {
        playTurn(setupBattle().ctrl);
        const snap = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        const fake = fakeUnsaved(snap.battleId, false);
        try {
            let entered = 0;
            assert.equals('free', await gateUnfinishedBattle(() => { entered += 1; }));
            assert.equals(1, fake.flushes());
            assert.equals(0, entered);
            assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '');
        } finally { fake.restore(); }
    }));

    suite.test('補存失敗：留在大廳、提示一次、暫存不丟、不開新戰', () => withStorage(async (data, toasts) => {
        playTurn(setupBattle().ctrl);
        const snap = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        const fake = fakeUnsaved(snap.battleId, true);
        try {
            let entered = 0;
            assert.equals('held', await gateUnfinishedBattle(() => { entered += 1; }));
            assert.equals(1, fake.flushes());
            assert.equals(0, entered);
            assert.equals(1, toasts.length);
            assert.isTrue((data.get(BATTLE_RESUME_KEY) ?? '').length > 0);
        } finally { fake.restore(); }
    }));

    suite.test('守城戰：同樣直接接續守城那一場', () => withStorage(async () => {
        playTurn(setupBattle({ ...ENTRY, battleKind: 'siege' }).ctrl);
        let entered: unknown = null;
        assert.equals('entered', await gateUnfinishedBattle((e) => { entered = e; }));
        assert.equals('siege', (entered as { battleKind?: string }).battleKind);
    }));

    suite.test('放棄後能回大廳，之後可再出戰', () => withStorage(async () => {
        playTurn(setupBattle().ctrl);
        assert.equals('entered', await gateUnfinishedBattle(() => undefined));
        const rec = new BattleResumeRecorder(ENTRY, false);
        assert.isTrue(!!rec.resuming);
        rec.settle();
        assert.equals('free', await gateUnfinishedBattle(() => { throw new Error('不應再進戰場'); }));
        const fresh = setupBattle();
        assert.isTrue(fresh.ok);
        fresh.recorder.settle();
    }));

    return suite;
}
