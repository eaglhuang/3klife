/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * FirstYearSixYouths.test.ts — 第一年改造工項 1＋2（開關、六少年開局）
 * 鎖住：開關開＝只有六少年、趙雲帶隊、不登記義子、存讀檔後仍成立且不靠新存檔欄位；開關關＝原本的開局。
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { resolveQaBattle } from '../assets/scripts/core/systems/QaBattleEntry';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';
import { applyFirstYearEntry } from '../assets/scripts/ui/scenes/FirstYearEntry';
import { DestinyOpeningController } from '../assets/scripts/ui/core/DestinyOpeningController';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import { STARTER_GENERAL_IDS } from '../assets/scripts/core/services/StarterRosterService';
import { fixture } from './LobbyOpeningPanels.test';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { LeadSelectController } from '../assets/scripts/ui/core/LeadSelectController';
import { parseStageSeasonSchedule } from '../assets/scripts/core/systems/StageSeasonSchedule';
import { configureFirstYearFlow, isFirstYearReworkOn, resolveFirstYearPreview, setFirstYearPreview, visibleStages } from '../assets/scripts/core/systems/FirstYearFlow';

const readJson = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const generals = readJson('generals') as GeneralConfig[];
const SIX = ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang'];
const SEEDLING = (readJson('starter-seedling-config') as { childId: string }).childId;

function makeSession(save: PlayerSaveService): GameSession {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(save);
    session.setAutoSave(true);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    return session;
}

async function withFlag<T>(on: boolean, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: on });
    try { return await run(); } finally { configureFirstYearFlow(null); }
}

const ids = (session: GameSession): string[] => session.roster.map((g) => g.id).sort();
const familyIds = (session: GameSession): string[] => SIX.concat(SEEDLING).filter((id) => !!session.familyHost.service.get(id));
const same = (expected: unknown, actual: unknown): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual));

const YELLOW = 'yellow-turban-outskirts';
const encounterData = (): EncounterConfig[] => (readJson('encounters') as { encounters: EncounterConfig[] }).encounters;

const toSeason = async (session: any, season: number): Promise<void> => {
    const snap = session.createSnapshot();
    await session.applySnapshot({ ...snap, gameTime: { ...snap.gameTime, currentSeason: season } });
};

export function createFirstYearSixYouthsSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSixYouths');

    suite.test('隨包設定預設關；?firstYear=1 只有預覽模式開得了', () => {
        // 直接讀出貨檔：測試啟動處把 import 到的開關固定成關，守門要看檔案原文。打開開關時這裡一起改
        const shipped = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/first-year-flow.json'), 'utf8')) as { firstYearRework: boolean };
        assert.equals(false, shipped.firstYearRework);
        assert.isFalse(isFirstYearReworkOn());
        assert.isTrue(resolveFirstYearPreview(true, '?a=1&firstYear=1'));
        assert.isFalse(resolveFirstYearPreview(true, '?firstYear=0'));
        assert.isFalse(resolveFirstYearPreview(false, '?firstYear=1'));
        // 測試環境的 PREVIEW 是 false，等同公開版
        applyFirstYearEntry('?firstYear=1');
        assert.isFalse(isFirstYearReworkOn());
        setFirstYearPreview(true);
        try { assert.isTrue(isFirstYearReworkOn()); } finally { setFirstYearPreview(false); }
        const login = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LoginScene.ts'), 'utf8');
        assert.isTrue(login.includes('applyFirstYearEntry();'), '登入場景要呼叫入口');
    });

    suite.test('舊檔有兩位成年六少年：不算新流程', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await makeSession(save).startNewGameWithStarters(5, generals, { rosterIds: [...STARTER_GENERAL_IDS, 'huang-yue-ying', 'cai-yan'], includeStarterYouth: false });
        await withFlag(true, async () => {
            const loaded = makeSession(save);
            await loaded.load();
            assert.isTrue(ids(loaded).includes('huang-yue-ying') && ids(loaded).includes('cai-yan'));
            assert.isFalse(loaded.isReworkSave());
            assert.isFalse(loaded.isCivilianYear());
        });
    });

    suite.test('六少年走掉幾位、剩兩位：仍算新流程；第二年不再是百姓年', () => withFlag(true, async () => {
        const session = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.startNewGameWithStarters(5, generals);
        const snapshot = session.createSnapshot();
        await session.applySnapshot({ ...snapshot, roster: snapshot.roster.filter((g) => g.id === 'zhao-yun' || g.id === 'cai-yan') });
        assert.equals(session.roster.length, 2);
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isCivilianYear());
        same(familyIds(session), []);
        await session.applySnapshot({ ...snapshot, gameTime: { ...snapshot.gameTime, currentYear: 2 } });
        assert.equals(session.gameTime.currentYear, 2);
        assert.isTrue(session.isReworkSave());
        assert.isFalse(session.isCivilianYear());
    }));

    suite.test('開局紅顏：開關開不抽、不顯示已加入名冊、不排通知；開關關照舊', async () => {
        const heroPool = (readJson('gacha-config') as GachaConfig[]).find((c) => c.poolId === 'destiny-pool')!;
        for (const on of [true, false]) {
            await withFlag(on, async () => {
                let rolled = 0;
                const controller = new DestinyOpeningController({
                    config: () => heroPool, generals: () => generals, session: makeSession(new PlayerSaveService(new MemoryStorageAdapter())),
                    random: () => 0.3, seed: () => 7, onStarted: () => undefined, beauty: () => { rolled++; return 'da-qiao'; },
                });
                controller.roll();
                assert.isTrue(await controller.confirm());
                assert.equals(rolled, on ? 0 : 1);
                assert.equals(controller.beautyId, on ? null : 'da-qiao');
                assert.equals(controller.getView().message.includes('已加入名冊'), !on);

                const f = fixture();
                await f.panels.mountDestiny();
                f.panels.openDestiny();
                await new Promise<void>((resolve) => setImmediate(resolve));
                // 開關開：開場不出宿命池畫面，沒有確定鈕可按
                if (!on) f.click('DestinyOpeningHost', 'btnDestinyConfirm');
                await new Promise<void>((resolve) => setImmediate(resolve));
                f.panels.flushPendingBeauty();
                assert.equals(f.events.filter((e) => e.startsWith('beauty:')).length, on ? 0 : 1);
            });
        }
    });

    suite.test('開關開：只有六少年、趙雲帶隊、不登記義子；舊開局選項一律不理', () => withFlag(true, async () => {
        const session = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.startNewGameWithStarters(5, generals, { coreGeneralId: 'zhang-fei', beautyGeneralId: 'da-qiao', youthGeneralId: 'guan-yu' });
        same(ids(session), [...SIX].sort());
        for (const g of session.roster) {
            assert.equals(g.age, 15);
            assert.isTrue(!!(g as { youth?: unknown }).youth, `${g.id} 應為少年版`);
        }
        assert.equals(session.leadGeneralId, 'zhao-yun');
        same(familyIds(session), []);
        assert.isTrue(session.isReworkSave());
        assert.isTrue(session.isCivilianYear());
    }));

    suite.test('開關開：存讀檔後仍成立；存檔欄位只比舊開局多一個新版標記', () => withFlag(true, async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await makeSession(save).startNewGameWithStarters(5, generals);
        const loaded = makeSession(save);
        assert.isTrue(await loaded.load());
        same(ids(loaded), [...SIX].sort());
        assert.equals(loaded.leadGeneralId, 'zhao-yun');
        same(familyIds(loaded), []);
        assert.isTrue(loaded.isReworkSave());
        assert.isTrue(loaded.isCivilianYear());
        const reworkKeys = Object.keys(loaded.createSnapshot());
        configureFirstYearFlow({ firstYearRework: false });
        const old = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await old.startNewGameWithStarters(5, generals);
        const oldKeys = new Set(Object.keys(old.createSnapshot()));
        same(reworkKeys.filter((k) => !oldKeys.has(k)), ['firstYearRework']);
        // 驗收時拿掉網址參數再讀：六少年不會被當成舊檔補登義子
        const off = makeSession(save);
        await off.load();
        same(familyIds(off), []);
        assert.isFalse(off.isReworkSave());
    }));

    suite.test('開關關：照舊開局；舊檔在開關開時也不算新流程', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await withFlag(false, async () => {
            const session = makeSession(save);
            await session.startNewGameWithStarters(5, generals);
            assert.equals(session.leadGeneralId, 'zhang-fei');
            assert.equals(session.roster.length, 8);
            assert.isTrue(ids(session).includes(SEEDLING));
            same(familyIds(session).sort(), [SEEDLING, 'zhao-yun'].sort());
            assert.isFalse(session.isReworkSave());
            assert.isFalse(session.isCivilianYear());
        });
        await withFlag(true, async () => {
            const loaded = makeSession(save);
            await loaded.load();
            assert.equals(loaded.roster.length, 8);
            assert.isFalse(loaded.isReworkSave());
            assert.isFalse(loaded.isCivilianYear());
        });
    });

    const STORY = { firstYearStory: true };
    const PLAIN = { firstYearStory: false };
    const newSix = async (): Promise<GameSession> => {
        const session = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await session.startNewGameWithStarters(5, generals);
        return session;
    };
    const withoutLead = async (session: GameSession, gone: string[]): Promise<void> => {
        const snapshot = session.createSnapshot();
        await session.applySnapshot({ ...snapshot, roster: snapshot.roster.filter((g) => !gone.includes(g.id)), leadGeneralId: undefined });
    };

    suite.test('劇情關：六少年特許出戰，趙雲帶隊＋隨行，戰場拿得到少年版', () => withFlag(true, async () => {
        const session = await newSix();
        assert.equals(session.getSortieGenerals().length, 0);
        session.setStoryStage(STORY);
        same(session.getSortieGenerals().map((g) => g.id).sort(), [...SIX].sort());
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'zhao-yun');
        assert.isTrue(!!session.getBattleConfig('zhao-yun', 'player' as GeneralConfig['faction']));
        const support = session.getSortieSupportSummary('zhao-yun');
        assert.isTrue(!support.strategist && !!support.deputy && support.deputy.id !== 'zhao-yun', '預設帶一位隨行');
        assert.isTrue(session.setSortieSupport('guo-jia', 'lu-su', 'zhao-yun').ok);
        const full = session.getSortieSupportSummary('zhao-yun');
        same([full.strategist?.id, full.deputy?.id], ['guo-jia', 'lu-su']);
    }));

    suite.test('其他關卡仍擋少年；離開劇情關、重新讀檔後特許失效', () => withFlag(true, async () => {
        const session = await newSix();
        for (const stage of [PLAIN, {}, null]) {
            session.setStoryStage(STORY);
            session.setStoryStage(stage);
            assert.equals(session.getSortieGenerals().length, 0);
            assert.isTrue(session.checkSortieDeployable('zhao-yun').reasons.includes('not-graduated'));
            assert.isFalse(await session.setLeadGeneral('sun-shang-xiang'));
            assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'zhao-yun');
        }
        session.setStoryStage(STORY);
        await session.applySnapshot(session.createSnapshot());
        assert.equals(session.getSortieGenerals().length, 0);
    }));

    suite.test('劇情關帶隊只限武力型；主將缺席有退路、不回 zhang-fei', () => withFlag(true, async () => {
        const session = await newSix();
        session.setStoryStage(STORY);
        assert.isFalse(await session.setLeadGeneral('guo-jia'));
        assert.isTrue(await session.setLeadGeneral('sun-shang-xiang'));
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'sun-shang-xiang');
        await withoutLead(session, []);
        session.setStoryStage(STORY);
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'zhao-yun');
        await withoutLead(session, ['zhao-yun']);
        session.setStoryStage(STORY);
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'sun-shang-xiang');
        await withoutLead(session, ['sun-shang-xiang']);
        session.setStoryStage(STORY);
        assert.isTrue(SIX.includes(session.resolveLeadGeneralId('zhang-fei')));
        session.setStoryStage(PLAIN);
        assert.isTrue(SIX.includes(session.resolveLeadGeneralId('zhang-fei')));
    }));

    suite.test('特許只限出戰路徑：停在劇情關時，大廳任務、名單、選主將、年終無人判定照舊', () => withFlag(true, async () => {
        const session = await newSix();
        const snapshot = session.createSnapshot();
        await session.applySnapshot({ ...snapshot, gameTime: { ...snapshot.gameTime, currentYear: 2, currentSeason: 4 } });
        session.setStoryStage(STORY);
        assert.equals(session.getSortieGenerals().length, SIX.length);
        assert.equals(session.getDeployableGenerals().length, 0);
        assert.isFalse(session.checkDeployable('zhao-yun').eligible);
        const assigned = await session.autoAssignHallMission({ taskId: 'T1', AI_Assign_Enabled: true }, 'y1');
        same(assigned, { ok: false, reason: 'no-candidate' });
        assert.isTrue(session.forfeitUndefendedYearEnd() !== null);
    }));

    suite.test('劇情關主將受傷：提示的替補就是實際帶隊者', () => withFlag(true, async () => {
        const session = await newSix();
        const snapshot = session.createSnapshot();
        await session.applySnapshot({ ...snapshot, roster: snapshot.roster.map((g) => (g.id === 'zhao-yun' ? { ...g, vitality: 0 } : g)) });
        session.setStoryStage(STORY);
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'sun-shang-xiang');
        assert.equals(session.leadSubstitution()?.substitute.id, 'sun-shang-xiang');
    }));

    suite.test('已結業的非武力型原為主將：編制畫面與實戰同一人；選主將點非武力型有提示', () => withFlag(true, async () => {
        const session = await newSix();
        const snapshot = session.createSnapshot();
        const graduated = snapshot.roster.map((g) => (g.id === 'guo-jia' ? { ...g, academyGradSettled: true } : g));
        await session.applySnapshot({ ...snapshot, roster: graduated, leadGeneralId: 'guo-jia' });
        session.setStoryStage(STORY);
        const controller = new SortieSetupController({ session, isTutorialBattle: () => false });
        assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'zhao-yun');
        assert.equals(controller.commander()?.id, 'zhao-yun');

        await session.setLeadGeneral(null);
        const toasts: string[] = [];
        const lead = new LeadSelectController({
            mountHost: async () => ({ node: { active: true }, binder: null }) as never,
            deployable: () => session.getDeployableGenerals(),
            leadId: () => session.leadGeneralId,
            setLead: (id) => session.setLeadGeneral(id),
            openSortie: () => undefined,
            rejectedMessage: (id) => (session.isNonMartialStoryLead(id) ? 'martial-only' : null),
            toast: (message) => { toasts.push(message); },
            warn: () => undefined,
        });
        await lead.clickGeneral(0);
        same(toasts, ['martial-only']);
        assert.equals(session.leadGeneralId, null);
    }));

    suite.test('開關關：劇情標記沒有作用，主將解析照舊', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        await withFlag(true, async () => { await makeSession(save).startNewGameWithStarters(5, generals); });
        await withFlag(false, async () => {
            const session = makeSession(save);
            await session.load();
            session.setStoryStage(STORY);
            assert.equals(session.getSortieGenerals().length, 0);
            assert.isFalse(session.getSortieSupportSummary('zhao-yun').deputy !== null);
            assert.equals(session.resolveLeadGeneralId('zhang-fei'), 'zhang-fei');
        });
        // 有可出戰武將的舊檔：兩格空著就是空著，不自動帶人
        const old = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await old.startNewGameWithStarters(5, generals);
        old.setStoryStage(STORY);
        assert.isTrue(old.getSortieGenerals().length > 1);
        assert.equals(old.getSortieSupportSummary('zhang-fei').deputy, null);
    });

    suite.test('黃巾關資料：野戰、白天晴天、濡須地形、帶新流程標記、不進 stageOrder 與主鏈', () => {
        const stages = encounterData();
        const stage = stages.find((e) => e.id === YELLOW)!;
        same(['first-year-winter-raid', YELLOW], stages.filter((e) => e.firstYearStory).map((e) => e.id));
        same(['field', 'bg_normal_day', 'SUNNY', 'zhang-ning', 'easy'], [stage.battleKind, stage.backgroundId, stage.weather, stage.enemyGeneralId, stage.difficulty]);
        same(stages.find((e) => e.id === 'theme-night-ruxu')!.terrain, stage.terrain);
        same([undefined, undefined, undefined], [stage.chainId, stage.extreme, stage.stageThemeId]);
        assert.equals(YELLOW, stages[stages.length - 1].id);
        assert.isFalse((readJson('stage-season-schedule') as { stageOrder: string[] }).stageOrder.includes(YELLOW));
    });

    suite.test('黃巾關可見性：開關關、舊存檔都看不到；只有新流程存檔看得到', async () => {
        const stages = encounterData();
        const shown = (session: GameSession): boolean => visibleStages(stages, session.isReworkSave()).some((e) => e.id === YELLOW);
        const old = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await old.startNewGameWithStarters(1, generals);
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        const fresh = makeSession(save);
        await withFlag(true, async () => {
            assert.isFalse(shown(old));
            await fresh.startNewGameWithStarters(1, generals);
            assert.isTrue(shown(fresh));
        });
        // 開關關掉：六少年存檔也看不到
        assert.isFalse(shown(fresh));
        assert.equals(stages.length - 2, visibleStages(stages, false).length);
    });

    suite.test('黃巾關可見性：戰場直進驗收入口開關關時指名也開不了、清單不列', () => {
        const all = encounterData();
        const catalog = { encounters: all, generalIds: generals.map((g) => g.id), tallyCardByTroop: {}, maxPlayerTroops: 4 };
        const query = `?qaBattle=1&qaEncounter=${YELLOW}`;
        const off = JSON.stringify(resolveQaBattle(query, catalog));
        assert.isTrue(off.includes('不存在於 encounters.json'));
        assert.equals(1, off.split(YELLOW).length - 1, '可用清單不可列出黃巾關');
        configureFirstYearFlow({ firstYearRework: true });
        try {
            assert.isFalse(JSON.stringify(resolveQaBattle(query, catalog)).includes('不存在於'));
        } finally { configureFirstYearFlow(null); }
    });

    suite.test('讀 data/encounters 的地方固定這幾處，大廳清單一律過濾', () => {
        const root = join(__dirname, '../assets/scripts');
        const readers = (readdirSync(root, { recursive: true }) as string[])
            .filter((f) => f.endsWith('.ts') && /['"]data\/encounters['"]/.test(readFileSync(join(root, f), 'utf8')))
            .map((f) => f.replace(/\\/g, '/').split('/').pop()!).sort();
        // BattleSceneLoader 只依 id 取單關與算主鏈章節；LobbyWarmup 只預載。多出新讀者要先決定怎麼過濾
        same(['BattleSceneLoader.ts', 'LobbyScene.ts', 'LobbyWarmup.ts', 'QaBattleEntryRunner.ts'], readers);
        const lobby = readFileSync(join(root, 'ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(lobby.includes('return visibleStages(this._lobbyEncounters, services().session.isReworkSave());'));
        assert.equals(3, lobby.split('_lobbyEncounters').length - 1, '原始清單只給宣告、指派與過濾用');
    });

    /** 用真的大廳方法跑出征流程；services 的 session／scene／event 暫時換掉 */
    const withLobby = async (session: GameSession, run: (scene: any, launched: string[], toasts: string[]) => Promise<void>): Promise<void> => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        const real = services() as any;
        const launched: string[] = [];
        const toasts: string[] = [];
        const fakes: Record<string, unknown> = {
            session,
            scene: { switchScene: (_name: string, params: { encounterId: string }) => { launched.push(params.encounterId); } },
            event: { emit: (name: string, data: { message: string }) => { if (name === 'SHOW_TOAST') toasts.push(data.message); } },
        };
        const before = new Map(Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(real, k)]));
        for (const [key, value] of Object.entries(fakes)) Object.defineProperty(real, key, { configurable: true, value });
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _lobbyEncounters: encounterData().filter((e) => !e.extreme && e.battleKind !== 'defense'),
            _yearEndPrep: null, _quickOffer: null, _quickSortiePopup: null, _sortieHint: null, _scoutPanel: {},
            _stageSeasonSchedule: parseStageSeasonSchedule(readJson('stage-season-schedule')),
            _ensureWeatherSeasonTable: async () => undefined,
            _askScoutBeforeSortie: async () => true,
            _resolveEncounterWeather: () => 'SUNNY',
            _resolveSceneGambit: async () => undefined,
        });
        try {
            await run(scene, launched, toasts);
        } finally {
            for (const [key, descriptor] of before) {
                if (descriptor) Object.defineProperty(real, key, descriptor);
                else delete real[key];
            }
        }
    };

    suite.test('打贏黃巾關前：春季照一般關、秋季起只回黃巾關；舊存檔照舊', () => withFlag(true, async () => {
        const session = await newSix();
        await withLobby(session, async (scene) => {
            assert.equals(scene._currentEncounter().id, 'encounter-001');
            await toSeason(session, 3);
            assert.equals(scene._currentEncounter().id, YELLOW);
            await session.applySnapshot({ ...session.createSnapshot(), clearedStageIds: [YELLOW] });
            assert.equals(scene._currentEncounter().id, 'encounter-001');
        });
        const old = makeSession(new PlayerSaveService(new MemoryStorageAdapter()));
        await withFlag(false, async () => { await old.startNewGameWithStarters(5, generals); });
        await withLobby(old, async (scene) => { assert.equals(scene._currentEncounter().id, 'encounter-001'); });
    }));

    suite.test('停在黃巾關時去打別關（BOSS）：特許跟著實際開打的關走', () => withFlag(true, async () => {
        const session = await newSix();
        await withLobby(session, async (scene) => {
            session.setStoryStage(STORY);
            const boss = encounterData().find((e) => e.id === 'extreme-lu-bu')!;
            const params = scene._buildBattleEntryParams(undefined, boss);
            assert.isTrue(session.getBattleConfig(params.playerGeneralId, 'player' as GeneralConfig['faction']) === null);
            assert.equals(session.getSortieGenerals().length, 0);
        });
    }));

    suite.test('六少年不能打一般關：按出戰不進戰場（否則戰場會拿成年版頂替）', () => withFlag(true, async () => {
        const session = await newSix();
        await withLobby(session, async (scene, launched, toasts) => {
            await scene._startBattle();
            assert.equals(launched.join(), '');
            assert.equals(toasts.length, 1);
            await toSeason(session, 3);
            await scene._startBattle();
            assert.equals(launched.join(), YELLOW);
        });
    }));

    suite.test('春夏按出征只會被擋：不脈動也不叫人出征，秋季黃巾關出現才提示', () => withFlag(true, async () => {
        const session = await newSix();
        await withLobby(session, async (scene) => {
            const hint = scene._createSortieHint({ active: true });
            const pulses: boolean[] = [];
            let said = 0;
            let done = 0;
            Object.assign(hint._deps, {
                onboarding: () => ({ nextIndex: 99, sortieHintPending: true }),
                setPulse: (on: boolean) => { pulses.push(on); },
                say: () => { said++; },
                markDone: async () => { done++; },
            });
            scene._sortieHint = hint;
            hint.refresh();
            same([0, false], [said, pulses[pulses.length - 1]]);
            scene._completeSortieHintOnTap();
            assert.equals(0, done);
            await toSeason(session, 3);
            hint.refresh();
            same([1, true], [said, pulses[pulses.length - 1]]);
            scene._completeSortieHintOnTap();
            assert.equals(1, done);
        });
    }));

    return suite;
}
