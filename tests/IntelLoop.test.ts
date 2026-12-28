/**
 * 情報循環：假消息換季見分曉（看得到、撲空得到、影響一場出征、存讀仍在）；沒放消息時什麼都不發生。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, type RivalSeasonEventsPayload } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld, autoResolveBattle } from '../assets/scripts/core/systems/RivalNations';
import { RUMOR_TUNING } from '../assets/scripts/core/systems/IntelService';
import { rumorOutcomeLine } from '../assets/scripts/core/systems/RumorOutcome';
import { validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { campaignBriefing } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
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

export function createIntelLoopSuite(): TestSuite {
    const suite = new TestSuite('IntelLoop（情報→假消息→出征→結果）');

    suite.test('沒放假消息：沒有結果、倍率 1、來犯照舊、不多存欄位', async () => {
        const session = await hostile();
        assert.isTrue((await season(session)).includes('wei'), '前提：魏國來犯');
        assert.equals(0, session.consumeRumorOutcomes().length);
        assert.equals(1, session.rumorEnemyFactor('wei'));
        assert.isTrue(session.createSnapshot(new Date(0)).falseIntel === undefined);
    });

    suite.test('信了：來犯撲空、玩家看得到、出征時敵方鬆懈；存讀仍在；下一季失效', async () => {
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

    suite.test('征伐畫面寫得出情報與假消息下場，各尺寸不出界', () => {
        const lines = campaignBriefing({ nextSeasonIndex: 5, rumorAftermathOf: () => true, intelMemo: new Map([['5|wei', { tierId: 'scout', own: ['第5季', '怕是要找你的麻煩'], lines: [], report: { nationId: 'wei', season: 5, tierId: 'scout', reliable: true, direction: 'hostile' as const } }]]) }, 'wei', tr);
        assert.equals('他們信了假消息，防備鬆了。|探子：怕是要找你的麻煩', lines.join('|'));
        const t = rivalText();
        for (const size of UX_TEST_SIZES) {
            const board = campaignBoard(size.w, size.h, { nations: createRivalWorld().nations, leader: (id: string) => ({ id, name: '曹操' }), selected: 'wei', scroll: 0, gold: 100, squad: [{ id: 'a', name: '甲', str: 50, int: 50, lea: 50 }], left: 2, wanted: null, confirming: false, note: '', briefing: lines }, t, size.insets);
            assert.equals('', checkUxScreen(size, board.frame, board.items).join('; '), `${size.w}x${size.h} ${checkUxScreen(size, board.frame, board.items).join('; ')}`);
        }
    });

    return suite;
}
