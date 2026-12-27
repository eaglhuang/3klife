/**
 * FirstYearAutoBattleSim — 黃巾關委任代打的無頭整場模擬（工項 7；真的 GameSession＋BattleController）
 * 照 BattleScene 的開戰順序接線、照 TurnFlowManager 的回合順序推進；演出與單挑面板略過（單挑照 autoReply 代答）。
 */
import { firstYearStageProtection } from '../assets/scripts/core/systems/FirstYearFlow';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import {
    buildOrderLoyalty, configureBondMorale, createGeneral, loadBattleSkillMetadata, loadEnemyScale, loadEncounter,
    playerPowerOfGeneral, resolveBattleSortieInput,
} from '../assets/scripts/battle/views/BattleSceneLoader';
import { resolveAiDifficulty } from '../assets/scripts/core/systems/AiSpCharge';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';

const DATA = join(__dirname, '..', 'assets/resources');
const readData = (path: string): any => JSON.parse(readFileSync(join(DATA, `${path}.json`), 'utf8'));
export const YELLOW_TURBAN = 'yellow-turban-outskirts';

export interface SimSetup {
    seed: number;
    lead: string;
    companions: readonly string[];
    /** true＝開局第一仗（教學規則，實際玩到的情況）；false＝先前已打贏過別關 */
    tutorial: boolean;
    /** 覆寫關卡欄位（試數值用） */
    patch?: Partial<EncounterConfig>;
    /** 覆寫府庫軍糧（量測缺糧用） */
    food?: number;
    /** 要打的劇情關，預設秋季黃巾 */
    stageId?: string;
}

export interface SimResult {
    result: string;
    turns: number;
    companions: string[];
}

function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 呼叫端要先打開第一年開關；結束後資料讀取與亂數還原 */
export async function simulateStoryBattle(setup: SimSetup): Promise<SimResult> {
    services().initialize();
    const resource = services().resource as any;
    const originalLoad = resource.loadJson;
    resource.loadJson = async (path: string) => readData(path);
    try {
        const session = services().session;
        const generals = readData('data/generals') as GeneralConfig[];
        session.setRosterStore(new InMemoryRosterStore());
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        session.setGeneralTemplates(generals);
        session.configureFamily(readData('data/family-config'));
        session.setRandomSource(seeded(setup.seed));
        await session.startNewGameWithStarters(setup.seed, generals);
        if (setup.food !== undefined) await session.applySnapshot({ ...session.createSnapshot(), military: { ...session.military, food: setup.food } });

        const loaded = (await loadEncounter(setup.stageId ?? YELLOW_TURBAN))!;
        const encounter: EncounterConfig = { ...loaded, ...setup.patch };
        session.setStoryStage(encounter);
        await session.setLeadGeneral(setup.lead);
        const [first, second] = setup.companions;
        const check = second
            ? session.setSortieSupport(first, second, setup.lead)
            : session.setSortieSupport(null, first, setup.lead);
        if (!check.ok) throw new Error(`隨行編制不合法 ${JSON.stringify(check)}`);

        const ctrl = new BattleController();
        ctrl.historicalPairs = null;
        await services().loadHistoricalPairs();
        ctrl.historicalPairs = services().historicalPairTable();
        ctrl.dynamicRelations = session.dynamicRelations.snapshot();
        await ctrl.loadData();
        await Promise.all([services().loadSkills(), services().loadSeasonModifiers(), loadBattleSkillMetadata()]);

        const difficulty = resolveAiDifficulty(undefined, encounter.difficulty);
        const pg = await createGeneral(session.resolveLeadGeneralId(encounter.playerGeneralId), Faction.Player);
        const enemyScale = await loadEnemyScale(encounter.id, difficulty, session.aiAdaptiveStreak, playerPowerOfGeneral(pg), encounter.enemyGeneralId);
        const eg = await createGeneral(encounter.enemyGeneralId, Faction.Enemy, enemyScale);
        ctrl.initBattle(pg, eg, encounter.terrain, encounter.weather as any, encounter.battleTactic, difficulty, enemyScale?.difficulty.difficultyBonus ?? 0);
        ctrl.applyBasicTroopRules();
        ctrl.tutorialBattle = setup.tutorial;
        ctrl.configureStageProtection(firstYearStageProtection(encounter, session.isReworkSave()));
        if (enemyScale) ctrl.configureAiDifficulty(enemyScale.difficulty);
        ctrl.applyEnemyInitialDeployment(encounter.enemyInitialDeployment);
        const sortie = resolveBattleSortieInput(pg, 'lobby', encounter)!;
        ctrl.configureSortie(sortie.input, { preview: sortie.preview });
        ctrl.configureOrderLoyalty(buildOrderLoyalty(pg));
        ctrl.sortieLineupIds = [pg.id];
        configureBondMorale(ctrl, encounter.battleKind, pg.id);

        // 底排參謀官／後勤官的主動技與自動施放（BattleUIBridge._syncSupportRow 同一套接線）
        const support = session.getSortieSupportSummary(pg.id);
        const slots = (g: any) => g?.tacticSlots;
        const who = (g: any) => (g ? { id: g.id, name: g.name } : null);
        const cooldown = readData('data/battle-support-row').defaultActiveCooldownTurns;
        ctrl.configureSupportActiveSkills({ strategist: slots(pg), staff: slots(support.strategist), logistics: slots(support.deputy) }, cooldown,
            { strategist: who(pg), staff: who(support.strategist), logistics: who(support.deputy) });
        ctrl.configureDeputyAutoCast({ staff: support.strategist, logistics: support.deputy });
        ctrl.runDeputyAutoCast();
        ctrl.setDelegateEnabled(true);

        const duel = (): void => {
            const request = ctrl.offerDuelChoice();
            if (request) ctrl.answerDuelChoice(request.id, request.autoReply);
        };
        let result = 'ongoing';
        let turns = 0;
        while (result === 'ongoing' && turns < 60) {
            turns++;
            result = ctrl.resolvePlayerTurn();
            if (result === 'ongoing') { duel(); result = ctrl.resolveEnemyTurn(); }
            if (!ctrl.state.battleEndAnnounced) { duel(); result = ctrl.finalizeEnemyTurn(); }
        }
        return {
            result,
            turns,
            companions: [support.strategist?.id, support.deputy?.id].filter((id): id is string => !!id),
        };
    } finally {
        resource.loadJson = originalLoad;
        services().session.setRandomSource(Math.random);
    }
}
