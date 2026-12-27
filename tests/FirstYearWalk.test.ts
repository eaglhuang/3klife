/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * FirstYearWalk.test.ts — 第一年新流程的首年目標整年走一遍（定案版）
 * 每一步走 GameSession 的真實完成路徑；開關關同樣的動作一步都不算。
 */
import { assert, TestSuite } from './TestRunner';
import { claimer, done, newGame, nextSeason, practice, readJson, withFlag, work } from './FirstYearSpringStreet.test';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';
import { buildYear1GoalsView, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { seasonKeyOf } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { GUILD_VENUE_ID } from '../assets/scripts/core/life/work/GuildErrand';

const STORY = 'yellow-turban-outskirts';
const RAID = 'first-year-winter-raid';
const ALL = 'y1_first_talk,y1_meet_youths,y1_first_affairs,y1_first_friend,y1_first_battle,y1_first_recruit,y1_winter_raid,y1_top3_sprint';

async function withFriendship<T>(run: () => Promise<T>): Promise<T> {
    const friendship = FriendshipService.getInstance();
    const before = friendship.exportSnapshot();
    try { return await run(); } finally { friendship.loadSnapshot(before); }
}

/** 偶遇結算（生活圈真實的好感入口） */
const befriend = (session: any, amount: number) => session.settleLifeEncounter(
    { generalId: 'guo-jia', effect: { friendship: amount } },
    { silverBalance: async () => 0, payOutSilver: async () => false, payInSilver: async () => undefined },
);

const pull = (session: any, id: string) => session.enrollGenerals(
    [readJson('generals').find((g: any) => g.id === id)], { rebirthOnDuplicate: true, fromGacha: true });

const enroll = (session: any, childId: string) =>
    session.setAcademyRecord({ committed: { childId, graduated: false, currentTurn: 0 } });

/** 春到冬，回傳存檔後的 session；不含入學 */
async function walkYearOne(): Promise<any> {
    const session = await newGame();
    practice(session);
    for (const id of firstYearFlowConfig().youthIds.slice(0, 5)) await session.markGeneralFirstMet(id);
    assert.equals('y1_first_talk', done(session), '只認識五位還不算');
    await session.markGeneralFirstMet(firstYearFlowConfig().youthIds[5]);
    await nextSeason(session);
    assert.isTrue(work(session).ok);
    await befriend(session, 19);
    session.syncYear1Goals();
    assert.isFalse(done(session).includes('y1_first_friend'), '19 還不是熟人');
    await befriend(session, 1);
    // 不經大廳對帳直接換季：換季前要補判到
    await nextSeason(session);
    assert.isTrue(done(session).includes('y1_first_friend'));
    pull(session, 'zhang-fei');
    assert.isFalse(done(session).includes('y1_first_recruit'), '黃巾前抽卡不算名帖');
    await session.recordBattle(['zhao-yun'], 'enemy-win', { stageId: STORY });
    await session.recordBattle(['zhao-yun'], 'player-win', { stageId: STORY });
    pull(session, 'guan-yu');
    assert.isFalse(done(session).includes('y1_first_recruit'), '一般抽卡不算名帖');
    assert.equals(10, session.pendingAmiLetters()?.length);
    assert.isFalse(done(session).includes('y1_first_recruit'), '名帖沒收下不算');
    await session.finishAmiLetters();
    assert.isTrue(done(session).includes('y1_first_recruit'));
    await nextSeason(session);
    assert.equals(4, session.gameTime.currentSeason);
    await session.recordBattle(['zhao-yun'], 'enemy-win', { stageId: RAID });
    assert.isFalse(done(session).includes('y1_winter_raid'));
    await session.recordBattle(['zhao-yun'], 'player-win', { stageId: RAID });
    session.recordYear1Sprint(1, 9);
    return session;
}

export function createFirstYearWalkSuite(): TestSuite {
    const suite = new TestSuite('FirstYearWalk');

    suite.test('新流程：八步走完第一年、第二年春入學，銀兩合計同原表且不重複領', () => withFlag(true, () => withFriendship(async () => {
        const session = await walkYearOne();
        assert.equals(ALL, done(session));
        assert.equals('', session.year1Goals.titles.join(), '名次第九不給金榜稱號');
        assert.equals(620, await claimer(session).settle());

        await nextSeason(session);
        assert.equals(2, session.gameTime.currentYear);
        const view = () => buildYear1GoalsView(session.year1GoalTable, session.year1Goals, session.gameTime.currentYear);
        assert.isTrue(view().visible);
        assert.equals('y1_enroll_academy', view().next?.id);
        enroll(session, 'zhang-fei');
        assert.isFalse(done(session).includes('y1_enroll_academy'), '不是六少年入學不算');
        enroll(session, 'guo-jia');
        assert.isTrue(done(session).includes('y1_enroll_academy'));
        assert.isFalse(view().visible);
        assert.equals(30, await claimer(session).settle());
        session.setAcademyRecord(null);

        const storage = new MemoryStorageAdapter();
        session.setSaveService(new PlayerSaveService(storage));
        await session.save();
        assert.isTrue(await session.load());
        assert.equals(`${ALL},y1_enroll_academy`, done(session));
        assert.equals(9, session.year1Goals.claimed.length);
        session.syncYear1Goals();
        assert.equals(0, await claimer(session).settle());
    })));

    suite.test('新流程：秋冬以前名帖與夜襲不給前往鈕；沒做的步驟到第二年不再能補', () => withFlag(true, async () => {
        const session = await newGame();
        const actionOf = (id: string) => session.year1GoalTable.goals.find((g: any) => g.id === id).nextAction;
        assert.equals(undefined, actionOf('y1_first_recruit'));
        assert.equals(undefined, actionOf('y1_winter_raid'));
        const snap = session.createSnapshot();
        await session.applySnapshot({ ...snap, gameTime: { ...snap.gameTime, currentYear: 2 } });
        practice(session);
        assert.equals('', done(session));
    }));

    suite.test('夏天練成一次才算（不看等級、失手不算）；熟人沒交到照樣進秋天，黃巾步指向出征', () => withFlag(true, () => withFriendship(async () => {
        const session = await newGame();
        practice(session);
        assert.isFalse(done(session).includes('y1_first_affairs'), '春天練的不算夏天那步');
        await nextSeason(session);
        session.applyLifeSkillPractice('zhao-yun', 'smithing', { game: 'smithing', outcome: 'fail', bonusRatio: 0, exp: 1 });
        assert.isFalse(done(session).includes('y1_first_affairs'), '失手不算練成');
        practice(session);
        assert.isTrue(done(session).includes('y1_first_affairs'));
        await nextSeason(session);
        assert.equals(3, session.gameTime.currentSeason);
        assert.isFalse(done(session).includes('y1_first_friend'));
        const battle = session.year1GoalTable.goals.find((g: any) => g.id === 'y1_first_battle');
        assert.equals('year1.first.defend.sortie_v2', battle.actionKey);
        assert.equals('battle', battle.nextAction);
    })));

    suite.test('行會雜差：春天算找到活路、夏天算練成，只認當季，獎勵不重領', () => withFlag(true, async () => {
        const session = await newGame();
        const errand = () => {
            const t = session.gameTime;
            session.commitLifeWork('zhao-yun', 'smithing', 1, { season: seasonKeyOf(t.currentYear, t.currentSeason), counts: { [GUILD_VENUE_ID]: 1 } });
        };
        errand();
        assert.equals('y1_first_talk', done(session), '春天雜差不提早勾掉夏天那步');
        await nextSeason(session);
        session.syncYear1Goals();
        assert.equals('y1_first_talk', done(session), '上一季的雜差不算');
        errand();
        assert.equals('y1_first_talk,y1_first_affairs', done(session));
        assert.equals(150, await claimer(session).settle());
        errand();
        session.syncYear1Goals();
        assert.equals(0, await claimer(session).settle());
    }));

    suite.test('歲末守城：新流程第一年不打，第二年與開關關照舊', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        scene._defenseEncounters = [{}];
        const due = async (year: number) => {
            const session = services().session as any;
            const snap = session.createSnapshot();
            await session.applySnapshot({ ...snap, gameTime: { ...snap.gameTime, currentYear: year, currentSeason: 4 } });
            return scene._isYearEndDefenseDue();
        };
        await withFlag(true, async () => {
            await newGame();
            assert.isFalse(await due(1));
            assert.isTrue(await due(2));
        });
        await withFlag(false, async () => {
            await newGame();
            assert.isTrue(await due(1));
        });
    });

    suite.test('開關關：同樣的動作一步都不算，目標表就是原表', () => withFlag(false, () => withFriendship(async () => {
        const session = await newGame();
        for (const id of firstYearFlowConfig().youthIds) await session.markGeneralFirstMet(id);
        await befriend(session, 30);
        await session.recordBattle(['zhao-yun'], 'enemy-win', { stageId: RAID });
        enroll(session, 'guo-jia');
        session.setAcademyRecord(null);
        session.syncYear1Goals();
        assert.equals('', done(session));
        assert.isTrue(session.year1GoalTable === getYear1GoalTable());
        assert.equals(650, getYear1GoalTable().totalSilver);
    })));

    return suite;
}
