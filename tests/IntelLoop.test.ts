/**
 * 情報循環：假消息換季見分曉（看得到、撲空得到、影響一場出征、存讀仍在）；沒放消息時什麼都不發生。
 */
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, type RivalSeasonEventsPayload } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld, autoResolveBattle } from '../assets/scripts/core/systems/RivalNations';
import { EMPTY_WORLD_STAGE_SAVE } from '../assets/scripts/core/systems/WorldStageTypes';
import { buyIntel, rumorEnemyFactorOf, RUMOR_TUNING } from '../assets/scripts/core/systems/IntelService';
import { intelFollowup, rumorOutcomeLine } from '../assets/scripts/core/systems/RumorOutcome';
import { validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { campaignBriefing, campaignHostOf, type LobbyRivalContext } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import { sortie } from '../assets/scripts/ui/coreux/CampaignModel';
import { falseIntelBody } from '../assets/scripts/ui/coreux/IntelShopPopups';
import { falseIntelFlagged } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { runWorldLordSeason } from '../assets/scripts/core/world/WorldLordSeason';
import { campaignBoard } from '../assets/scripts/ui/coreux/CampaignLayout';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const tr = (_k: string, zhTW: string, ...args: string[]) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), zhTW);

async function hostile(believed?: boolean): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    const world = createRivalWorld();
    await session.setRivals({ nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, atWar: true, relation: -100, troops: 50000, resources: { food: 99999, gold: 99999, fame: 50, intel: 100 } } : n)) });
    session.setRandomSource(() => 0);
    if (believed !== undefined) session.falseIntel.set('wei', { ok: true, nationId: 'wei', season: session.nextSeasonIndex, believed });
    return session;
}

/** 換季並回傳這一季來犯的勢力 */
async function season(session: GameSession): Promise<string[]> {
    setWorldTableOnForTest(false); // 舊式來攻只在大地圖關著時發生
    const raiders: string[] = [];
    session.setEventEmitter({ emit: (name: string, payload: unknown) => {
        if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) raiders.push(...(payload as RivalSeasonEventsPayload).events.map((e) => e.nationId));
    } });
    try { await session.advanceSeason(); } finally { setWorldTableOnForTest(null); }
    return raiders;
}

/** 本季對魏放過假消息且對方信了：開出征頁的 host、畫出確認窗、打一場。
 *  測試環境 PREVIEW=false，開旗標的情況照 campaignHostOf 的接法把 enemyFactor 掛上去 */
async function campaignRun(flagged: boolean) {
    const session = await hostile(true);
    await season(session);
    const ctx = { session: () => session, gold: () => 0, grantGold: () => {}, random: () => 0.5, nameOf: () => undefined, lookup: undefined } as unknown as LobbyRivalContext;
    const real = campaignHostOf(ctx, () => {});
    const host = flagged ? { ...real, enemyFactor: (id: string) => session.rumorEnemyFactor(id) } : real;
    const troops = session.rivals.nations.find((n) => n.id === 'wei')!.troops;
    let enemyStrength = -1;
    const state = { nations: host.world().nations, leader: (id: string) => ({ id, name: '曹操' }), selected: 'wei', scroll: 0, gold: 0, squad: [{ id: 'a', name: '甲', str: 50, int: 50, lea: 50 }], left: null, wanted: null, confirming: true, note: '' };
    const draw = (enemyFactor?: number) => campaignBoard(1920, 1080, { ...state, ...(enemyFactor === undefined ? {} : { enemyFactor }) }, rivalText()).items;
    const items = draw(host.enemyFactor?.('wei'));
    await sortie({ ...host, squad: () => state.squad, sortiesLeft: () => null, recordBattle: (_s, _id, b) => { enemyStrength = b.enemyStrength; }, setWorld: async () => {} }, 'wei');
    return { host, troops, items, plain: draw(), enemyStrength, text: items.flatMap((d) => (d.k === 'text' ? [d.text] : [])).join('|') };
}

export function createIntelLoopSuite(): TestSuite {
/** 局勢種子固定（新局是隨機的，有些局 100 季沒人宣戰） */
function pinSili(session: GameSession): void {
    Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-intel-a' });
}

    const suite = new TestSuite('IntelLoop（情報→假消息→出征→結果）');

    suite.test('沒放假消息：沒有結果、倍率 1、來犯照舊、不多存欄位', async () => {
        const session = await hostile();
        assert.isTrue((await season(session)).includes('wei'), '前提：魏國來犯');
        assert.equals(0, session.consumeRumorOutcomes().length);
        assert.equals(1, session.rumorEnemyFactor('wei'));
        assert.isTrue(session.createSnapshot(new Date(0)).falseIntel === undefined);
    });

    suite.test('信了：來犯撲空、玩家看得到、出征時敵方鬆懈；存讀仍在；下一季失效', async () => {
        setV66Switch('rumorHold', true);
        try {
            const session = await hostile(true);
            assert.isFalse((await season(session)).includes('wei'));
            const [outcome] = session.consumeRumorOutcomes();
            assert.isTrue(outcome.believed && outcome.foiled.includes('attack'));
            assert.isTrue(rumorOutcomeLine(outcome, '曹操', tr, 'zh-TW').startsWith('曹操信了假消息，原本衝著你的來犯'));
            assert.equals(RUMOR_TUNING.believedEnemyFactor, session.rumorEnemyFactor('wei'));
            const again = new GameSession();
            again.setAutoSave(false);
            await again.applySnapshot(validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))))));
            assert.equals(true, again.rumorAftermathOf('wei'));
            assert.equals(0, again.falseIntel.size);
            await again.advanceSeason();
            assert.equals(1, again.rumorEnemyFactor('wei'));
        } finally { setV66Switch('rumorHold', null); }
    });

    suite.test('rumorHold 關著（預設）：上當的諸侯照樣來犯，和 v65 相同', async () => {
        assert.isTrue((await season(await hostile(true))).includes('wei'));
    });

    suite.test('識破：照樣來犯，出征時敵方戒備；打過一場就失效', async () => {
        const session = await hostile(false);
        assert.isTrue((await season(session)).includes('wei'));
        assert.isFalse(session.consumeRumorOutcomes()[0].believed);
        assert.equals(RUMOR_TUNING.exposedEnemyFactor, session.rumorEnemyFactor('wei'));
        const battle = autoResolveBattle(session.rivals, 'wei', [], () => 0.5, session.rumorEnemyFactor('wei'));
        assert.equals(Math.round(session.rivals.nations.find((n) => n.id === 'wei')!.troops * RUMOR_TUNING.exposedEnemyFactor), battle.enemyStrength);
        session.recordRivalCampaign([], 'wei', battle);
        assert.equals(1, session.rumorEnemyFactor('wei'));
    });

    suite.test('大地圖開著：上當的諸侯這一季不向玩家宣戰，其他照舊', () => {
        setWorldTableOnForTest(true);
        try {
            let found = '';
            let state: Pick<ReturnType<typeof runWorldLordSeason>, 'world' | 'saved'> = { world: createRivalWorld(), saved: {} };
            for (let n = 1; n <= 120 && !found; n++) {
                const run = (hold?: { lords: Set<string>; held: Set<string> }) => runWorldLordSeason(state.world, state.saved, 'sili', n, 'k', hold);
                const out = run();
                const raid = out.events.find((e) => e.kind === 'warDeclared' && e.targetLordId === 'player');
                if (raid) {
                    found = raid.lordId;
                    const hold = { lords: new Set([found]), held: new Set<string>() };
                    assert.isFalse(run(hold).events.some((e) => e.kind === 'warDeclared' && e.lordId === found && e.targetLordId === 'player'));
                    assert.isTrue(hold.held.has(found));
                }
                state = { world: out.world, saved: out.saved };
            }
            assert.isTrue(!!found, '前提：有諸侯向玩家宣戰');
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('宣戰預演＝換季真的發生；預演不改任何狀態、不抽本局亂數', async () => {
        setWorldTableOnForTest(true);
        try {
            const session = new GameSession();
            session.setAutoSave(false);
            await session.setRivals(createRivalWorld());
            pinSili(session); // 這個根據地會被宣戰
            let draws = 0;
            session.setRandomSource(() => { draws++; return 0.5; });
            let declared = 0;
            for (let n = 0; n < 100; n++) {
                const before = JSON.stringify(session.createSnapshot(new Date(0)));
                const at = draws;
                const predicted = Array.from(session.previewLordRaiders()).sort();
                assert.equals(at, draws, '預演抽了亂數');
                const now = session.createSnapshot(new Date(0)) as unknown as Record<string, unknown>;
                const was = JSON.parse(before) as Record<string, unknown>;
                assert.equals('', Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k])).join(), '預演改了狀態');
                await session.advanceSeason();
                const happened = session.peekLordWorldEvents().flatMap((e) => (e.kind === 'warDeclared' && e.targetLordId === 'player' ? [e.lordId] : [])).sort();
                assert.equals(happened.join(), predicted.join(), `第 ${session.gameTime.totalSeasonsElapsed} 季`);
                declared += happened.length;
            }
            assert.isTrue(declared > 0, '前提：100 季內有諸侯向玩家宣戰');
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('要宣戰的諸侯：120 檔說得出開戰、60 檔只說敵意、25 檔只說有動靜', () => {
        const nations = createRivalWorld().nations;
        const buy = (tierId: string, season: number) => {
            const r = buyIntel({ nationId: 'wei', tierId, nextSeason: season, nations, save: EMPTY_WORLD_STAGE_SAVE, wallet: { spend: () => true }, raiders: new Set(['wei']) });
            if (!r.ok) throw new Error(r.reason);
            return r.report;
        };
        const spy = buy('spy', 5);
        assert.isTrue(spy.direction === 'hostile' && spy.kinds!.includes('war') && spy.actions!.some((a) => a.kind === 'war' && a.targetNationId === 'player'));
        let hostile = 0;
        for (let season = 1; season <= 40; season++) {
            const scout = buy('scout', season);
            assert.isTrue(scout.kinds === undefined && scout.actions === undefined);
            if (scout.direction === 'hostile') hostile++;
            assert.isTrue(['moving', 'unknown'].includes(buy('rumor', season).direction));
        }
        assert.isTrue(hostile > 25, '60 檔大多說得出敵意');
    });

    suite.test('假消息結果進季報', async () => {
        const session = await hostile(true);
        setWorldTableOnForTest(false);
        try {
            const payload = await session.advanceSeason();
            const actions = payload.seasonReportSections?.find((x) => x.id === 'actions')?.lines ?? [];
            assert.isTrue(actions.some((l) => l.includes('信了假消息')), actions.join('/'));
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('打聽到要打你：下一季說得出來了、被搶先、或沒動；沒打聽就不提', async () => {
        setWorldTableOnForTest(true);
        try {
            const session = new GameSession();
            session.setAutoSave(false);
            await session.setRivals(createRivalWorld());
            pinSili(session);
            session.setRandomSource(() => 0.5);
            const follow = () => session.consumeRumorOutcomes().filter((o) => o.followup);
            let came = false;
            for (let n = 0; n < 100 && !came; n++) {
                const [raider] = Array.from(session.previewLordRaiders());
                const season = session.nextSeasonIndex;
                if (raider) session.intelMemo.set(`${season}|${raider}`, { tierId: 'spy', own: [], lines: [], report: { nationId: raider, season, tierId: 'spy', reliable: true, direction: 'hostile', kinds: ['war'] } });
                await session.advanceSeason();
                const lines = follow();
                if (!raider) { assert.equals(0, lines.length); continue; }
                assert.equals(`${raider}:came`, lines.map((o) => `${o.nationId}:${o.followup}`).join());
                assert.equals('果然，曹操出兵打來了。', rumorOutcomeLine(lines[0], '曹操', tr, 'zh-TW'));
                came = true;
            }
            assert.isTrue(came, '前提：100 季內有諸侯宣戰');
        } finally { setWorldTableOnForTest(null); }
        assert.equals('preempted', intelFollowup('war', false, true));
        assert.equals('stayed', intelFollowup('war', false, false));
        assert.isTrue(intelFollowup('hostile', false, true) === undefined);
    });

    suite.test('信了假消息但整季沒出征：下一季交代過期；出征用掉就不提', async () => {
        setWorldTableOnForTest(true);
        try {
            for (const sortied of [false, true]) {
                const session = new GameSession();
                session.setAutoSave(false);
                await session.setRivals(createRivalWorld());
                session.setRandomSource(() => 0.5);
                session.falseIntel.set('wei', { ok: true, nationId: 'wei', season: session.nextSeasonIndex, believed: true });
                await session.advanceSeason();
                assert.isTrue(session.rumorAftermathOf('wei') === true, '前提：信了');
                session.consumeRumorOutcomes();
                if (sortied) session.recordRivalCampaign([], 'wei', { win: false, world: session.rivals, playerStrength: 0, enemyStrength: 1, enemyLosses: 0, goldReward: 0, territoryGained: false, lines: [] });
                await session.advanceSeason();
                const lapsed = session.consumeRumorOutcomes().filter((o) => o.followup === 'lapsed');
                assert.equals(sortied ? 0 : 1, lapsed.length);
                if (!sortied) assert.equals('時機過了，曹操重新戒備。', rumorOutcomeLine(lapsed[0], '曹操', tr, 'zh-TW'));
            }
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('預設關時沒有任何新行為：就算存檔裡有假消息下場，確認窗與結算和沒放過一樣', async () => {
        assert.isFalse(falseIntelFlagged(true, ''));
        assert.isFalse(falseIntelFlagged(true, '?intelForecast=1'));
        assert.isFalse(falseIntelFlagged(false, '?falseIntel=1'));
        const off = await campaignRun(false);
        assert.isTrue(off.host.enemyFactor === undefined);
        assert.equals(JSON.stringify(off.plain), JSON.stringify(off.items));
        assert.isFalse(off.text.includes('有效兵力'));
        assert.equals(off.troops, off.enemyStrength);
    });

    suite.test('旗標開：估算、按鈕說明、結算用同一個倍率（資料檔）', async () => {
        const on = await campaignRun(true);
        const expected = Math.round(on.troops * RUMOR_TUNING.believedEnemyFactor);
        assert.equals(RUMOR_TUNING.believedEnemyFactor, on.host.enemyFactor?.('wei'));
        assert.equals(expected, on.enemyStrength); // 亂數 0.5：浮動 1.0
        assert.isTrue(on.text.includes(`敵方有效兵力約 ${expected.toLocaleString('en-US')}（假消息 ×${RUMOR_TUNING.believedEnemyFactor}）`), on.text);
        assert.equals(1, rumorEnemyFactorOf(undefined));
        const body = falseIntelBody('曹操') as { args: string[] };
        assert.equals([RUMOR_TUNING.cost, '曹操', rumorEnemyFactorOf(true), rumorEnemyFactorOf(false)].join(), body.args.join());
        assert.equals('ui.intel.false_body_command', (falseIntelBody('曹操') as { key: string }).key);
        assert.isTrue((falseIntelBody('曹操') as { zhTW: string }).zhTW.includes('親自指揮時敵方戰力不受影響。'));
    });

    suite.test('征伐畫面寫得出情報與假消息下場，各尺寸不出界', () => {
        const lines = campaignBriefing({ nextSeasonIndex: 5, rumorAftermathOf: () => true, intelMemo: new Map([['5|wei', { tierId: 'scout', own: ['第5季', '怕是要找你的麻煩'], lines: [], report: { nationId: 'wei', season: 5, tierId: 'scout', reliable: true, direction: 'hostile' as const } }]]) }, 'wei', tr);
        assert.equals('他們信了假消息，防備鬆了（親自指揮不受影響）。|探子：怕是要找你的麻煩', lines.join('|'));
        const exposed = campaignBriefing({ nextSeasonIndex: 5, rumorAftermathOf: () => false, intelMemo: new Map() }, 'wei', tr);
        assert.equals('他們識破假消息，嚴陣以待（親自指揮不受影響）。', exposed.join('|'));
        const t = rivalText();
        for (const size of UX_TEST_SIZES) {
            const board = campaignBoard(size.w, size.h, { nations: createRivalWorld().nations, leader: (id: string) => ({ id, name: '曹操' }), selected: 'wei', scroll: 0, gold: 100, squad: [{ id: 'a', name: '甲', str: 50, int: 50, lea: 50 }], left: 2, wanted: null, confirming: false, note: '', briefing: lines }, t, size.insets);
            assert.equals('', checkUxScreen(size, board.frame, board.items).join('; '), `${size.w}x${size.h} ${checkUxScreen(size, board.frame, board.items).join('; ')}`);
        }
    });

    return suite;
}
