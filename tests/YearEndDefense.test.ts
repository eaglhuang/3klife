// @spec-source → PROG-2-9426 年終守城流程（使用者 11/20 年終守城裁決）
/**
 * YearEndDefense.test.ts — 年終守城：依年度選檔、最強鄰國挑選、本年是否欠守城、打完記年份並存讀檔、快進停在年末。
 *
 * Unity 對照：年度難度表與年末事件旗標的規則測試，不開場景。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_YEAR_END_DEFENSE,
    isYearEndDefenseDue,
    isYearEndRolloverPending,
    YEAR_END_RESUME_MOUNT_IDS,
    parseYearEndDefenseConfig,
    strongestInvader,
    yearEndDefenseTierFor,
} from '../assets/scripts/core/systems/YearEndDefense';
import { createRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { fastForwardSeasons, FAST_FORWARD_REASON_TEXT } from '../assets/scripts/core/systems/SeasonFastForward';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, normalizeYearEndDefenseYear } from '../assets/scripts/core/services/PlayerSaveService';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { Faction } from '../assets/scripts/core/config/Constants';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

import { readLobbySceneSources } from './helpers/readLobbySceneSources';
function readData(name: string): unknown {
    return JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', name), 'utf8'));
}

function withNations(world: RivalWorld, patch: (n: NationState) => Partial<NationState>): RivalWorld {
    return { nations: world.nations.map((n) => ({ ...n, ...patch(n) })) };
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([{
        id: 'lead-1', name: 'lead-1', faction: 'shu', gender: '男', age: 30, hp: 1000, ep: 10,
        vitality: 100, maxVitality: 100, str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
    } as unknown as GeneralConfig]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.setRandomSource(() => 0.99);
    return session;
}

export function createYearEndDefenseSuite(): TestSuite {
    const suite = new TestSuite('YearEndDefense');

    suite.test('首年年終守城輸了：主將獲釋、只扣民心；次年守城與平時戰鬥照抓；亂數用量相同', async () => {
        const run = async (year: number, defense: boolean, result: 'enemy-win' | 'draw' | 'player-win') => {
            const session = makeSession(new MemoryStorageAdapter());
            session.setGeneralTemplates([{ id: 'lu-bu', name: 'lu-bu', cha: 90, luk: 80 } as unknown as GeneralConfig]);
            const world = createRivalWorld();
            await session.setRivals(withNations(world, (n) => (n.id === 'lvbu' ? { relation: -30 } : {})));
            assert.isTrue(await session.setLeadGeneral('lead-1'));
            (session as unknown as { _clock: { _state: { currentYear: number } } })._clock._state.currentYear = year;
            (session as unknown as { _yearEndDefenseYear: number })._yearEndDefenseYear = year - 1;
            assert.equals(year, session.gameTime.currentYear);
            const rolls = [0.5, 0.9, 0.9];
            let used = 0;
            session.setRandomSource(() => (used < rolls.length ? rolls[used++] : (used++, 0.99)));
            const morale = session.cityMorale;
            await session.recordBattle(['lead-1'], result, {
                ...(defense ? { defense: { moraleOnVictory: 2, playerGeneralsDown: false } } : {}),
                generalCaptures: [{ capturedFaction: Faction.Player, capturedGeneralId: 'lead-1', capturedTemplateId: null,
                    captorGeneralId: null, captorTemplateId: 'lu-bu', cause: 'troop', tutorial: false, turn: 3 }],
            });
            const lead = session.roster.find((g) => g.id === 'lead-1')!;
            return { held: !!lead.captivity, lead: session.leadGeneralId, used, morale: session.cityMorale - morale };
        };
        const first = await run(1, true, 'enemy-win');
        assert.isFalse(first.held);
        assert.equals('lead-1', first.lead);
        assert.isTrue(first.morale < 0, '民心照扣');
        assert.isFalse((await run(1, true, 'draw')).held);
        const second = await run(2, true, 'enemy-win');
        assert.isTrue(second.held);
        assert.equals(second.used, first.used);
        assert.equals(second.morale, first.morale);
        assert.isTrue((await run(1, false, 'enemy-win')).held, '平時戰鬥照抓');
        const win1 = await run(1, true, 'player-win');
        const win2 = await run(2, true, 'player-win');
        assert.equals(win2.morale, win1.morale, '勝利獎勵不變');
    });

    suite.test('首年年終守城大敗：人口與主將壽命上限不扣；次年守城、首年平時戰鬥照扣壽命；亂數用量相同', async () => {
        const run = async (year: number, defense: boolean) => {
            const session = makeSession(new MemoryStorageAdapter());
            assert.isTrue(await session.setLeadGeneral('lead-1'));
            (session as unknown as { _clock: { _state: { currentYear: number } } })._clock._state.currentYear = year;
            (session as unknown as { _yearEndDefenseYear: number })._yearEndDefenseYear = year - 1;
            let used = 0;
            session.setRandomSource(() => { used++; return 0.99; });
            const population = session.cityPopulation;
            const morale = session.cityMorale;
            const lifespan = () => (session.roster.find((g) => g.id === 'lead-1') as { maxLifespan?: number }).maxLifespan;
            const before = lifespan();
            await session.recordBattle(['lead-1'], 'enemy-win', {
                ...(defense ? { defense: { moraleOnVictory: 2, playerGeneralsDown: true } } : {}),
                hpRatioAfterBattle: { 'lead-1': 0 },
            });
            return { population: session.cityPopulation - population, morale: session.cityMorale - morale, lifespanLost: lifespan() !== before, used };
        };
        const first = await run(1, true);
        const second = await run(2, true);
        assert.equals(0, first.population);
        assert.isFalse(first.lifespanLost);
        assert.isTrue(first.morale < 0, '民心照扣');
        assert.equals(second.morale, first.morale);
        assert.isTrue(second.population < 0);
        assert.isTrue(second.lifespanLost);
        assert.equals(second.used, first.used);
        assert.isTrue((await run(1, false)).lifespanLost, '首年平時戰鬥照扣');
    });

    suite.test('第一次年終守城保護：不管第幾年；力竭、單挑被斬、單挑被擒三條路；第二次照常；讀檔後仍認得', async () => {
        type Cause = 'troop' | 'duel-slain' | 'duel-escape-failed';
        const open = async (adapter: MemoryStorageAdapter) => {
            const session = makeSession(adapter);
            session.setGeneralTemplates([{ id: 'lu-bu', name: 'lu-bu', cha: 90, luk: 80 } as unknown as GeneralConfig]);
            await session.setRivals(withNations(createRivalWorld(), (n) => (n.id === 'lvbu' ? { relation: -30 } : {})));
            assert.isTrue(await session.setLeadGeneral('lead-1'));
            session.setRandomSource(() => 0.5);
            return session;
        };
        const setYear = (session: GameSession, year: number) => {
            (session as unknown as { _clock: { _state: { currentYear: number } } })._clock._state.currentYear = year;
        };
        const lose = async (session: GameSession, cause: Cause) => {
            const killed = cause === 'duel-slain';
            await session.recordBattle(['lead-1'], 'enemy-win', {
                defense: { moraleOnVictory: 2, playerGeneralsDown: true },
                generalCaptures: [{ capturedFaction: Faction.Player, capturedGeneralId: 'lead-1', capturedTemplateId: null,
                    captorGeneralId: null, captorTemplateId: 'lu-bu', cause, tutorial: false, turn: 3 }],
                ...(cause === 'troop' ? {} : { duelOutcomes: [{ winner: Faction.Enemy, loser: Faction.Player,
                    winnerGeneralId: 'lu-bu', loserGeneralId: 'lead-1', killed, fled: !killed, tutorial: false }] }),
            });
        };
        const safe = (session: GameSession) => {
            const lead = session.roster.find((g) => g.id === 'lead-1') as { captivity?: unknown; status?: string } | undefined;
            return !!lead && !lead.captivity && lead.status !== 'dead';
        };
        for (const cause of ['troop', 'duel-slain', 'duel-escape-failed'] as const) {
            for (const year of [1, 2, 3, 7]) {
                const session = await open(new MemoryStorageAdapter());
                setYear(session, year);
                const morale = session.cityMorale;
                await lose(session, cause);
                assert.isTrue(safe(session), `第 ${year} 年第一次守城要保護 ${cause}`);
                assert.isTrue(session.cityMorale < morale, '民心照扣');
                setYear(session, year + 1);
                await lose(session, cause);
                assert.isFalse(safe(session), `第二次守城照常 ${cause}（第 ${year + 1} 年）`);
            }
            const adapter = new MemoryStorageAdapter();
            const first = await open(adapter);
            setYear(first, 2);
            await first.save();
            // 讀檔用的 session 不可先呼叫會自動存檔的設定（setRivals 會蓋掉舊檔）
            const reopen = async () => {
                const session = makeSession(adapter);
                session.setGeneralTemplates([{ id: 'lu-bu', name: 'lu-bu', cha: 90, luk: 80 } as unknown as GeneralConfig]);
                assert.isTrue(await session.load());
                session.setRandomSource(() => 0.5);
                return session;
            };
            const before = await reopen();
            assert.equals(0, before.yearEndDefenseYear);
            assert.equals(2, before.gameTime.currentYear);
            await lose(before, cause);
            assert.isTrue(safe(before), `守城前讀檔：仍是第一次 ${cause}`);
            await before.save();
            const after = await reopen();
            assert.equals(before.yearEndDefenseYear, after.yearEndDefenseYear);
            assert.isTrue(after.yearEndDefenseYear > 0, '守過的年份有存下來');
            setYear(after, 3);
            await lose(after, cause);
            assert.isFalse(safe(after), `守過後讀檔：不再保護 ${cause}`);
        }
    });

    suite.test('第一次年終守城大敗：人口不扣，不管第幾年；第二次大敗照扣人口；存讀後仍判得對', async () => {
        const open = async (adapter: MemoryStorageAdapter) => {
            const session = makeSession(adapter);
            assert.isTrue(await session.setLeadGeneral('lead-1'));
            session.setRandomSource(() => 0.99);
            return session;
        };
        const setYear = (session: GameSession, year: number) => {
            (session as unknown as { _clock: { _state: { currentYear: number } } })._clock._state.currentYear = year;
        };
        const rout = async (session: GameSession) => {
            const population = session.cityPopulation;
            await session.recordBattle(['lead-1'], 'enemy-win', {
                defense: { moraleOnVictory: 2, playerGeneralsDown: true },
                hpRatioAfterBattle: { 'lead-1': 0 },
            });
            return session.cityPopulation - population;
        };
        for (const year of [1, 2, 3, 7]) {
            const session = await open(new MemoryStorageAdapter());
            setYear(session, year);
            assert.equals(0, await rout(session), `第 ${year} 年第一次大敗不扣人口`);
            setYear(session, year + 1);
            assert.isTrue((await rout(session)) < 0, `第 ${year + 1} 年第二次大敗照扣人口`);
        }
        for (const year of [2, 5]) {
            const adapter = new MemoryStorageAdapter();
            const first = await open(adapter);
            setYear(first, year);
            await first.save();
            const reopen = async () => {
                const session = makeSession(adapter);
                assert.isTrue(await session.load());
                session.setRandomSource(() => 0.99);
                return session;
            };
            const before = await reopen();
            assert.equals(0, before.yearEndDefenseYear);
            assert.equals(0, await rout(before), `第 ${year} 年讀檔後仍是第一次大敗，不扣人口`);
            await before.save();
            const after = await reopen();
            assert.isTrue(after.yearEndDefenseYear > 0, '守過的年份有存下來');
            setYear(after, year + 1);
            assert.isTrue((await rout(after)) < 0, `守過後讀檔：第 ${year + 1} 年大敗照扣人口`);
        }
    });

    suite.test('設定檔：三檔依年度切換，起始第 1／3／5 年；壞檔用預設', () => {
        const real = parseYearEndDefenseConfig(readData('year-end-defense.json'));
        assert.equals(3, real.tiers.length);
        assert.equals('defense-tier-1', yearEndDefenseTierFor(1, real).encounterId);
        assert.equals('defense-tier-1', yearEndDefenseTierFor(2, real).encounterId);
        assert.equals('defense-tier-2', yearEndDefenseTierFor(3, real).encounterId);
        assert.equals('defense-tier-2', yearEndDefenseTierFor(4, real).encounterId);
        assert.equals('defense-tier-3', yearEndDefenseTierFor(5, real).encounterId);
        assert.equals('defense-tier-3', yearEndDefenseTierFor(30, real).encounterId);
        assert.equals(DEFAULT_YEAR_END_DEFENSE, parseYearEndDefenseConfig(null));
        assert.equals(DEFAULT_YEAR_END_DEFENSE, parseYearEndDefenseConfig({ tiers: [{ encounterId: '', fromYear: 0 }] }));
        const unsorted = parseYearEndDefenseConfig({ tiers: [{ encounterId: 'b', fromYear: 4 }, { encounterId: 'a', fromYear: 1 }] });
        assert.equals('a', yearEndDefenseTierFor(2, unsorted).encounterId);
    });

    suite.test('三檔遭遇都存在、都是守城類別，且一檔比一檔帶更多工兵', () => {
        const data = readData('encounters.json') as { encounters: Array<{ id: string; battleKind?: string; enemyInitialDeployment?: Array<{ type: string }> }> };
        const engineers: number[] = [];
        for (const tier of DEFAULT_YEAR_END_DEFENSE.tiers) {
            const enc = data.encounters.find((e) => e.id === tier.encounterId);
            assert.isTrue(!!enc, tier.encounterId);
            assert.equals('defense', enc!.battleKind);
            engineers.push((enc!.enemyInitialDeployment ?? []).filter((d) => d.type === 'engineer').length);
        }
        assert.isTrue(engineers[0] < engineers[1] && engineers[1] < engineers[2], engineers.join(','));
    });

    suite.test('本年是否欠守城：只有第 4 季且今年還沒打；打完後同年第 4 季要換年', () => {
        assert.isTrue(isYearEndDefenseDue({ currentYear: 1, currentSeason: 4 }, 0));
        assert.isTrue(!isYearEndDefenseDue({ currentYear: 1, currentSeason: 3 }, 0));
        assert.isTrue(!isYearEndDefenseDue({ currentYear: 2, currentSeason: 4 }, 2));
        assert.isTrue(isYearEndDefenseDue({ currentYear: 3, currentSeason: 4 }, 2));
        assert.isTrue(isYearEndRolloverPending({ currentYear: 2, currentSeason: 4 }, 2));
        assert.isTrue(!isYearEndRolloverPending({ currentYear: 3, currentSeason: 1 }, 2));
    });

    suite.test('最強鄰國：國力最高者的君主來攻；滅亡排除、有敵國時不挑同盟、現任君主優先', () => {
        const base = createRivalWorld();
        const first = strongestInvader(base);
        assert.equals('wei', first?.nationId);
        assert.equals('cao-cao', first?.generalId);
        assert.equals('魏', first?.nationName);

        const weiFallen = withNations(base, (n) => (n.id === 'wei' ? { fallen: true } : {}));
        assert.equals('yuan', strongestInvader(weiFallen)?.nationId);

        const weiAllied = withNations(base, (n) => (n.id === 'wei' ? { allied: true } : {}));
        assert.equals('yuan', strongestInvader(weiAllied)?.nationId);

        const allAllied = withNations(base, () => ({ allied: true }));
        assert.equals('wei', strongestInvader(allAllied)?.nationId, '全是同盟時仍挑最強');

        assert.equals('cao-pi', strongestInvader(base, { wei: 'cao-pi' })?.generalId);
        assert.equals(null, strongestInvader(withNations(base, () => ({ fallen: true }))));
    });

    suite.test('守城打完記下年份並存讀檔；一般戰鬥不記', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = makeSession(adapter);
        assert.equals(0, session.yearEndDefenseYear);
        await session.recordBattle(['lead-1'], 'player-win', {});
        assert.equals(0, session.yearEndDefenseYear, '一般戰鬥不算守城');
        await session.recordBattle(['lead-1'], 'enemy-win', { defense: { moraleOnVictory: 2, playerGeneralsDown: false } });
        assert.equals(session.gameTime.currentYear, session.yearEndDefenseYear, '輸了也算打過');
        await session.save();

        const reloaded = makeSession(adapter);
        assert.isTrue(await reloaded.load());
        assert.equals(session.gameTime.currentYear, reloaded.yearEndDefenseYear);
        assert.equals(0, normalizeYearEndDefenseYear(undefined));
        assert.equals(0, normalizeYearEndDefenseYear(-1));
        assert.equals(0, normalizeYearEndDefenseYear(1.5));
        assert.equals(4, normalizeYearEndDefenseYear(4));
        assert.isTrue(makeSession(new MemoryStorageAdapter()).createSnapshot(new Date(0)).resources?.yearEndDefenseYear === undefined);
    });

    suite.test('快進：年終守城沒打時停在原地，回報停下原因', async () => {
        let seasons = 0;
        const step = async () => { seasons += 1; return { unveilings: [], agingEvents: [] }; };
        const result = await fastForwardSeasons(step, () => false, 20, () => seasons >= 2);
        assert.equals(2, result.seasons);
        assert.equals('year-end-defense', result.reason);
        assert.contains(FAST_FORWARD_REASON_TEXT[result.reason], '守城');
        const blockedNow = await fastForwardSeasons(step, () => false, 20, () => true);
        assert.equals(0, blockedNow.seasons);
    });

    suite.test('大廳接線：第 4 季結束先開打守城、打完回大廳自動換年、結算窗不可重打', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(lobby.includes('if (this._isYearEndDefenseDue()) {'));
        assert.isTrue(lobby.includes('void this._resumeYearEndRollover();'));
        assert.isTrue(lobby.includes('() => services().session.seasonGateStageId() !== null || this._isYearEndDefenseDue());'));
        const bridge = readFileSync(join(__dirname, '..', 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes('setReplayAllowed?.(this.ctx.ctrl?.state.siegeDefender !== Faction.Player && !this.ctx.personalSortie)'));
    });

    suite.test('年終守城先停在編制頁：確認才開打、開打前關自動代打、取消會清掉', () => {
        const lobby = readLobbySceneSources();
        const start = lobby.slice(lobby.indexOf('private async _startYearEndDefense()'), lobby.indexOf('private async _launchYearEndDefense('));
        assert.isTrue(start.includes('await this._openFirstBattleLoadout();'));
        assert.isFalse(start.includes('switchScene('), '準備頁之前不能直接切戰場');
        const launch = lobby.slice(lobby.indexOf('private async _launchYearEndDefense('), lobby.indexOf('private async _resumeYearEndRolloverEarly('));
        assert.isTrue(launch.includes('saveBattleControlPrefs({ autoPlay: false })'));
        assert.isTrue(lobby.includes('onSortieCancelled: () => { scene._yearEndPrep = null; }'));
    });

    suite.test('守城回大廳換年不等全部背景面板：換年用面板 id 都在掛載清單、且先補建再換年（PROG-2-10163）', () => {
        const lobby = readLobbySceneSources();
        for (const id of YEAR_END_RESUME_MOUNT_IDS) {
            assert.isTrue(lobby.includes(`{ id: '${id}'`), `背景掛載清單缺 ${id}`);
        }
        assert.isTrue(lobby.includes('void this._resumeYearEndRolloverEarly(scheduler);'));
        const early = lobby.indexOf('void this._resumeYearEndRolloverEarly(scheduler);');
        assert.isTrue(early > 0 && early < lobby.indexOf('await scheduler.runAll('), '提早換年必須在 runAll 之前啟動');
    });

    return suite;
}
