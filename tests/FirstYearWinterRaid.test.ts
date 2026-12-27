/**
 * FirstYearWinterRaid.test.ts — 第一年冬天最後一夜的黃巾夜襲
 * 鎖住：只在第一年冬出現、沒打贏不能跨年（真 LobbyScene）、敗後重打不扣民心、勝後換年與祖茂小卡、開關關零變化。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, FIRST_YEAR_WINTER_RAID_ID as RAID, FIRST_YEAR_ZUMAO_CARD } from '../assets/scripts/core/systems/FirstYearFlow';
import { fastForwardSeasons } from '../assets/scripts/core/systems/SeasonFastForward';
import { seasonStoryId } from '../assets/scripts/core/systems/SeasonStoryEvents';
import { seasonStoryCardModel } from '../assets/scripts/ui/core/SeasonStoryCardModel';
import { seasonPlateCard } from '../assets/scripts/ui/core/SeasonPlateCardModel';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';
import { simulateStoryBattle } from './FirstYearAutoBattleSim';

// 用 require：靜態匯入會把整個大廳拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: new () => unknown };

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', `${name}.json`), 'utf8'));
const stages = (): EncounterConfig[] => (readJson('encounters').encounters as EncounterConfig[]).filter((e) => !e.extreme && e.battleKind !== 'defense');
const YELLOW = 'yellow-turban-outskirts';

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

export function createFirstYearWinterRaidSuite(): TestSuite {
    const suite = new TestSuite('FirstYearWinterRaid');

    suite.test('只在第一年冬出現；打贏前冬天只回它', () => withFlag(true, async () => {
        const session = await newGame();
        const { scene } = lobbyScene();
        for (const [year, season] of [[1, 1], [1, 2], [1, 3], [2, 1], [2, 4]]) {
            for (const cleared of [[], ['encounter-001', 'encounter-002', YELLOW]]) {
                await at(session, year, season, { clearedStageIds: cleared });
                assert.isTrue(scene._currentEncounter().id !== RAID, `${year}-${season} 不該出現夜襲`);
                assert.isFalse(session.isWinterRaidDue());
            }
        }
        await at(session, 1, 4, { clearedStageIds: [] });
        assert.equals(RAID, scene._currentEncounter().id);
        assert.isTrue(session.isWinterRaidDue());
        await at(session, 1, 4, { clearedStageIds: [RAID] });
        assert.equals(YELLOW, scene._currentEncounter().id);
        assert.isFalse(session.isWinterRaidDue());
    }));

    suite.test('沒打贏：結束本季與快轉按鈕都只跳提示，季節不動', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 4);
        const { scene, modals } = lobbyScene();
        scene._blockedByAcademy = () => false;
        await scene._onClickAdvanceSeason();
        await scene._onClickFastForward();
        assert.equals(2, modals.length);
        assert.isTrue(modals.every((name) => name.includes('story.season-gate')), modals.join());
        assert.equals(1, session.gameTime.currentYear);
        assert.equals(4, session.gameTime.currentSeason);
    }));

    suite.test('快轉中途：從秋天推進到冬天就停住', () => withFlag(true, async () => {
        const session = await newGame();
        // 秋天要先打贏黃巾才能進冬天（FirstYearAutumnGate）
        await at(session, 1, 3, { clearedStageIds: [YELLOW] });
        const result = await fastForwardSeasons(async () => {
            await session.advanceSeason();
            return { unveilings: [], agingEvents: [] };
        }, () => false, 8, () => session.isWinterRaidDue());
        assert.equals(1, result.seasons);
        assert.equals(4, session.gameTime.currentSeason);
        assert.equals(1, session.gameTime.currentYear);
    }));

    suite.test('敗後重打：不扣民心、不記通關、趙雲不陣亡；對照其他關敗北照扣', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 4);
        const readMorale = (): number => (session as any)._cityEconomy.morale;
        const before = readMorale();
        const lost = await session.recordBattle(['zhao-yun'], 'enemy-win', {
            stageId: RAID,
            duelOutcomes: [{ winner: 'enemy', loser: 'player', loserGeneralId: 'zhao-yun', killed: true } as any],
        });
        assert.equals(before, readMorale());
        assert.equals(0, lost.aftermath!.morale);
        assert.isFalse(session.clearedStageIds.includes(RAID));
        assert.isTrue(session.isWinterRaidDue());
        assert.isTrue(session.roster.find((g) => g.id === 'zhao-yun')!.status !== 'dead');
        const other = await session.recordBattle(['zhao-yun'], 'enemy-win', { stageId: 'encounter-001' });
        assert.isTrue(other.aftermath!.morale < 0, '其他關敗北仍扣民心');
    }));

    suite.test('六少年都累垮：趙雲仍能帶隊迎戰；全員陣亡則不擋換季', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 4);
        const roster = session.roster;
        roster.forEach((g) => { (g as any).vitality = 0; });
        (session as any)._roster.replaceAll(roster);
        session.setStoryStage(stages().find((e) => e.id === 'encounter-001'));
        assert.isFalse(session.checkSortieDeployable('zhao-yun').eligible);
        session.setStoryStage(stages().find((e) => e.id === RAID));
        assert.isTrue(session.checkSortieDeployable('zhao-yun').eligible);
        assert.equals('zhao-yun', session.resolveLeadGeneralId(''));
        assert.isTrue(session.isWinterRaidDue());
        (session as any)._roster.replaceAll(session.roster.map((g) => ({ ...g, status: 'dead' })));
        assert.isFalse(session.isWinterRaidDue());
    }));

    suite.test('讀檔後照樣擋；打贏後跨年，祖茂小卡看過才收、不進名冊', () => withFlag(true, async () => {
        const storage = new MemoryStorageAdapter();
        let session = await newGame(storage);
        await at(session, 1, 4);
        await session.save();
        session = await newGame(storage);
        await session.load();
        assert.isTrue(session.isWinterRaidDue());
        assert.equals(0, session.pendingSeasonStories().length);
        const size = session.roster.length;
        await session.recordBattle(['zhao-yun'], 'player-win', { stageId: RAID });
        assert.isFalse(session.isWinterRaidDue());
        assert.equals(FIRST_YEAR_ZUMAO_CARD.id, session.pendingSeasonStories().map((c) => c.id).join());
        await session.advanceSeason();
        assert.equals(2, session.gameTime.currentYear);
        assert.equals(size, session.roster.length);
        // 跨年還沒看：照樣補出；寫入 storyMeta.seen 後收掉
        assert.equals(1, session.pendingSeasonStories().length);
        const meta = (session as any)._storyMeta;
        (session as any)._storyMeta = { ...meta, seen: { ...meta.seen, [seasonStoryId(FIRST_YEAR_ZUMAO_CARD.id)]: 1 } };
        assert.equals(0, session.pendingSeasonStories().length);
    }));

    suite.test('祖茂小卡：寫名字的暫代像；台詞沒譯文用定稿原文、沒字就不顯示；看過紀錄劇本存在', async () => {
        const plain = seasonStoryCardModel(FIRST_YEAR_ZUMAO_CARD, (_key, zh) => zh)!;
        assert.equals('祖茂', plain.standInName);
        assert.equals('', plain.generalId);
        assert.equals([...FIRST_YEAR_ZUMAO_CARD.lineZh, FIRST_YEAR_ZUMAO_CARD.bodyZh].join('\n'), plain.line);
        const said = seasonStoryCardModel(FIRST_YEAR_ZUMAO_CARD, (key, zh) => (key.includes('.line') ? (key.endsWith('line1') ? '台詞' : '') : zh))!;
        assert.equals(`台詞\n${FIRST_YEAR_ZUMAO_CARD.bodyZh}`, said.line);
        // 定稿原文與翻譯申請逐字相同
        const requests = JSON.parse(readFileSync(join(__dirname, '../i18n-requests/PROG-winter-raid-1228b.json'), 'utf8')).requests;
        FIRST_YEAR_ZUMAO_CARD.lineKeys.forEach((key, i) => assert.equals(FIRST_YEAR_ZUMAO_CARD.lineZh[i], requests.find((r: any) => r.key === key).zhTW));
        assert.isTrue(readJson('story-config').stories.some((s: any) => s.id === seasonStoryId(FIRST_YEAR_ZUMAO_CARD.id)));
        assert.isFalse((readJson('generals') as any[]).some((g) => g.name === '祖茂'));
    });

    suite.test('季節牌：夜襲未打有指引，其餘不加字', async () => {
        const line = (due?: boolean): string => seasonPlateCard({
            time: { currentYear: 1, currentSeason: 4 }, countdown: null, travel: null, now: 0, leadGeneralId: null, winterRaidDue: due,
        }, (_key, zh) => zh).line;
        assert.isTrue(line(true).includes('打贏才能進第二年'));
        assert.equals(line(undefined), line(false));
        assert.isFalse(line(false).includes('黃巾'));
    });

    suite.test('開關關：冬天挑關、擋季、敗北扣民心、小卡都照舊', () => withFlag(false, async () => {
        const session = await newGame();
        const { scene } = lobbyScene();
        await at(session, 1, 4);
        assert.isFalse(scene._encounters.some((e: EncounterConfig) => e.id === RAID));
        assert.equals('encounter-001', scene._currentEncounter().id);
        assert.isFalse(session.isWinterRaidDue());
        const lost = await session.recordBattle([session.roster[0].id], 'enemy-win', { stageId: RAID });
        assert.isTrue(lost.aftermath!.morale < 0);
        await session.recordBattle([session.roster[0].id], 'player-win', { stageId: RAID });
        assert.equals(0, session.pendingSeasonStories().length);
    }));

    suite.test('夜襲每輸一次寨血 +60、最多 150；不加存檔欄位，讀檔後照算', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 4);
        const raid = stages().find((s) => s.id === RAID)! as any;
        const yellow = stages().find((s) => s.id === YELLOW)! as any;
        const hp = (): number => session.stageProtectionFor<any>(raid)!.playerFortressHp;
        assert.equals(90, hp());
        for (const want of [150, 150, 150]) {
            await session.recordBattle([session.roster[0].id], 'enemy-win', { stageId: RAID });
            assert.equals(want, hp());
        }
        const snapshot = JSON.parse(JSON.stringify(session.createSnapshot()));
        await session.applySnapshot(snapshot);
        assert.equals(150, hp());
    }));

    suite.test('黃巾每輸一次寨血 +60、最多 150；秋天的敗場不帶到冬天', () => withFlag(true, async () => {
        const session = await newGame();
        await at(session, 1, 3);
        const yellow = stages().find((s) => s.id === YELLOW)! as any;
        const raid = stages().find((s) => s.id === RAID)! as any;
        const hp = (stage: any): number => session.stageProtectionFor<any>(stage)!.playerFortressHp;
        assert.equals(90, hp(yellow));
        for (const want of [150, 150]) {
            await session.recordBattle([session.roster[0].id], 'enemy-win', { stageId: YELLOW });
            assert.equals(want, hp(yellow));
        }
        const snapshot = JSON.parse(JSON.stringify(session.createSnapshot()));
        await session.applySnapshot(snapshot);
        assert.equals(150, hp(yellow));
        await at(session, 1, 4, { clearedStageIds: [YELLOW] });
        assert.equals(90, hp(raid));
    }));

    suite.test('代打（軍糧 0）：固定種子打贏，5 回合內結束；工兵站中段', () => withFlag(true, async () => {
        for (const tutorial of [true, false]) {
            for (let seed = 1; seed <= 5; seed++) {
                const r = await simulateStoryBattle({ seed, lead: 'zhao-yun', companions: ['cai-yan'], tutorial, food: 0, stageId: RAID });
                assert.equals('player-win', r.result);
                assert.isTrue(r.turns <= 5, `${r.turns} 回合`);
            }
        }
        const raid = stages().find((s) => s.id === RAID)! as any;
        assert.equals(90, raid.protection.playerFortressHp);
        assert.equals(4, raid.protection.initialDeployDepth);
    }));

    return suite;
}
