/**
 * FirstYearYellowTurban.test.ts — 第一年改造工項 6 後半＋7
 * 鎖住：黃巾關打贏前秋季「當前關卡」只回這關（真 LobbyScene＋GameSession）；委任代打固定種子打得贏。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { parseStageSeasonSchedule } from '../assets/scripts/core/systems/StageSeasonSchedule';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';
import { simulateStoryBattle, YELLOW_TURBAN } from './FirstYearAutoBattleSim';

// 用 require：靜態匯入會把整個大廳拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: new () => unknown };

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const OTHERS = ['huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang'];
/** 2 人（趙雲＋1）5 組、3 人（趙雲＋2）10 組 */
const TEAMS: string[][] = [...OTHERS.map((a) => [a]), ...OTHERS.flatMap((a, i) => OTHERS.slice(i + 1).map((b) => [a, b]))];
const WEAKEST: string[][] = [['cai-yan'], ['huang-yue-ying'], ['huang-yue-ying', 'cai-yan']];

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally { configureFirstYearFlow(null); }
}

interface Lobby {
    current(year: number, season: number, cleared?: string[]): Promise<string | undefined>;
    hint(year: number, season: number, cleared?: string[]): Promise<string | null>;
}

/** 開一份新存檔，讓真的大廳挑當前關卡 */
async function lobby(): Promise<Lobby> {
    services().initialize();
    const session = services().session;
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    const scene = new LobbyScene() as any;
    scene._lobbyEncounters = (readJson('encounters').encounters as EncounterConfig[]).filter((e) => !e.extreme && e.battleKind !== 'defense');
    scene._stageSeasonSchedule = parseStageSeasonSchedule(readJson('stage-season-schedule'));
    const base = session.createSnapshot();
    const self: Lobby = {
        hint: async (year, season, cleared = []) => {
            await self.current(year, season, cleared);
            return scene._seasonLockedNextHint();
        },
        current: async (year, season, cleared = []) => {
            await session.applySnapshot({ ...base, gameTime: { ...base.gameTime, currentYear: year, currentSeason: season }, clearedStageIds: cleared } as typeof base);
            return scene._currentEncounter()?.id;
        },
    };
    return self;
}

async function losses(teams: string[][], seeds: number, tutorial: boolean, lead = 'zhao-yun'): Promise<string[]> {
    const lost: string[] = [];
    for (const companions of teams) {
        for (let seed = 1; seed <= seeds; seed++) {
            const r = await simulateStoryBattle({ seed, lead, companions, tutorial });
            assert.equals(companions.length, r.companions.length);
            if (r.result !== 'player-win') lost.push(`${companions.join('+')}#${seed}:${r.result}`);
        }
    }
    return lost;
}

export function createFirstYearYellowTurbanSuite(): TestSuite {
    const suite = new TestSuite('FirstYearYellowTurban');

    suite.test('新流程：第一年春夏挑不到黃巾關，秋季起只回它，打贏後恢復正常', () => withFlag(true, async () => {
        const hall = await lobby();
        for (const season of [1, 2]) {
            assert.isFalse((await hall.current(1, season)) === YELLOW_TURBAN);
            // 春季兩關先打完也一樣
            assert.isFalse((await hall.current(1, season, ['encounter-001', 'encounter-002'])) === YELLOW_TURBAN);
        }
        for (const [year, season] of [[1, 3], [2, 1]]) assert.equals(YELLOW_TURBAN, await hall.current(year, season));
        // 第一年冬先打夜襲（FirstYearWinterRaid）
        assert.equals('first-year-winter-raid', await hall.current(1, 4));
        assert.equals(YELLOW_TURBAN, await hall.current(1, 4, ['first-year-winter-raid']));
        // 先前打贏過別關也仍只回黃巾
        assert.equals(YELLOW_TURBAN, await hall.current(1, 3, ['encounter-001']));
        assert.equals('encounter-001', await hall.current(1, 3, [YELLOW_TURBAN]));
    }));

    suite.test('黃巾關出現時不跳別關「某季開放」的提示', () => withFlag(true, async () => {
        const hall = await lobby();
        assert.isTrue((await hall.hint(2, 1, ['encounter-001', 'encounter-002'])) === null);
        assert.isTrue((await hall.hint(1, 3, ['encounter-001', 'encounter-002'])) === null);
    }));

    suite.test('開關關：秋季照原本挑關', () => withFlag(false, async () => {
        const hall = await lobby();
        assert.equals('encounter-001', await hall.current(1, 3));
        assert.isFalse((await hall.current(1, 3, ['encounter-001', 'encounter-002'])) === YELLOW_TURBAN);
    }));

    suite.test('代打：開局第一仗（實際路徑），2 人、3 人各組合固定種子全勝', () => withFlag(true, async () => {
        assert.equals('', (await losses(TEAMS, 10, true)).join(','));
        assert.equals('', (await losses(WEAKEST, 10, true, 'sun-shang-xiang')).join(','));
    }));

    suite.test('代打：先打過別關（無教學保護），最弱組合 60 場最多輸 1 場（主將陣亡，已知）', () => withFlag(true, async () => {
        const lost = await losses(WEAKEST, 20, false);
        assert.isTrue(lost.length <= 1, lost.join(','));
    }));

    return suite;
}
