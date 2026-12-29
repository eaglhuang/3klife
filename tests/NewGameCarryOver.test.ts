/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * NewGameCarryOver.test.ts — 開新局（startNewGame）與讀另一份存檔（applySnapshot）不得帶過上一局的記憶體暫存。
 * 同一局重讀（npcPlayerId 相同）保留記憶體，不在此套件的範圍。丟城「看過」紀錄隨開新局清掉（同種子 clanUuid 會撞）。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { NO_HEGEMON_NEWS } from '../assets/scripts/core/systems/HegemonNews';
import { loadSiegeLostSeen, markSiegeLostSeen, siegeLostSeenStore } from '../assets/scripts/core/world/WarShowSeen';
import { attackNoticeLines, noteSeasonAttacks, unseenAttackCount } from '../assets/scripts/core/systems/LobbyAttackAlert';
import { lordAttackNoticeSeen, lordAttackNoticeStore, markLordAttackNoticeSeen } from '../assets/scripts/core/world/LordAttackNotice';

type Loose = Record<string, any>;

/** 模擬上一局玩到一半：把每個會帶過去的暫存都塞上非預設值 */
function dirtyOldGame(session: GameSession): void {
    const raw = session as unknown as Loose;
    (raw._rumorAftermath as Map<string, unknown>).set('wei', { nationId: 'wei', season: 0, believed: true });
    raw._rumorOutcomes = [{ nationId: 'wei', believed: true, foiled: [], followup: 'lapsed' }];
    raw._pendingPartingClaims = [{ bundleId: 'old-bundle', grantKey: 'old-key', source: {} }];
    raw._tallyNotices = [{ key: 'old.notice', args: [] }];
    raw._dualCardSettlements = [{}];
    raw._tallyFoodDiscountArmed = true;
    raw._vacantLeadChecked = true;
    (raw._recallAsked as Map<string, number>).set('old-general', 0);
    raw._hallMapSavedOwners = { 'old-city': 'wei' };
    raw._hegemonNews = { rises: [{ old: true }], destroyed: [] };
    raw._cityTributeSnapshot = { season: 0, outlook: {}, line: {} };
    raw._lastLifeBondBirths = [{ old: true }];
    raw._prisonerGearNotices = [{ old: true }];
    raw._victoryEpiphanyClan = session.clanUuid;
    raw._victoryEpiphanyAskedKey = `${session.clanUuid}|0`;
    session.setStreetEnergyRuntime({ 'old-general': 3 });
}

/** 模擬舊版存檔：快照沒有 npcPlayerId（與 npcMemory） */
function oldSaveSnapshot(seed: number): any {
    const snap: any = new GameSession(seed).createSnapshot();
    delete snap.npcPlayerId;
    delete snap.npcMemory;
    return snap;
}

/** 模擬雲端／備份讀回的新物件（內容相同、參照不同） */
function cloneSnapshot(snap: any): any {
    return JSON.parse(JSON.stringify(snap));
}

/** 上一局的暫存全部應該已經不見 */
function assertCarryOverGone(session: GameSession, label: string): void {
    const raw = session as unknown as Loose;
    assert.equals(undefined, session.rumorAftermathOf('wei'), `${label}：假消息結算`);
    assert.equals(0, (raw._rumorOutcomes as unknown[]).length, `${label}：謠言結果列`);
    assert.equals(0, (raw._pendingPartingClaims as unknown[]).length, `${label}：待領離隊禮`);
    assert.equals(0, session.consumeTallyNotices().length, `${label}：虎符提示`);
    assert.equals(0, session.consumeDualCardSettlements().length, `${label}：雙卡結算`);
    assert.equals(false, session.tallyFoodDiscountArmed, `${label}：缺糧折扣`);
    assert.equals(false, raw._vacantLeadChecked, `${label}：缺主將檢查旗標`);
    assert.equals(0, (raw._recallAsked as Map<string, number>).size, `${label}：勸上陣紀錄`);
    assert.equals(JSON.stringify(NO_HEGEMON_NEWS), JSON.stringify(session.peekHegemonNews()), `${label}：天下大事`);
    assert.equals(null, session.cityTributeSnapshot, `${label}：城池上繳快照`);
    assert.equals(0, session.lastLifeBondBirths.length, `${label}：子嗣泡泡`);
    assert.equals(0, session.consumePrisonerGearNotices().length, `${label}：俘虜裝備通知`);
    assert.equals(false, session.victoryEpiphanyDue, `${label}：頓悟小卡`);
    assert.equals(null, raw._victoryEpiphanyAskedKey, `${label}：頓悟已問過的鍵`);
    assert.equals(0, Object.keys(session.streetEnergyRuntime).length, `${label}：街頭精力`);
}

export function createNewGameCarryOverSuite(): TestSuite {
    const suite = new TestSuite('NewGameCarryOver (開新局／讀另一份存檔不帶上一局暫存)');

    suite.test('開新局：上一局的暫存全部清掉', () => {
        const session = new GameSession(4);
        dirtyOldGame(session);
        session.startNewGame(4);
        assertCarryOverGone(session, '開新局');
    });

    suite.test('開新局：同種子（同 clanUuid）的頓悟與已問過鍵不可撞到新局', () => {
        const session = new GameSession(11);
        dirtyOldGame(session);
        const raw = session as unknown as Loose;
        assert.equals(session.clanUuid, raw._victoryEpiphanyClan, '前置：舊局頓悟綁在同一個 clanUuid');
        session.startNewGame(11);
        assert.equals(false, session.victoryEpiphanyDue, '同種子開新局不可把舊局頓悟露出來');
        assert.equals(null, raw._victoryEpiphanyAskedKey, '同種子開新局不可沿用已問過的季');
    });

    suite.test('讀另一份存檔（applySnapshot，npcPlayerId 不同）：上一局的暫存全部清掉', async () => {
        const session = new GameSession(4);
        dirtyOldGame(session);
        const other = new GameSession(999);
        const snapshot = { ...other.createSnapshot(), npcPlayerId: 'npc-other-save' };
        await session.applySnapshot(snapshot as any);
        assertCarryOverGone(session, '讀另一份存檔');
    });

    suite.test('CloudSaveSync 取代（直接 applySnapshot）：同樣不帶上一局', async () => {
        const session = new GameSession(5);
        dirtyOldGame(session);
        const cloud = new GameSession(6);
        await session.applySnapshot(cloud.createSnapshot() as any);
        assertCarryOverGone(session, '雲端取代');
    });

    suite.test('同一局重讀（npcPlayerId 相同）：不清記憶體（既有行為保留）', async () => {
        const session = new GameSession(7);
        dirtyOldGame(session);
        await session.applySnapshot(session.createSnapshot() as any);
        const raw = session as unknown as Loose;
        assert.equals(session.clanUuid, raw._victoryEpiphanyClan, '同一局的頓悟提議要留著');
        assert.isTrue(raw._vacantLeadChecked === true, '同一局的缺主將旗標要留著');
    });

    suite.test('舊檔（無 npcPlayerId）同一份快照重讀：同一局，保留離隊禮／缺糧折扣／缺主將旗標', async () => {
        const session = new GameSession(51);
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.applySnapshot(oldSaveSnapshot(51));
        dirtyOldGame(session);
        await session.applySnapshot(cloneSnapshot(oldSaveSnapshot(51)));
        const raw = session as unknown as Loose;
        assert.equals(1, (raw._pendingPartingClaims as unknown[]).length, '同一局重讀：待領離隊禮要留著');
        assert.isTrue(session.tallyFoodDiscountArmed, '同一局重讀：缺糧折扣要留著');
        assert.isTrue(raw._vacantLeadChecked === true, '同一局重讀：缺主將旗標要留著');
    });

    suite.test('舊檔補產 id 後重存的快照重讀：同一局，保留離隊禮／缺糧折扣／缺主將旗標', async () => {
        const session = new GameSession(52);
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.applySnapshot(oldSaveSnapshot(52));
        dirtyOldGame(session);
        const resaved = cloneSnapshot(session.createSnapshot());
        assert.isTrue(typeof resaved.npcPlayerId === 'string' && resaved.npcPlayerId.length > 0, '前置：補產後重存的快照要有 npcPlayerId');
        await session.applySnapshot(resaved);
        const raw = session as unknown as Loose;
        assert.equals(1, (raw._pendingPartingClaims as unknown[]).length, '補產後重讀：待領離隊禮要留著');
        assert.isTrue(session.tallyFoodDiscountArmed, '補產後重讀：缺糧折扣要留著');
        assert.isTrue(raw._vacantLeadChecked === true, '補產後重讀：缺主將旗標要留著');
    });

    suite.test('兩個明確不同的 npcPlayerId 才清：舊局 npc-a 讀入 npc-b', async () => {
        const session = new GameSession(55);
        await session.applySnapshot({ ...oldSaveSnapshot(55), npcPlayerId: 'npc-a' } as any);
        dirtyOldGame(session);
        await session.applySnapshot({ ...oldSaveSnapshot(55), npcPlayerId: 'npc-b' } as any);
        assertCarryOverGone(session, '明確不同的識別');
    });

    suite.test('開新局：丟城「看過」紀錄（同 clanUuid）清掉，新局同 key 是未看', () => {
        const session = new GameSession(21);
        session.startNewGame(21);
        const store = siegeLostSeenStore();
        const season = session.gameTime.totalSeasonsElapsed;
        markSiegeLostSeen(store, session.clanUuid, season, ['wei|c1|siege']);
        assert.isTrue(loadSiegeLostSeen(store, session.clanUuid, season).has('wei|c1|siege'), '前置：舊局已標記看過');
        session.startNewGame(21);
        assert.isFalse(loadSiegeLostSeen(store, session.clanUuid, session.gameTime.totalSeasonsElapsed).has('wei|c1|siege'), '同種子開新局同 key 應為未看');
    });

    suite.test('開新局：來攻紅點／提示條（只靠 clanUuid）清掉，同種子不帶到新局', () => {
        const session = new GameSession(31);
        noteSeasonAttacks(session.clanUuid, ['舊局來犯一句']);
        assert.equals(1, unseenAttackCount(session.clanUuid), '前置：舊局有來攻紅點');
        session.startNewGame(31);
        assert.equals(0, unseenAttackCount(session.clanUuid), '開新局紅點要熄');
        assert.equals(0, attackNoticeLines(session.clanUuid).length, '開新局提示條要收');
    });

    suite.test('讀別局：來攻紅點／提示條清掉', async () => {
        const session = new GameSession(32);
        const oldClan = session.clanUuid;
        noteSeasonAttacks(oldClan, ['舊局來犯一句']);
        await session.applySnapshot({ ...new GameSession(33).createSnapshot(), npcPlayerId: 'npc-other-save' } as any);
        assert.equals(0, unseenAttackCount(oldClan), '讀別局紅點要熄');
        assert.equals(0, attackNoticeLines(oldClan).length, '讀別局提示條要收');
    });

    suite.test('開新局：本季來攻提示的已跳過紀錄（同 clanUuid）清掉，新局同季會再跳', () => {
        const session = new GameSession(41);
        session.startNewGame(41);
        const store = lordAttackNoticeStore();
        const season = session.gameTime.totalSeasonsElapsed;
        markLordAttackNoticeSeen(store, session.clanUuid, season);
        assert.isTrue(lordAttackNoticeSeen(store, session.clanUuid, season), '前置：舊局已跳過');
        session.startNewGame(41);
        assert.isFalse(lordAttackNoticeSeen(store, session.clanUuid, session.gameTime.totalSeasonsElapsed), '同種子開新局同季應再跳');
    });

    suite.test('讀別局：不同 clanUuid 的來攻已跳過紀錄互不影響', async () => {
        const session = new GameSession(51);
        const store = lordAttackNoticeStore();
        const season = session.gameTime.totalSeasonsElapsed;
        markLordAttackNoticeSeen(store, 'npc-keep-me', season);
        await session.applySnapshot({ ...new GameSession(52).createSnapshot(), npcPlayerId: 'npc-other-save' } as any);
        assert.isTrue(lordAttackNoticeSeen(store, 'npc-keep-me', season), '別局的紀錄不該被清');
    });

    suite.test('runSerial：開新局與換局才遞增（每日摘要歸檔用，同一天換局也能再歸）', async () => {
        const session = new GameSession(61);
        const s0 = session.runSerial;
        session.startNewGame(61);
        const s1 = session.runSerial;
        assert.isTrue(s1 > s0, '開新局要遞增');
        await session.applySnapshot(session.createSnapshot() as any);
        assert.equals(s1, session.runSerial, '同一局重讀不遞增');
        await session.applySnapshot({ ...new GameSession(62).createSnapshot(), npcPlayerId: 'npc-other-save' } as any);
        assert.isTrue(session.runSerial > s1, '讀別局要遞增');
    });

    return suite;
}
