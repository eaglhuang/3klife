/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * FirstYearSpringStreet.test.ts — 第一年新流程的春夏：大街一開始就開放、首年目標先做得到的事
 * 走真的 services().session、大廳的首年目標掛載與開放判斷；完成條件走練習結算與打工結算台，不直接塞旗標。
 * 開關關、舊存檔逐項不變。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { LifePurse } from '../assets/scripts/core/life/work/LifePurse';
import { LifeWorkDesk } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { seasonKeyOf } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { claimYear1GoalReward } from '../assets/scripts/core/systems/Year1GoalsReward';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { firstYearOnboardingView } from '../assets/scripts/ui/core/FirstYearOnboardingCard';

export const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
export const rewardConfig = normalizeRewardConfig(readJson('reward-config'));
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

export async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally {
        configureFirstYearFlow(null);
        // 本套件會載進繁中字串表；後面的套件假設沒載入（只回翻譯鍵），離開前清掉
        (services().i18n as unknown as { cache: Map<string, unknown> }).cache.clear();
    }
}

export async function newGame(): Promise<any> {
    services().initialize();
    const session = services().session;
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    return session;
}

const street = () => require('../assets/scripts/ui/life/cocos/LifeStreetEntry').currentStreetEntryState();

/** 用大廳真正的掛載函式建首年目標控制器（畫面節點用空殼） */
export async function mountPanel(node: any = {}): Promise<any> {
    const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
    const { Node } = require('cc');
    const ran: string[] = [];
    const ctx: any = {
        node, panelT: (k: string) => k, sessionEventUnsubscribers: [] as Array<() => void>,
        mountPreviewScreenHost: async () => ({ node: new Node('Year1GoalsHost'), binder: { getNode: () => null, setTexts: () => undefined } }),
        settleYear1Goals: async () => undefined, queueYear1Toast: () => undefined,
        runCityHubAction: (a: string) => ran.push(a), showLockReason: () => undefined, openNurtureHub: () => undefined,
        year1Goals: null, year1Panel: null,
    };
    await panels.mountYear1Goals(ctx);
    ctx.sessionEventUnsubscribers.forEach((off: () => void) => off());
    return { view: () => ctx.year1Goals.getView(), goals: ctx.year1Goals, next: () => panels.runYear1GoalsNext(ctx), ran };
}

export function practice(session: any): void {
    const out = session.applyLifeSkillPractice('zhao-yun', 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 3 });
    assert.isTrue(out.ok, `練習失敗 ${out.reason}`);
}

/** 與 LifeProtoScene.workDesk 同一組接線 */
export function work(session: any): any {
    const purse = new LifePurse({ read: () => session.economySlice, commit: (n) => session.commitEconomySlice(n) });
    const desk = new LifeWorkDesk({
        purse, rng: () => 0.99, isBusy: () => false, quota: () => session.lifeWorkQuota,
        commit: (g, sk, exp, q) => session.commitLifeWork(g, sk, exp, q),
    });
    return desk.work({
        venueId: 'mkt_smithy', worker: { generalId: 'zhao-yun', personality: 'Loyal', levelOf: () => 0 },
        seasonKey: seasonKeyOf(session.gameTime.currentYear, session.gameTime.currentSeason),
    });
}

/** 推進一季並發薪（大廳換季同兩步） */
export async function nextSeason(session: any): Promise<void> {
    await session.advanceSeason();
    await session.settleSeasonPayroll(parseSeasonPayrollConfig(readJson('season-payroll.provisional'))!);
}

/** 領獎走真的 reward.claim 與隨包獎勵表（同 Year1Goals 測試的本機 API 接線） */
export function claimer(session: any): Year1GoalsController {
    const local = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    local.setWallet(new SilverRoutedWallet({ spend: async () => false, grant: async () => undefined, getBalance: () => 0 } as any, session.silverLedger));
    local.setItemAuthority(session.itemAuthority());
    local.setRewardAuthority(session.rewardAuthority());
    local.setRewardConfig(rewardConfig as any);
    // 糧草效果由 ServiceLoader 掛上；這裡照樣掛
    local.registerRewardEffect('grain', (effect: any) => {
        const { applied } = session.creditMilitaryFood(effect.amount);
        return { applied: { ...effect, amount: applied }, trace: [], undo: async () => undefined };
    });
    return new Year1GoalsController({
        session: {
            get year1Goals() { return session.year1Goals; },
            get currentYear() { return session.gameTime.currentYear; },
            markYear1GoalClaimed: (id) => session.markYear1GoalClaimed(id),
            excludeFromYearSilverIncome: (n) => session.excludeFromYearSilverIncome(n),
        },
        get table() { return session.year1GoalTable; },
        claim: (goal, kind) => claimYear1GoalReward(local.api, goal, kind),
        t: (k) => k, toast: () => undefined,
    });
}

export const done = (session: any): string => session.year1Goals.completed.join(',');

export function createFirstYearSpringStreetSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSpringStreet');

    suite.test('新流程：新存檔春季大街就開放', () => withFlag(true, async () => {
        const session = await newGame();
        assert.isFalse(session.firstBattleCleared);
        assert.equals(1, session.gameTime.currentSeason);
        assert.isTrue(street().open);
        assert.equals(null, street().lockedHintKey);
    }));

    suite.test('新流程：第一步學手藝、第二步打工，走實際結算完成並領到原額銀兩', () => withFlag(true, async () => {
        const session = await newGame();
        const panel = await mountPanel();
        assert.equals('到公會打工，或到鐵匠鋪按「免費練習」練一次', panel.view().nextActionText);
        assert.equals('street', panel.view().nextAction);
        practice(session);
        assert.equals('y1_first_talk', done(session));
        assert.equals(0, session.year1Goals.childFavorBonus);
        assert.equals(50, await claimer(session).settle());

        assert.equals('上大街走走，認識六位少年', panel.view().nextActionText);
        for (const id of firstYearFlowConfig().youthIds) await session.markGeneralFirstMet(id);
        assert.equals(40, await claimer(session).settle());

        assert.equals('這一季的正事做完了。還可以打工、練手藝，或推進一季', panel.view().nextActionText);
        assert.equals('closed', work(session).reason, '第一次發薪前店家還付不出工錢');
        assert.equals('y1_first_talk,y1_meet_youths', done(session));
        await nextSeason(session);
        assert.equals(2, session.gameTime.currentSeason);
        assert.isTrue(work(session).ok);
        assert.equals('y1_first_talk,y1_meet_youths,y1_first_affairs', done(session));
        assert.equals(100, await claimer(session).settle());

        const friendship = FriendshipService.getInstance();
        const before = friendship.exportSnapshot();
        try {
            friendship.add('zhao-yun', 20, 'test');
            session.syncYear1Goals();
            assert.equals(40, await claimer(session).settle());
        } finally { friendship.loadSnapshot(before); }

        // 夏天本季做完：前往大街（茶館聽說書），不提出征
        assert.equals('street', panel.view().nextAction);
        assert.isFalse(/出征/.test(panel.view().hintText));
        await nextSeason(session);
        assert.equals('battle', panel.view().nextAction);
        assert.isTrue(/出征/.test(panel.view().hintText), '秋季指向大廳「出征」');
        await session.recordBattle(['zhao-yun'], 'player-win', { stageId: 'yellow-turban-outskirts' });
        assert.isTrue(done(session).includes('y1_first_battle'));
        const goal = session.year1GoalTable.goals.find((g: any) => g.id === 'y1_first_battle')!;
        assert.equals('BUNDLE_Y1_GOAL_FIRST_DEFEND', goal.reward.bundleId);
        const food = session.military.food;
        await claimer(session).settle();
        assert.equals(Math.min(session.military.foodCap, food + 200), session.military.food);
        assert.isTrue(!session.inventory['item-weather-wind'], '第一年不發祈風令');
    }));

    suite.test('新流程：春夏沒有一步叫人按出征，銀兩總額與 bundle 同原表', () => withFlag(true, async () => {
        const session = await newGame();
        const base = getYear1GoalTable();
        const table = session.year1GoalTable;
        const key = (t: any) => t.goals.map((g: any) => `${g.id}:${g.reward.silver}:${g.reward.bundleId}`).sort().join('|');
        const silver = (t: any) => t.goals.reduce((sum: number, g: any) => sum + g.reward.silver, 0);
        assert.equals(silver(base), silver(table));
        for (const g of table.goals) {
            const bundle = rewardConfig.bundles.find((b: any) => b.id === g.reward.bundleId) as any;
            assert.equals(g.reward.silver, bundle.effects[0].amount, g.id);
        }
        assert.isFalse(table.goals.some((g: any) => g.trigger.type === 'spouse' || g.trigger.type === 'child-talk'), key(table));
        const { FIRST_YEAR_ZH } = require('../assets/scripts/core/systems/FirstYearGoals');
        // 只有秋季的黃巾步指向大廳「出征」
        assert.equals('year1.first.defend.sortie_v2', Object.keys(FIRST_YEAR_ZH).filter((k) => /出征/.test(FIRST_YEAR_ZH[k])).join());
    }));

    suite.test('新流程：引導卡指向出去逛逛；「前往」進大街；春季出征提示不亮', () => withFlag(true, async () => {
        const session = await newGame();
        const view = firstYearOnboardingView({ texts: { tutorialAction: '出征' }, actives: { tutorialCard: true }, enabled: {} }, (_k, f) => f);
        assert.isTrue(view.texts!.tutorialAction.includes('出去逛逛'));
        assert.isFalse(/[左右上下]/.test(view.texts!.tutorialAction), '直橫版按鈕位置不同，引導卡不寫方位');
        assert.isFalse(/出征/.test(Object.values(view.texts!).join('')));

        const entered: string[] = [];
        const { Node } = require('cc');
        const canvas = new Node('Canvas');
        const button = new Node('StreetEntryButton');
        button.getComponent = () => ({ enter: () => entered.push('street') });
        button.parent = canvas;
        canvas.children.push(button);
        const panel = await mountPanel(canvas);
        const cc = require('cc');
        const director = cc.director;
        const scheduler = director.getScheduler;
        director.getScheduler = () => ({ schedule: () => undefined, unschedule: () => undefined });
        try { panel.next(); } finally { director.getScheduler = scheduler; }
        assert.equals('street', entered.join());
        assert.equals('', panel.ran.join());

        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _lobbyEncounters: readJson('encounters').encounters.filter((e: any) => !e.extreme && e.battleKind !== 'defense'),
            _yearEndPrep: null,
            _stageSeasonSchedule: require('../assets/scripts/core/systems/StageSeasonSchedule').parseStageSeasonSchedule(readJson('stage-season-schedule')),
        });
        assert.isTrue(scene._reworkSortieBarredNow(), '春季沒有人能出戰，出征脈動不亮');
        assert.isTrue(session.isReworkSave());
    }));

    suite.test('新流程：春季招成年武將打贏一般關卡，不算守城、也不亮出征提示', () => withFlag(true, async () => {
        const session = await newGame();
        const adult = readJson('generals').find((g: any) => g.id === 'zhang-fei');
        const base = session.createSnapshot();
        await session.applySnapshot({ ...base, roster: [...base.roster, adult], leadGeneralId: 'zhang-fei' });
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.checkSortieDeployable('zhang-fei').eligible);
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _lobbyEncounters: readJson('encounters').encounters.filter((e: any) => !e.extreme && e.battleKind !== 'defense'),
            _yearEndPrep: null,
            _stageSeasonSchedule: require('../assets/scripts/core/systems/StageSeasonSchedule').parseStageSeasonSchedule(readJson('stage-season-schedule')),
        });
        assert.isTrue(scene._reworkSortieBarredNow(), '春季有人能出戰也不叫人按出征');
        await session.recordBattle(['zhang-fei'], 'player-win', { stageId: 'encounter-001' });
        session.syncYear1Goals();
        assert.isFalse(done(session).includes('y1_first_battle'));
        const snap = session.createSnapshot();
        await session.applySnapshot({ ...snap, gameTime: { ...snap.gameTime, currentSeason: 3 } });
        assert.isFalse(scene._reworkSortieBarredNow(), '秋季起照常提示');
        await session.recordBattle(['zhang-fei'], 'player-win', { stageId: 'yellow-turban-outskirts' });
        assert.isTrue(done(session).includes('y1_first_battle'));
        const story = readJson('encounters').encounters.filter((e: any) => e.firstYearStory).map((e: any) => e.id);
        assert.equals(require('../assets/scripts/core/systems/FirstYearGoals').FIRST_YEAR_STORY_STAGE_ID, story.filter((id: string) => id !== 'first-year-winter-raid').join());
    }));

    suite.test('開關關：大街照舊上鎖、目標表與文字同原表、練習打工不算目標', () => withFlag(false, async () => {
        const session = await newGame();
        assert.isFalse(street().open);
        assert.equals('first-battle', street().lockedReason);
        assert.isTrue(session.year1GoalTable === getYear1GoalTable());
        const panel = await mountPanel();
        assert.equals('year1.goal.first_battle.action', getYear1GoalTable().goals[0].actionKey);
        assert.equals('打贏第一場戰鬥（別怕，對面比你還緊張！）', panel.view().nextActionText);
        assert.equals('battle', panel.view().nextAction);
        practice(session);
        await nextSeason(session);
        assert.isTrue(work(session).ok);
        assert.equals('', done(session));
    }));

    suite.test('舊存檔在開關開時：大街與目標表不變', async () => {
        const storage = new MemoryStorageAdapter();
        await withFlag(false, async () => {
            const session = await newGame();
            session.setSaveService(new PlayerSaveService(storage));
            await session.save();
        });
        await withFlag(true, async () => {
            const session = services().session;
            session.setSaveService(new PlayerSaveService(storage));
            assert.isTrue(await session.load());
            await tick();
            assert.isFalse(session.isReworkSave());
            assert.isFalse(street().open);
            assert.isTrue(session.year1GoalTable === getYear1GoalTable());
            practice(session);
            assert.equals('', done(session));
        });
    });

    return suite;
}
