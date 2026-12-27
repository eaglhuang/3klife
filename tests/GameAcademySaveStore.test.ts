/**
 * GameAcademySaveStore — 學府修業存檔、外界時間凍結與舊存檔相容（PROG-2-9189）
 *
 * Unity 對照：EditMode Test 驗證存檔往返與狀態機規則。
 */
import { assert, TestSuite } from './TestRunner';
import { AcademyFrozenError, GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GameAcademySaveStore, isAcademyRecordActive, normalizeAcademyRecord, normalizeAcademySnapshotP2, capAcademySnapshotGrowth, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { AcademyAntiSLManager, AcademyStorageError } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { isOnboardingFinished, pickOnboardingHint, skipOnboarding } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import aptitudeJson from '../assets/resources/data/academy-aptitude.json';
import { isAcademyAptitudeEnabled } from '../assets/scripts/core/systems/nurture/AcademyAptitude';
import { previewAcademyTrain } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { attachLegacySupport } from '../assets/scripts/core/systems/GenerationalLegacy';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const CHILD = { id: 'child-a', name: '少主', age: 16, str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig;

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

function freshSnapshot() {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan-local', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
}

export function createGameAcademySaveStoreSuite(): TestSuite {
    const suite = new TestSuite('GameAcademySaveStore (學府存檔與時間凍結 PROG-2-9189)');

    suite.test('begin 寫入：紀錄進 session、時鐘凍結點取入學當下；之後的寫入沿用凍結點', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        const manager = new AcademyAntiSLManager(new GameAcademySaveStore(session), YINGCHUAN_GIMMICK);
        const clockAtEnroll = session.gameTime.totalSeasonsElapsed;
        manager.begin(freshSnapshot());
        assert.isTrue(session.isAcademyActive);
        assert.equals(clockAtEnroll, session.academyRecord!.frozenGameTime.totalSeasonsElapsed);
        manager.commit({ actionType: 'REST' });
        manager.acknowledge();
        assert.equals(clockAtEnroll, session.academyRecord!.frozenGameTime.totalSeasonsElapsed);
        assert.equals(2, session.academyRecord!.committed.currentTurn);
    });

    suite.test('修業中 advanceSeason 丟 AcademyFrozenError，時鐘不動；結業後恢復推進', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        new AcademyAntiSLManager(store, YINGCHUAN_GIMMICK).begin(freshSnapshot());
        const before = session.gameTime.totalSeasonsElapsed;
        let frozen = false;
        try { await session.advanceSeason(); } catch (e) { frozen = e instanceof AcademyFrozenError; }
        assert.isTrue(frozen, '修業中不得推進季度');
        assert.equals(before, session.gameTime.totalSeasonsElapsed);
        const record = session.academyRecord!;
        record.committed.graduated = true;
        store.restore(record);
        assert.isFalse(session.isAcademyActive);
        await session.advanceSeason();
        assert.equals(before + 1, session.gameTime.totalSeasonsElapsed);
    });

    suite.test('存檔往返：進行中的紀錄還原，且讀檔後時鐘仍是入學當下', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        const manager = new AcademyAntiSLManager(new GameAcademySaveStore(first), YINGCHUAN_GIMMICK);
        manager.begin(freshSnapshot());
        manager.commit({ actionType: 'REST' });
        manager.acknowledge();
        const frozen = first.gameTime.totalSeasonsElapsed;
        await first.save();
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.isTrue(second.isAcademyActive);
        assert.equals(2, second.academyRecord!.committed.currentTurn, '回到同一回合');
        assert.equals(frozen, second.gameTime.totalSeasonsElapsed);
    });

    suite.test('舊存檔沒有 academy 欄位也能讀，且不是修業中', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await first.save();
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.isFalse(second.isAcademyActive);
        assert.equals(null, second.academyRecord);
    });

    suite.test('寫入失敗（壞快照）丟 AcademyStorageError，原紀錄不變；restore 可還原', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        const manager = new AcademyAntiSLManager(store, YINGCHUAN_GIMMICK);
        manager.begin(freshSnapshot());
        const prev = store.read()!;
        let threw = false;
        try { manager.begin({ nope: true } as never); } catch (e) { threw = e instanceof AcademyStorageError; }
        assert.isTrue(threw);
        assert.equals(prev.committed.currentTurn, store.read()!.committed.currentTurn);
        manager.commit({ actionType: 'REST' });
        assert.equals(2, store.read()!.committed.currentTurn);
        store.restore(prev);
        assert.equals(1, store.read()!.committed.currentTurn);
        store.restore(null);
        assert.equals(null, store.read());
    });

    suite.test('recover：未確認的紀錄接續同一回合並累計中斷次數', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        const manager = new AcademyAntiSLManager(store, YINGCHUAN_GIMMICK);
        manager.begin(freshSnapshot());
        manager.commit({ actionType: 'REST' });
        const result = manager.recover();
        assert.isTrue(result!.recovered);
        assert.equals(2, result!.snapshot.currentTurn);
        assert.equals(1, result!.snapshot.sessionCrashCounter);
    });

    suite.test('normalizeAcademyRecord：壞資料回 null；缺 frozenGameTime 用後備時鐘；沒有後備也沒有就丟棄', () => {
        const time = makeSession(new MemoryStorageAdapter()).gameTime;
        assert.equals(null, normalizeAcademyRecord(undefined, time));
        assert.equals(null, normalizeAcademyRecord({ committed: { bad: 1 } }, time));
        const raw = { committed: freshSnapshot(), before: null, action: null, acknowledged: true };
        const ok = normalizeAcademyRecord(raw, time) as PersistedAcademyRecord;
        assert.equals(time.totalSeasonsElapsed, ok.frozenGameTime.totalSeasonsElapsed);
        assert.isTrue(isAcademyRecordActive(ok));
        assert.equals(null, normalizeAcademyRecord(raw, undefined));
    });

    suite.test('引導 onboardingDone：寫入後存檔再讀檔，狀態一致', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        new GameAcademySaveStore(first).write({ committed: freshSnapshot(), before: null, action: null, acknowledged: true, onboardingDone: ['train', 'rest'] });
        await first.save();
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.equals(JSON.stringify(['train', 'rest']), JSON.stringify(new GameAcademySaveStore(second).read()!.onboardingDone));
    });

    suite.test('引導 onboardingDone：舊存檔缺欄位讀取時一律當已完成，不再出現提示', () => {
        const time = makeSession(new MemoryStorageAdapter()).gameTime;
        const raw = { committed: freshSnapshot(), before: null, action: null, acknowledged: true };
        const ok = normalizeAcademyRecord(raw, time) as PersistedAcademyRecord;
        assert.equals(JSON.stringify(skipOnboarding()), JSON.stringify(ok.onboardingDone), '缺欄位補成全部已完成');
        assert.isTrue(isOnboardingFinished(ok.onboardingDone));
        assert.equals(null, pickOnboardingHint({ turn: 1, onboardingDone: ok.onboardingDone, snapshot: { energy: 1, maxEnergy: 10 } }));
    });

    suite.test('peek 不拷貝、read 深拷貝；AntiSL 走 peek 後行為與存檔內容不變', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        const manager = new AcademyAntiSLManager(store, YINGCHUAN_GIMMICK);
        manager.begin(freshSnapshot());
        assert.isTrue(store.peek() === session.getAcademyRecord(), 'peek 回傳同一份參照');
        const copy = store.read()!;
        assert.isTrue(copy !== session.getAcademyRecord() && copy.committed !== session.getAcademyRecord()!.committed, 'read 是深拷貝');
        manager.commit({ actionType: 'REST' });
        const rec = session.academyRecord!;
        assert.equals(2, rec.committed.currentTurn);
        assert.equals(1, rec.before!.currentTurn);
        assert.isTrue(rec.before !== rec.committed, 'before 與 committed 不共用物件');
        const r = manager.recover()!;
        assert.isTrue(r.snapshot !== session.getAcademyRecord()!.committed, 'recover 回傳的快照是複本');
    });

    suite.test('存檔上限裁切：原地一趟完成，保護紀錄保留、順序不變、剔最舊一般紀錄', () => {
        const snap = freshSnapshot();
        const mk = (i: number, kind: string) => ({ turn: i, title: `t${i}`, kind, description: 'd' } as never);
        snap.chronicles = [mk(1, 'GRADUATION'), ...Array.from({ length: 205 }, (_, i) => mk(i + 2, 'TRAIN_OK'))];
        const arr = snap.chronicles;
        capAcademySnapshotGrowth(snap);
        assert.isTrue(snap.chronicles === arr, '原地修改');
        assert.equals(200, snap.chronicles.length);
        assert.equals('GRADUATION', (snap.chronicles[0] as { kind?: string }).kind);
        assert.equals(8, snap.chronicles[1].turn);
        // 全是保護類別且超量：剔最舊的
        const all = freshSnapshot();
        all.chronicles = Array.from({ length: 203 }, (_, i) => mk(i + 1, 'GRADUATION'));
        capAcademySnapshotGrowth(all);
        assert.equals(200, all.chronicles.length);
        assert.equals(4, all.chronicles[0].turn);
    });

    suite.test('舊檔沒有 aptitudeEnabled：讀入補 false；新入學快照記下當時旗標；旗標之後開啟不影響舊局', () => {
        const old = JSON.parse(JSON.stringify(freshSnapshot())) as Record<string, unknown>;
        delete old.aptitudeEnabled;
        old.aptitude = { int: 'S' };
        const loaded = normalizeAcademySnapshotP2(old as unknown as AcademyStateSnapshot);
        assert.equals(false, loaded.aptitudeEnabled);
        // 新入學快照記下「當時」的旗標（目前設定值）
        assert.equals(isAcademyAptitudeEnabled(), freshSnapshot().aptitudeEnabled);
        const rules = aptitudeJson as unknown as { enabled?: boolean };
        const prev = rules.enabled;
        rules.enabled = true;
        try {
            const none = { ...loaded, aptitude: undefined };
            assert.equals(previewAcademyTrain(none, 'int', 100).gain, previewAcademyTrain(loaded, 'int', 100).gain);
            const newGame = freshSnapshot();
            assert.equals(true, newGame.aptitudeEnabled);
            const s = { ...newGame, aptitude: { int: 'S' as const } };
            assert.isTrue(previewAcademyTrain(s, 'int', 100).gain >= previewAcademyTrain({ ...s, aptitude: undefined }, 'int', 100).gain);
        } finally { rules.enabled = prev; }
    });

    suite.test('先祖傳承掛載改淺拷貝：輸入快照不被改動、結果掛上 legacySupport', () => {
        const base = freshSnapshot();
        const before = JSON.stringify(base);
        const out = attachLegacySupport(base, [{ statBonusPct: { str: 10 }, inherentTraitId: 'T1' } as never]);
        assert.equals(before, JSON.stringify(base));
        assert.equals(10, out.legacySupport!.statBonusPct.str);
        assert.equals('T1', out.legacySupport!.traitSeeds.join(','));
        assert.isTrue(out.legacySupport !== base.legacySupport);
    });

    suite.test('引導 onboardingDone：跳過引導的狀態存檔再讀檔仍是跳過，之後不再出現', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        new GameAcademySaveStore(first).write({ committed: freshSnapshot(), before: null, action: null, acknowledged: true, onboardingDone: skipOnboarding() });
        await first.save();
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        const done = new GameAcademySaveStore(second).read()!.onboardingDone;
        assert.equals(JSON.stringify(skipOnboarding()), JSON.stringify(done), '跳過狀態原樣存回');
        assert.isTrue(isOnboardingFinished(done));
        assert.equals(null, pickOnboardingHint({ turn: 1, onboardingDone: done, snapshot: { energy: 1, maxEnergy: 10 } }));
    });

    suite.test('引導 onboardingDone：後續寫入未帶欄位時沿用既有狀態（跳過不會被覆蓋回未完成）', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        store.write({ committed: freshSnapshot(), before: null, action: null, acknowledged: true, onboardingDone: ['train'] });
        store.write({ committed: freshSnapshot(), before: null, action: null, acknowledged: true });
        assert.equals(JSON.stringify(['train']), JSON.stringify(store.read()!.onboardingDone));
    });

    suite.test('讀檔清洗成就計數清單：校訓、詞條、食堂季只留字串並去重，非陣列丟成空', () => {
        const snap = normalizeAcademySnapshotP2({
            ...freshSnapshot(), termThemeIds: ['a', 'a', 3, null, 'b'], affixIdsSeen: 'oops', canteenSeasonsEaten: ['x', 'x'],
        } as unknown as ReturnType<typeof freshSnapshot>);
        assert.equals('a,b', (snap.termThemeIds ?? []).join(','));
        assert.equals(0, (snap.affixIdsSeen ?? ['?']).length);
        assert.equals('x', (snap.canteenSeasonsEaten ?? []).join(','));
    });

    return suite;
}
