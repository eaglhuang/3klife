/**
 * FirstYearAutumnGate.test.ts — 第一年秋天要打贏黃巾才能進冬天
 * 鎖住：沒打贏每個換季入口都擋（大廳鈕、快轉、advanceSeason／advanceYear）、打贏放行、打輸不扣任何東西可重打、
 * 六少年累垮也出得了戰、舊存檔與開關關不擋。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore, SeasonGateError } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, firstYearFlowConfig, firstYearSortieFood, FIRST_YEAR_STORY_STAGE_ID as YELLOW, FIRST_YEAR_WINTER_RAID_ID as RAID } from '../assets/scripts/core/systems/FirstYearFlow';
import { fastForwardSeasons } from '../assets/scripts/core/systems/SeasonFastForward';
import { createSortieState } from '../assets/scripts/core/systems/SortieDeploy';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';

// 用 require：靜態匯入會把整個大廳拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: new () => unknown };

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const stages = (): EncounterConfig[] => (readJson('encounters').encounters as EncounterConfig[]).filter((e) => !e.extreme && e.battleKind !== 'defense');

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally { configureFirstYearFlow(null); }
}

async function newGame(storage = new MemoryStorageAdapter()) {
    services().initialize();
    const session = services().session;
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(storage));
    session.setAutoSave(false);
    session.setStoryStage(null);
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    return session;
}

type Session = Awaited<ReturnType<typeof newGame>>;

async function at(session: Session, year: number, season: number, patch: Record<string, unknown> = {}): Promise<void> {
    const base = session.createSnapshot();
    await session.applySnapshot({ ...base, ...patch, gameTime: { ...base.gameTime, currentYear: year, currentSeason: season } } as typeof base);
}

/** 真大廳方法；彈窗以「節點上已有同名窗」攔下，只記窗名 */
function lobbyScene(): { scene: any; modals: string[] } {
    const modals: string[] = [];
    const scene = Object.create(LobbyScene.prototype);
    Object.defineProperty(scene, 'node', { value: { isValid: true, getChildByName: (name: string) => { modals.push(name); return { isValid: true }; } } });
    Object.assign(scene, {
        _lobbyEncounters: stages(), _stageSeasonSchedule: null, _yearEndPrep: null, _defenseEncounters: [],
        _advancingSeason: false, _fastForwarding: false,
        _epiphanyPending: () => false,
    });
    return { scene, modals };
}

const stage = (id: string): EncounterConfig => stages().find((e) => e.id === id)!;

async function rejectsGate(run: () => Promise<unknown>): Promise<string> {
    try { await run(); } catch (error) {
        assert.isTrue(error instanceof SeasonGateError, String(error));
        return (error as SeasonGateError).stageId;
    }
    throw new Error('應該被擋下');
}

export function createFirstYearAutumnGateSuite(): TestSuite {
    const suite = new TestSuite('FirstYearAutumnGate');

    suite.test('秋天沒打贏：換季鈕、快轉只跳提示，advanceSeason／advanceYear 丟錯，狀態不動', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 3);
        const before = JSON.stringify(session.createSnapshot().gameTime);
        const { scene, modals } = lobbyScene();
        scene._blockedByAcademy = () => false;
        await scene._onClickAdvanceSeason();
        await scene._onClickFastForward();
        assert.equals('ConfirmModal:story.season-gate,ConfirmModal:story.season-gate', modals.join());
        assert.equals(YELLOW, await rejectsGate(() => session.advanceSeason()));
        assert.equals(YELLOW, await rejectsGate(() => session.advanceYear()));
        assert.equals(before, JSON.stringify(session.createSnapshot().gameTime));
        // 「前往」開打的就是這一關
        assert.equals(YELLOW, scene._currentEncounter().id);
    }));

    suite.test('春夏不擋；快轉從夏天走到秋天停住', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 2);
        assert.isTrue(session.seasonGateStageId() === null);
        const result = await fastForwardSeasons(async () => {
            await session.advanceSeason();
            return { unveilings: [], agingEvents: [] };
        }, () => false, 8, () => session.seasonGateStageId() !== null);
        assert.equals(1, result.seasons);
        assert.equals(3, session.gameTime.currentSeason);
    }));

    suite.test('打輸不扣兵源、糧草、民心、精力，可馬上重打；打贏放行進冬天，冬天改擋夜襲', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 3);
        session.setStoryStage(stage(YELLOW));
        const state = (): string => JSON.stringify([
            session.military, session.cityMorale,
            session.roster.map((g) => [g.id, g.status, (g as any).vitality, (g as any).captivity ?? null, (g as any).maxLifespan ?? null]),
        ]);
        const before = state();
        for (const result of ['enemy-win', 'draw'] as const) {
            assert.isTrue(session.isFreeRetryStoryLoss(YELLOW, result));
            const lost = await session.recordBattle(['zhao-yun'], result, {
                stageId: YELLOW,
                sortie: { lostTroops: 120, foodSpent: 30 },
                vitalityAfterBattle: { 'zhao-yun': 10, 'zhang-fei': 5 },
                hpRatioAfterBattle: { 'zhao-yun': 0 },
                duelOutcomes: [{ winner: 'enemy', loser: 'player', loserGeneralId: 'zhao-yun', killed: true } as any],
            });
            // 平手照舊有少量戰利糧（進帳不算扣）
            const food = session.military.food;
            assert.isTrue(food >= JSON.parse(before)[0].food);
            (session as any)._military = { ...session.military, food: JSON.parse(before)[0].food };
            assert.equals(before, state());
            assert.equals(0, lost.aftermath?.morale ?? 0);
            assert.equals(0, lost.aftermath?.lostTroops ?? 0);
            assert.equals(YELLOW, session.seasonGateStageId());
        }
        await session.recordBattle(['zhao-yun'], 'player-win', { stageId: YELLOW });
        assert.isTrue(session.seasonGateStageId() === null);
        await session.advanceSeason();
        assert.equals(4, session.gameTime.currentSeason);
        assert.equals(RAID, await rejectsGate(() => session.advanceSeason()));
    }));

    suite.test('六少年精力歸零仍出得了戰；糧草與兵源歸零也有保底；讀檔後照樣擋', () => withFlag(true, async () => {
        const storage = new MemoryStorageAdapter();
        let session = await newGame(storage);
        await at(session, 1, 3);
        (session as any)._roster.replaceAll(session.roster.map((g) => ({ ...g, vitality: 0 })));
        (session as any)._military = { ...session.military, food: 0, cityTroops: 0 };
        await session.save();
        session = await newGame(storage);
        await session.load();
        assert.equals(YELLOW, session.seasonGateStageId());
        session.setStoryStage(stage(YELLOW));
        const { youthIds } = firstYearFlowConfig();
        assert.isTrue(youthIds.every((id) => session.checkSortieDeployable(id).eligible));
        const lead = session.resolveLeadGeneralId('');
        const input = session.getSortieInput(lead)!;
        assert.isTrue(!!input, '出征帳本開得出來');
        assert.equals(40, firstYearSortieFood(input.food, stage(YELLOW) as any, true));
        assert.isTrue(createSortieState(input).poolMax > 0);
    }));

    suite.test('沒有任何人能上陣（全陣亡）：不擋換季，免得卡死', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 3);
        (session as any)._roster.replaceAll(session.roster.map((g) => ({ ...g, status: 'dead' })));
        assert.isTrue(session.seasonGateStageId() === null);
    }));

    suite.test('開關關與舊存檔：秋天照常換季、敗北照扣', async () => {
        await withFlag(false, async () => {
            const session = await newGame();
            await at(session, 1, 3);
            assert.isTrue(session.seasonGateStageId() === null);
            assert.isFalse(session.isFreeRetryStoryLoss(YELLOW, 'enemy-win'));
            const lost = await session.recordBattle([session.roster[0].id], 'enemy-win', { stageId: YELLOW });
            assert.isTrue(lost.aftermath!.morale < 0);
            await session.advanceSeason();
            assert.equals(4, session.gameTime.currentSeason);
        });
        const old = await withFlag(false, () => newGame());
        await withFlag(true, async () => {
            await at(old, 1, 3);
            assert.isFalse(old.isReworkSave());
            assert.isTrue(old.seasonGateStageId() === null);
            await old.advanceSeason();
            assert.equals(4, old.gameTime.currentSeason);
        });
    });

    return suite;
}
