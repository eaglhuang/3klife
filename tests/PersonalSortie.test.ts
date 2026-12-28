/** 大地圖出征「親自指揮」（?personalSortie=1）：勝敗只套一次、只有這條抓得到俘虜、撤退不退次數 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { setRuntimeEncounter } from '../assets/scripts/battle/views/BattleSceneLoader';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { captiveCandidateIds, parseCaptureChance, rollCapture } from '../assets/scripts/core/systems/EncounterCaptive';
import { buildPersonalSortieEncounter, personalSortieFlagged, personalSortieLines } from '../assets/scripts/core/systems/PersonalSortie';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { campaignSortiesUsed, recordCampaignSortie } from '../assets/scripts/core/systems/RivalCampaignQuota';
import { autoResolveBattle, NATION_DEFS, normalizeRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { cityZhFallback } from '../assets/scripts/core/world/CityZhNames';
import { PLAYER_LORD_ID } from '../assets/scripts/core/world/WorldEventContract';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';
import { campaignBoard } from '../assets/scripts/ui/coreux/CampaignLayout';
import { sortie } from '../assets/scripts/ui/coreux/CampaignModel';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { campaignHostOf, type LobbyRivalContext } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import captureRulesJson from '../assets/resources/data/capture-rules.json';
import generalsJson from '../assets/resources/data/generals.json';
import rosters from '../assets/resources/data/rival-rosters.json';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
const GENERALS = generalsJson as unknown as GeneralConfig[];
const lead = { ...GENERALS.find((g) => g.id === 'zhang-fei')!, faction: 'player' } as unknown as GeneralConfig;

async function newSession(): Promise<{ s: GameSession; storage: MemoryStorageAdapter }> {
    const storage = new MemoryStorageAdapter();
    const s = new GameSession(3);
    s.setRosterStore(new InMemoryRosterStore([{ ...lead }]));
    s.setSaveService(new PlayerSaveService(storage));
    await s.setRivals(s.rivals);
    return { s, storage };
}
const used = (s: GameSession): number => campaignSortiesUsed(s.rivals, s.gameTime.totalSeasonsElapsed);
const nation = (s: GameSession, id = 'wei') => s.rivals.nations.find((n) => n.id === id)!;
const cityOwner = (s: GameSession, id: string): string => (s as any)._sortieCities()[id].ownerId;
const plan = (s: GameSession, id = 'wei'): EncounterConfig => s.planPersonalSortie(id)!;
const fight = (s: GameSession, e: EncounterConfig, result: 'player-win' | 'enemy-win' | 'draw', claim = 'battle-1', withdrawn = false) =>
    s.recordBattle(['zhang-fei'], result, { battleClaimId: claim, stageId: e.id, personalSortie: { ...e.personalSortie!, withdrawn } });

async function bothMaps(run: () => Promise<void>): Promise<void> {
    for (const on of [true, false]) {
        setWorldTableOnForTest(on);
        try { await run(); } finally { setWorldTableOnForTest(null); }
    }
}

function context(s: GameSession, command?: LobbyRivalContext['commandSortie']): LobbyRivalContext {
    let gold = 0;
    return {
        node: null as never, session: () => s, lookup: (k: string) => k, bringToFront: () => undefined, nameOf: (id: string) => id,
        gold: () => gold, spendGold: () => true, grantGold: (n: number) => { gold += n; }, random: () => 0.5,
        openDomestic: () => undefined, refresh: () => undefined, commandSortie: command,
    } as LobbyRivalContext;
}

async function withFlag<T>(search: string, run: () => T | Promise<T>): Promise<T> {
    const g = globalThis as any;
    const before = Object.getOwnPropertyDescriptor(g, 'location');
    Object.defineProperty(g, 'location', { value: { search }, configurable: true, writable: true });
    setPreviewUrlSwitches(true);
    try { return await run(); } finally {
        setPreviewUrlSwitches(false);
        if (before) Object.defineProperty(g, 'location', before); else delete g.location;
    }
}

/** 真的戰場控制器＋真的結算橋接；俘虜走 _captureEnemyGeneral 原流程 */
async function bridgeSettle(s: GameSession, e: EncounterConfig, results: readonly string[], retreated = false, chance = 100, fieldCaptured = false): Promise<void> {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('zhang-fei', Faction.Player), g(e.enemyGeneralId, Faction.Enemy));
    (ctrl as any).finishSortie = () => ({ lostTroops: 0, foodSpent: 0, troopsDeployed: 0, troopsReturned: 0 });
    const ctx = createBattleSceneContext();
    Object.assign(ctx, { ctrl, pg: ctrl.state.playerGeneral, eg: ctrl.state.enemyGeneral, encounterId: e.id, personalSortie: e.personalSortie });
    const bridge = new BattleUIBridge(ctx, {});
    bridge.battleRewardSeed = 77;
    bridge._lastEndedPayload = { result: results[0], retreated };
    if (fieldCaptured) bridge.generalCaptures.push({ capturedFaction: Faction.Enemy, capturedGeneralId: e.enemyGeneralId, cause: 'duel-slain', tutorial: false, turn: 1 });
    setRuntimeEncounter(e);
    const loader = ServiceLoader.getInstance();
    const original = ServiceLoader.getInstance;
    const fake = Object.create(loader, {
        session: { value: s },
        resource: { value: { loadJson: async (path: string) => (path === 'data/generals' ? GENERALS : path === 'data/capture-rules' ? { captureChancePercent: chance } : { encounters: [] }) } },
    });
    ServiceLoader.getInstance = (() => fake) as never;
    try {
        for (const result of results) {
            bridge._settleRosterBattle(result);
            await new Promise<void>((r) => setTimeout(r, 40));
        }
    } finally { ServiceLoader.getInstance = original; setRuntimeEncounter(undefined); }
}

export function createPersonalSortieSuite(): TestSuite {
    const suite = new TestSuite('PersonalSortie 親自指揮出征');

    suite.test('開關預設關：沒有第二條路；交給部下的結果與自動結算逐欄相同', async () => {
        assert.isFalse(personalSortieFlagged());
        const { s } = await newSession();
        const host = campaignHostOf(context(s, async () => true), () => undefined);
        assert.isTrue(host.command === undefined && host.canCommand === undefined);
        const before = s.rivals;
        const fighters = s.rivalBattleSquad();
        const want = normalizeRivalWorld(recordCampaignSortie(autoResolveBattle(before, 'wei', fighters, () => 0.5).world, 'wei', s.gameTime.totalSeasonsElapsed));
        await sortie(host, 'wei');
        assert.equals(JSON.stringify(want), JSON.stringify(s.rivals));
        await withFlag('?personalSortie=1', async () => {
            const { s: other } = await newSession();
            const flagged = campaignHostOf(context(other, async () => true), () => undefined);
            assert.isTrue(flagged.canCommand!('wei'));
            await sortie(flagged, 'wei');
            assert.equals(JSON.stringify(want), JSON.stringify(other.rivals));
        });
    });

    suite.test('奪回失城：結算寫「奪回了{城名}」；打敵方本來的城仍寫「攻下」', () => withFlag('?personalSortie=1&rivalGrowth=1', async () => {
        const zh = (_k: string, text: string, ...args: (string | number)[]) => args.reduce<string>((out, v, i) => out.replace(`{${i}}`, String(v)), text);
        setWorldTableOnForTest(true); // 失城只記在大地圖的城表裡
        try {
            for (const retake of [true, false]) {
                const { s } = await newSession();
                await s.setRivals({ ...s.rivals, nations: s.rivals.nations.map((n) => ({ ...n, troops: 10 })) });
                const cityId = plan(s).personalSortie!.cityId;
                const inner = s as any;
                if (retake) inner._worldSave = { ...inner._worldSave, worldCities: inner._sortieCities(), worldWars: [{ cityId, attackerId: 'wei', defenderId: PLAYER_LORD_ID, outcome: 'captured', endSeason: 0 }] };
                const r = (await fight(s, plan(s), 'player-win')).personalSortie!;
                assert.equals(cityId, r.cityId);
                assert.equals(`${retake ? '奪回了' : '攻下'}${cityZhFallback(cityId)}`, personalSortieLines(r, zh)[0]);
            }
        } finally { setWorldTableOnForTest(null); }
    }));

    suite.test('交給部下：打贏也不抓俘虜', async () => {
        const { s } = await newSession();
        await s.setRivals({ ...s.rivals, nations: s.rivals.nations.map((n) => ({ ...n, troops: 10 })) });
        const r = await sortie(campaignHostOf(context(s), () => undefined), 'wei');
        assert.isTrue(r!.win);
        assert.equals(0, s.prison.pending.length);
    });

    suite.test('確認窗：開了才有三顆鈕並寫明打輸與撤退；各尺寸不出界不重疊', () => {
        const t = rivalText();
        const nations = new GameSession(3).rivals.nations.map((n) => ({ ...n, allied: true }));
        const base = { nations, leader: () => ({ id: 'cao-cao', name: '公孫瓚' }), selected: 'wei', scroll: 0, gold: 0, squad: [{ id: 'a', name: '關羽', str: 9, int: 9, lea: 9 }, { id: 'b', name: '張飛', str: 9, int: 9, lea: 9 }, { id: 'c', name: '趙雲', str: 9, int: 9, lea: 9 }], left: 2, wanted: null, note: '' };
        const off = campaignBoard(1920, 1080, { ...base, confirming: true }, t).items;
        assert.isFalse(JSON.stringify(off).includes('BtnConfirmAlt') || JSON.stringify(off).includes('親自'));
        const errors = UX_TEST_SIZES.flatMap((size) => [undefined, 1, 1.15].flatMap((enemyFactor) => {
            const under = campaignBoard(size.w, size.h, { ...base, enemyFactor, confirming: false }, t, size.insets).items.length;
            const { frame, items } = campaignBoard(size.w, size.h, { ...base, enemyFactor, confirming: true, command: true }, t, size.insets);
            const text = JSON.stringify(items);
            for (const word of ['交給部下', '親自指揮', '主將可能被擒', '撤退也算']) assert.isTrue(text.includes(word), word);
            const main = items.find((i) => i.k === 'button' && i.name === 'BtnRivalMain') as any;
            const alt = items.find((i) => i.k === 'button' && i.name === 'BtnConfirmAlt') as any;
            const hit = alt.x < main.x + main.w && main.x < alt.x + alt.w && alt.y < main.y + main.h && main.y < alt.y + alt.h;
            const box = items.filter((i) => i.k === 'box' && i.style === 'row').pop() as any;
            return [...checkUxScreen(size, frame, items.slice(under)), ...(hit ? [`${size.w}x${size.h} 疊到主鈕`] : []), ...(box.y < frame.safe.y ? [`${size.w}x${size.h} 超出上緣`] : [])];
        }));
        assert.equals('', Array.from(new Set(errors)).join('\n'));
    });

    suite.test('敵方設定：固定、君主不在可抓名單、每一家都產得出', async () => {
        const { s } = await newSession();
        assert.equals(JSON.stringify(plan(s)), JSON.stringify(plan(s)));
        assert.equals('zhang-fei', plan(s).playerGeneralId);
        for (const def of NATION_DEFS) {
            const officerIds = (rosters.nations as any)[def.id]?.generals ?? [];
            for (const lastCity of [true, false]) {
                const e = buildPersonalSortieEncounter({ nationId: def.id, cityId: 'xuchang', season: 1, officerIds, rulerIds: [def.leaderId], lastCity, road: 'ferry', seed: 'x' });
                assert.isTrue(GENERALS.some((g) => g.id === e.enemyGeneralId), e.enemyGeneralId);
                assert.isFalse(captiveCandidateIds(e, e.enemyGeneralId).includes(def.leaderId), def.id);
                assert.isTrue(e.battleKind === 'field' && e.allowQuickResolve === 'never');
            }
        }
        const alone = buildPersonalSortieEncounter({ nationId: 'gongsunzan', cityId: 'xuchang', season: 1, officerIds: ['gongsun-zan'], rulerIds: ['gongsun-zan'], lastCity: false, seed: 'x' });
        assert.equals('', captiveCandidateIds(alone, 'gongsun-zan').join());
    });

    suite.test('勝：占下指定的城、記一次、獎勵一次、不記通關；讀回來一致；重複回報不再動', async () => bothMaps(async () => {
        const { s, storage } = await newSession();
        const e = plan(s);
        const { cityId } = e.personalSortie!;
        const troops = nation(s).troops;
        assert.equals(0, used(s), '開戰前不扣');
        const first = await fight(s, e, 'player-win');
        assert.equals(cityId, first.personalSortie!.cityId);
        assert.isTrue(!!first.aftermath, '戰場獎勵照給');
        assert.equals('player', cityOwner(s, cityId));
        assert.equals(1, used(s));
        assert.equals(troops - Math.round(troops * 0.3), nation(s).troops);
        assert.isFalse(s.clearedStageIds.includes(e.id));
        const snap = JSON.stringify([s.rivals, (s as any)._worldSave, (s as any)._cityOwnerCode, s.military, s.roster]);
        const again = await fight(s, e, 'player-win');
        assert.isTrue(again.personalSortie === undefined && again.aftermath === undefined);
        assert.equals(snap, JSON.stringify([s.rivals, (s as any)._worldSave, (s as any)._cityOwnerCode, s.military, s.roster]));
        const back = new GameSession(3);
        back.setRosterStore(new InMemoryRosterStore([]));
        back.setSaveService(new PlayerSaveService(storage));
        await back.load();
        assert.equals('player', cityOwner(back, cityId));
        assert.equals(1, used(back));
    }));

    suite.test('敗：城不換、敵兵 -10%、次數照記；撤退與平手：敵兵不損、次數照記', async () => bothMaps(async () => {
        for (const [result, withdrawn, loss] of [['enemy-win', false, 0.1], ['enemy-win', true, 0], ['draw', false, 0]] as const) {
            const { s } = await newSession();
            const e = plan(s);
            const before = nation(s);
            const r = await fight(s, e, result, 'battle-1', withdrawn);
            assert.equals(undefined, r.personalSortie!.cityId);
            assert.equals('wei', cityOwner(s, e.personalSortie!.cityId));
            assert.equals(before.troops - Math.round(before.troops * loss), nation(s).troops);
            assert.equals(before.territories, nation(s).territories);
            assert.equals(1, used(s));
        }
    }));

    suite.test('次數用完就不能再開', async () => {
        const { s } = await newSession();
        for (let i = 0; plan(s); i++) await fight(s, plan(s), 'enemy-win', `battle-${i}`);
        assert.equals(null, s.planPersonalSortie('shu'));
    });

    suite.test('出征途中換季：結果照套、不佔新一季次數；城已換人或那家沒了就什麼都不改', async () => bothMaps(async () => {
        const { s } = await newSession();
        const e = plan(s);
        const old = { ...e, personalSortie: { ...e.personalSortie!, season: e.personalSortie!.season - 1 } };
        await fight(s, old, 'player-win');
        assert.equals('player', cityOwner(s, e.personalSortie!.cityId));
        assert.equals(0, used(s));

        // 同一座城已經是玩家的：另一場編號也不能再領一次
        const world = JSON.stringify(s.rivals);
        const stale = await fight(s, e, 'player-win', 'battle-2');
        assert.equals(true, stale.personalSortie!.stale);
        assert.equals(world, JSON.stringify(s.rivals));

        const shu = plan(s, 'shu');
        await s.setRivals({ ...s.rivals, nations: s.rivals.nations.map((n) => (n.id === 'shu' ? { ...n, fallen: true } : n)) });
        assert.equals(true, (await fight(s, shu, 'player-win', 'battle-3')).personalSortie!.stale);
        assert.equals(0, used(s));
    }));

    suite.test('真的換一季再結算也不出錯', async () => bothMaps(async () => {
        const { s } = await newSession();
        const e = plan(s);
        await s.advanceSeason();
        const r = await fight(s, e, 'player-win');
        assert.isTrue(!!r.personalSortie);
        assert.equals(0, used(s));
    }));

    suite.test('戰場結算橋接：勝抓一名非君主俘虜；同一場重複回報不抓第二人', async () => {
        const { s } = await newSession();
        const e = plan(s);
        await bridgeSettle(s, e, ['player-win', 'player-win']);
        const held = s.prison.pending.map((p) => p.record.targetUid);
        assert.equals(1, held.length, held.join());
        assert.isTrue(e.captiveGeneralIds!.includes(held[0]) && held[0] !== 'cao-cao');
        assert.equals('player', cityOwner(s, e.personalSortie!.cityId));
        assert.equals(1, used(s));
    });

    suite.test('戰場結算橋接：撤退沒有俘虜、敵兵不損、次數照記', async () => {
        const { s } = await newSession();
        const troops = nation(s).troops;
        await bridgeSettle(s, plan(s), ['enemy-win'], true);
        assert.equals(0, s.prison.pending.length);
        assert.equals(troops, nation(s).troops);
        assert.equals(1, used(s));
    });

    suite.test('勝：另給自動結算那一筆出征黃金，重複回報與重開都不多給；敗與撤退沒有', async () => bothMaps(async () => {
        for (const [result, withdrawn] of [['player-win', false], ['enemy-win', false], ['enemy-win', true], ['draw', false]] as const) {
            const { s, storage } = await newSession();
            let purse = 0;
            const wallet = { gold: () => purse, spend: () => true, grant: (n: number) => { purse += n; } };
            (s as any)._missionWallet = wallet;
            const want = result === 'player-win' ? autoResolveBattle(s.rivals, 'wei', [{ name: 'x', str: 9999, int: 9999, lea: 9999 }], () => 0.5).goldReward : 0;
            const r = await fight(s, plan(s), result, 'battle-1', withdrawn);
            assert.equals(want, r.personalSortie!.gold ?? 0);
            assert.equals(want + (r.aftermath?.gold ?? 0), purse, result);
            const after = purse;
            await fight(s, plan(s) ?? ({ id: 'x', personalSortie: { nationId: 'wei', cityId: 'xuchang', season: 0 } } as never), result, 'battle-1', withdrawn);
            assert.equals(after, purse, '同一場重複結算');
            const back = new GameSession(3);
            back.setRosterStore(new InMemoryRosterStore([{ ...lead }]));
            back.setSaveService(new PlayerSaveService(storage));
            await back.load();
            (back as any)._missionWallet = wallet;
            await back.recordBattle(['zhang-fei'], result, { battleClaimId: 'battle-1', personalSortie: { nationId: 'wei', cityId: 'xuchang', season: 0, withdrawn } });
            assert.equals(after, purse, '重開後同一場');
        }
    }));

    suite.test('親自指揮用不到假消息：不消耗，下一次自動出征才用掉', async () => bothMaps(async () => {
        for (const believed of [true, false]) {
            const { s, storage } = await newSession();
            const season = s.gameTime.totalSeasonsElapsed;
            (s as any)._rumorAftermath.set('wei', { nationId: 'wei', season, believed });
            const factor = s.rumorEnemyFactor('wei');
            await fight(s, plan(s), 'enemy-win');
            assert.equals(believed, s.rumorAftermathOf('wei'));
            assert.equals(factor, s.rumorEnemyFactor('wei'));
            const back = new GameSession(3);
            back.setRosterStore(new InMemoryRosterStore([{ ...lead }]));
            back.setSaveService(new PlayerSaveService(storage));
            await back.load();
            assert.equals(believed, back.rumorAftermathOf('wei'), '重開後還在');
            const host = campaignHostOf(context(s), () => undefined);
            await sortie(host, 'wei');
            assert.equals(undefined, s.rumorAftermathOf('wei'), '自動結算照舊用掉');
        }
    }));

    suite.test('抓人機率 40%：同一份存檔同一場固定，不動主亂數', async () => {
        assert.equals(40, parseCaptureChance(captureRulesJson));
        assert.equals(40, parseCaptureChance(null));
        const rolls = Array.from({ length: 2000 }, (_, i) => rollCapture('save-a', `battle-${i}`, 40));
        assert.equals(rolls.join(), rolls.map((_, i) => rollCapture('save-a', `battle-${i}`, 40)).join());
        const rate = rolls.filter(Boolean).length / rolls.length;
        assert.isTrue(rate > 0.36 && rate < 0.44, String(rate));
        await withFlag('?personalSortie=1', async () => {
            const taken: number[] = [];
            for (let i = 0; i < 2; i++) {
                const { s } = await newSession();
                await bridgeSettle(s, plan(s), ['player-win'], false, 40);
                taken.push(s.prison.pending.length);
                assert.equals(rollCapture(s.clanUuid, 'battle-77', 40) ? 1 : 0, s.prison.pending.length);
            }
            const { s: none } = await newSession();
            await bridgeSettle(none, plan(none), ['player-win'], false, 0);
            assert.equals(0, none.prison.pending.length, '沒擲中不抓、也不遞補下一位');
            const { s: field } = await newSession();
            const e = plan(field);
            await bridgeSettle(field, e, ['player-win'], false, 0, true);
            assert.equals(e.enemyGeneralId, field.prison.pending[0]?.record.targetUid, '戰場上生擒的照抓');
        });
    });

    suite.test('放走的名聲同一人只給一次（開關關著照舊）；重開後仍記得', async () => {
        const target = GENERALS.find((g) => g.id === 'cao-ren') ?? GENERALS.find((g) => g.id !== 'zhang-fei')!;
        for (const on of [true, false]) {
            const run = async () => {
                const { s, storage } = await newSession();
                const first = await s.capturePrisoner(target);
                const fame = first!.options.releaseFame;
                assert.isTrue(fame > 0);
                assert.equals(fame, (await s.resolvePrisoner(target.id, 'release'))!.fameGained);
                await s.save();
                const back = new GameSession(3);
                back.setRosterStore(new InMemoryRosterStore([{ ...lead }]));
                back.setSaveService(new PlayerSaveService(storage));
                await back.load();
                const again = await back.capturePrisoner(target);
                assert.equals(on ? 0 : fame, again!.options.releaseFame);
                assert.equals(on ? 0 : fame, (await back.resolvePrisoner(target.id, 'release'))!.fameGained);
                assert.equals(on ? fame : fame * 2, back.prison.fame);
            };
            if (on) await withFlag('?personalSortie=1', run); else await run();
        }
    });

    return suite;
}
