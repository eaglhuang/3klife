/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * FirstYearNoDefense — 第一年改造的第一年不打年終守城；開關關、舊檔、第二年起照舊。
 * 真 GameSession＋LobbyScene 的換季／快進入口（只攔畫面呼叫）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { configureFirstYearFlow, FIRST_YEAR_ENTRUST_STORY } from '../assets/scripts/core/systems/FirstYearFlow';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { assert, TestSuite } from './TestRunner';

const generals = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];

async function withGame(flag: boolean, run: (session: any) => Promise<void>): Promise<void> {
    const holder = ServiceLoader as unknown as { instance: ServiceLoader | null };
    const previous = holder.instance;
    holder.instance = null;
    BloodlineGraph.getInstance().clear();
    configureFirstYearFlow({ firstYearRework: flag });
    try {
        const s = services();
        s.useEphemeralStorage();
        s.initialize();
        await s.session.startNewGameWithStarters(5, generals, { beautyGeneralId: 'diao-chan' });
        await run(s.session);
    } finally {
        configureFirstYearFlow(null);
        holder.instance = previous;
        BloodlineGraph.getInstance().clear();
    }
}

/** 大廳換季／快進按下去走到哪：'ask'＝跳無人留守、'defense'＝進守城準備、'passed'＝守城關卡放行去結算 */
async function press(entry: '_onClickAdvanceSeason' | '_onClickFastForward', undefended = false): Promise<string> {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const scene = Object.create(LobbyScene.prototype);
    let where = '';
    Object.assign(scene, {
        _advancingSeason: false, _fastForwarding: false, _defenseEncounters: [{ id: 'defense-tier-1' }],
        _epiphanyPending: () => false, _blockedByAcademy: () => false,
        _refreshDomestic: () => {}, _seasonWrap: { enabled: true, show: () => {} }, _eventModals: { story: () => {}, whenIdle: async () => {} },
        _refreshLobbyHallTopbar: () => {}, _refreshHallBoard: () => {}, _openSeasonChronicle: () => {}, _syncSeasonEventPopup: () => {}, _syncLineagePopup: () => {}, _openYearEndCeremony: () => false,
        _askUndefendedYearEnd: () => { if (undefended) where = 'ask'; return undefended; },
        _startYearEndDefense: async () => { where = 'defense'; },
        // 走到結算＝守城關卡已放行；結算本身另用真 advanceSeason 驗，這裡丟錯讓入口收工
        _advanceSeasonWithSalaries: async () => { where = 'passed'; throw new Error('stop-after-gate'); },
    });
    // 歲末盤點卡與認識六少年要真節點，另由 FirstYearMoments、FirstYearMeet 測；這裡只驗守城關卡
    const moments = require('../assets/scripts/ui/scenes/lobby/FirstYearMomentsFlow');
    const cardDue = moments.firstYearYearEndCardDue;
    moments.firstYearYearEndCardDue = () => false;
    const meets = require('../assets/scripts/ui/coreux/FirstYearMeetPage');
    const playMeets = meets.playYouthMeetsBeforeSummer;
    meets.playYouthMeetsBeforeSummer = async () => undefined;
    try { await scene[entry](); } catch (error) {
        if ((error as Error).message !== 'stop-after-gate') throw error;
    } finally { moments.firstYearYearEndCardDue = cardDue; meets.playYouthMeetsBeforeSummer = playMeets; }
    return where;
}

function same(slot: { year: number; season: number }, time: { currentYear: number; currentSeason: number }): void {
    assert.equals(slot.year, time.currentYear);
    assert.equals(slot.season, time.currentSeason);
}

const ENTRIES = ['_onClickAdvanceSeason', '_onClickFastForward'] as const;

export function createFirstYearNoDefenseSuite(): TestSuite {
    const suite = new TestSuite('FirstYearNoDefense');

    suite.test('開關開＋新流程：第一年四季走完換到第二年，不守城、不扣民心；第二年冬照常守', () => withGame(true, async (session) => {
        assert.isTrue(session.isCivilianYear());
        for (let season = 1; season <= 4; season++) {
            assert.equals(season, session.gameTime.currentSeason);
            assert.isFalse(session.isYearEndDefenseDue());
            // 秋天黃巾、冬夜襲打贏才往下走（擋下的情形見 FirstYearAutumnGate／FirstYearWinterRaid）
            if (season === 3) await session.recordBattle(['zhao-yun'], 'player-win', { stageId: 'yellow-turban-outskirts' });
            if (season === 4) await session.recordBattle(['zhao-yun'], 'player-win', { stageId: 'first-year-winter-raid' });
            for (const entry of ENTRIES) assert.equals('passed', await press(entry, true), `${entry} 第 ${season} 季`);
            if (season === 4) {
                // 歲末託付的掛點走得到，且這時沒有守城擋著
                same(FIRST_YEAR_ENTRUST_STORY, session.gameTime);
                assert.equals(0, session.getDeployableGenerals().length, '前提：首年沒人能出戰');
                const morale = session.cityMorale;
                assert.isTrue(session.forfeitUndefendedYearEnd() === null);
                assert.equals(morale, session.cityMorale);
            }
            await session.advanceSeason(season * 1000);
        }
        assert.equals(2, session.gameTime.currentYear);
        assert.equals(1, session.gameTime.currentSeason);
        assert.equals(0, session.yearEndDefenseYear);
        assert.isTrue(session.createSnapshot().resources?.yearEndDefenseResult === undefined, '首年不該有守城結果');
        for (let season = 1; season < 4; season++) await session.advanceSeason(10_000 + season);
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isYearEndDefenseDue());
        for (const entry of ENTRIES) {
            assert.equals('ask', await press(entry, true));
            assert.equals('defense', await press(entry));
        }
        assert.isTrue(session.forfeitUndefendedYearEnd() !== null);
    }));

    suite.test('開關關：第一年冬照舊守城', () => withGame(false, async (session) => {
        for (let season = 1; season < 4; season++) await session.advanceSeason(season * 1000);
        assert.equals(1, session.gameTime.currentYear);
        assert.isTrue(session.isYearEndDefenseDue());
        for (const entry of ENTRIES) assert.equals('defense', await press(entry));
    }));

    suite.test('開關開但舊流程存檔：第一年冬照舊守城', () => withGame(false, async (session) => {
        for (let season = 1; season < 4; season++) await session.advanceSeason(season * 1000);
        configureFirstYearFlow({ firstYearRework: true });
        assert.isFalse(session.isReworkSave());
        assert.isTrue(session.isYearEndDefenseDue());
        assert.equals('defense', await press('_onClickAdvanceSeason'));
    }));

    return suite;
}
