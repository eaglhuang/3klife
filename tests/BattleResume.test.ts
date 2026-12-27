/**
 * BattleResume.test.ts — 戰鬥中途暫存：中斷後在新的控制器上重播，結果與沒中斷相同
 */
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { BATTLE_RESUME_HELD_BACK_ROOTS } from '../assets/scripts/core/systems/BattleResumeHeldBack';
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleJournal, battleStateDigest, replayBattleJournal, type BattleRandomPort } from '../assets/scripts/battle/shared/BattleJournal';
import {
    BATTLE_RESUME_KEY, BATTLE_RESUME_TTL_MS, BATTLE_RESUME_VERSION, battleResumeSaveKey, battleResumeSaveKeyOfSession, clearBattleResume, interruptedBattleStep, readBattleResume, writeBattleResume,
    type BattleResumeSnapshot, type BattleResumeStorage,
} from '../assets/scripts/core/systems/BattleResume';
import { SeededRandom } from '../assets/scripts/core/systems/SeededRandom';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';

const RULE = 7;
const NOW = 1_800_000_000_000;
const LANES = 5;

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

function memory(): BattleResumeStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}

interface Game { ctrl: BattleController; random: BattleRandomPort }

/** 照原流程開戰（不含紀錄器）。seed 由暫存帶回；noise 模擬重開後亂數源停在別的位置 */
function setup(seed: number): Game {
    services().initialize();
    const source = new SeededRandom(seed);
    services().session.setRandomSource(() => source.next());
    const random: BattleRandomPort = {
        read: () => source.snapshot().state,
        write: (state) => source.restore({ algorithm: 'mulberry32-v1', state }),
    };
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.publishEnemyIntent();
    return { ctrl, random };
}

const finished = (ctrl: BattleController): boolean =>
    !!ctrl.state.playerGeneral?.isDead() || !!ctrl.state.enemyGeneral?.isDead()
    || ctrl.state.playerFortressHp <= 0 || ctrl.state.enemyFortressHp <= 0;

/** 固定腳本的一個回合：部署兩次（失敗也算一步）、有時放招、走完雙方回合 */
function playTurn({ ctrl }: Game, turn: number): void {
    const troops = [TroopType.Cavalry, TroopType.Infantry, TroopType.Shield, TroopType.Archer, TroopType.Pikeman];
    ctrl.tryDeployTroop(troops[turn % 5], turn % LANES);
    ctrl.tryDeployTroop(troops[(turn + 2) % 5], (turn + 2) % LANES, undefined, {});
    if (turn % 3 === 0) ctrl.triggerGeneralSkill();
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
}

const TURNS = 12;

/** interrupts：打完第幾回合後整個重開（控制器、亂數源、戰鬥服務全部重來），只靠暫存接回 */
function run(interrupts: readonly number[]): { digest: string; storage: ReturnType<typeof memory>; game: Game; journal: BattleJournal; replayMs: number[] } {
    const seed = 20261227;
    const storage = memory();
    let replayMs: number[] = [];
    let game = setup(seed);
    const setupDigest = battleStateDigest(game.ctrl, game.random);
    const hook = (g: Game): BattleJournal => {
        const journal: BattleJournal = new BattleJournal(g.ctrl, g.random, () => {
            const snapshot: BattleResumeSnapshot = {
                v: BATTLE_RESUME_VERSION, battleId: 'battle-1234', ruleVer: RULE, savedAt: NOW, saveKey: 'k', entry: { encounterId: 'x' },
                setup: { rng: seed, rewardSeed: 1234, digest: setupDigest },
                ops: journal.ops, digest: battleStateDigest(g.ctrl, g.random), turn: services().battle.getSnapshot().turn,
            };
            writeBattleResume(storage, snapshot);
        }, restored);
        journal.attach();
        return journal;
    };
    let restored: BattleResumeSnapshot['ops'] = [];
    let journal = hook(game);
    for (let turn = 1; turn <= TURNS && !finished(game.ctrl); turn += 1) {
        playTurn(game, turn);
        if (!interrupts.includes(turn)) continue;
        const read = readBattleResume(storage, NOW + 1000, RULE, 'k', null);
        assert.equals('ok', read.status);
        const snapshot = (read as { snapshot: BattleResumeSnapshot }).snapshot;
        game = setup(snapshot.setup.rng);
        const started = Date.now();
        const replayed = replayBattleJournal(game.ctrl, game.random, snapshot);
        replayMs.push(Date.now() - started);
        assert.isTrue(replayed.ok, JSON.stringify(replayed));
        restored = snapshot.ops;
        journal = hook(game);
    }
    return { digest: battleStateDigest(game.ctrl, game.random), storage, game, journal, replayMs };
}

export function createBattleResumeSuite(): TestSuite {
    const suite = new TestSuite('BattleResume');

    suite.test('第 1、5、10 回合中斷再接，最後結果相同', () => {
        const base = run([]);
        assert.isTrue(base.journal.ops.length > 40, `ops ${base.journal.ops.length}`);
        for (const turn of [1, 5, 10]) assert.equals(base.digest, run([turn]).digest, `第 ${turn} 回合`);
    });

    suite.test('連續中斷兩次（含同一場多次重開）結果相同', () => {
        const base = run([]);
        assert.equals(base.digest, run([3, 4]).digest);
        assert.equals(base.digest, run([1, 5, 10]).digest);
    });

    suite.test('結算後清掉就不可再接', () => {
        const { storage } = run([]);
        clearBattleResume(storage);
        assert.equals('none', readBattleResume(storage, NOW, RULE, 'k', null).status);
    });

    suite.test('換存檔、版本不同、超過 24 小時、壞資料：不接並給原因', () => {
        const { storage } = run([]);
        const reason = (now: number, rule: number, key: string): string => {
            const r = readBattleResume(storage, now, rule, key, null);
            return r.status === 'discard' ? r.reason : r.status;
        };
        assert.equals('ok', reason(NOW + BATTLE_RESUME_TTL_MS, RULE, 'k'));
        assert.equals('expired', reason(NOW + BATTLE_RESUME_TTL_MS + 1, RULE, 'k'));
        assert.equals('save-changed', reason(NOW, RULE, 'other'));
        assert.equals('version', reason(NOW, RULE + 1, 'k'));
        storage.setItem(BATTLE_RESUME_KEY, '{"v":1,');
        assert.equals('corrupt', reason(NOW, RULE, 'k'));
    });

    suite.test('暫存被改過：重播摘要對不上就不接', () => {
        const { storage } = run([]);
        const read = readBattleResume(storage, NOW, RULE, 'k', null) as { snapshot: BattleResumeSnapshot };
        const tampered = { ...read.snapshot, ops: read.snapshot.ops.filter((op) => op[0] !== 'tryDeployTroop') };
        const game = setup(read.snapshot.setup.rng);
        assert.isFalse(replayBattleJournal(game.ctrl, game.random, tampered).ok);
    });

    suite.test('斷在半個回合：重播後補完敵方回合，結果相同', () => {
        const whole = setup(1);
        playTurn(whole, 1);
        for (const [cut, pending] of [[1, 'enemy-turn'], [2, 'enemy-finalize']] as const) {
            const first = setup(1);
            const journal = new BattleJournal(first.ctrl, first.random);
            const setupDigest = battleStateDigest(first.ctrl, first.random);
            journal.attach();
            first.ctrl.tryDeployTroop(TroopType.Infantry, 1);
            first.ctrl.tryDeployTroop(TroopType.Archer, 3, undefined, {});
            first.ctrl.resolvePlayerTurn();
            if (cut === 2) first.ctrl.resolveEnemyTurn();
            const snapshot = { setup: { digest: setupDigest }, ops: journal.ops, digest: battleStateDigest(first.ctrl, first.random) };
            const again = setup(1);
            assert.isTrue(replayBattleJournal(again.ctrl, again.random, snapshot).ok);
            assert.equals(pending, interruptedBattleStep(snapshot.ops));
            if (pending === 'enemy-turn') again.ctrl.resolveEnemyTurn();
            again.ctrl.finalizeEnemyTurn();
            assert.equals(battleStateDigest(whole.ctrl, whole.random), battleStateDigest(again.ctrl, again.random));
        }
    });

    suite.test('事件監聽裡回呼控制器：重播掛著同一批監聽就相同', () => {
        const run1 = (snapshot?: { setup: { digest: string }; ops: BattleJournal['ops']; digest: string }) => {
            const game = setup(2);
            const listener = (): void => { game.ctrl.publishEnemyIntent(); game.ctrl.triggerGeneralSkill(); };
            services().event.on(EVENT_NAMES.TurnPhaseChanged, listener);
            const setupDigest = battleStateDigest(game.ctrl, game.random);
            try {
                if (snapshot) return { ...snapshot, result: replayBattleJournal(game.ctrl, game.random, snapshot) };
                const journal = new BattleJournal(game.ctrl, game.random);
                journal.attach();
                for (let turn = 1; turn <= 5; turn += 1) playTurn(game, turn);
                return { setup: { digest: setupDigest }, ops: journal.ops, digest: battleStateDigest(game.ctrl, game.random), result: { ok: true } };
            } finally {
                services().event.off(EVENT_NAMES.TurnPhaseChanged, listener);
            }
        };
        const original = run1();
        assert.isTrue(run1(original).result.ok);
    });

    suite.test('掛上紀錄器當下就寫第一份；寫入失敗清掉舊的', () => {
        const game = setup(3);
        let writes = 0;
        new BattleJournal(game.ctrl, game.random, () => { writes += 1; }).attach();
        assert.equals(1, writes);
        const data = new Map<string, string>([[BATTLE_RESUME_KEY, 'old']]);
        const full: BattleResumeStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { if (v) throw new Error('quota'); data.set(k, v); } };
        assert.isFalse(writeBattleResume(full, { ops: [] } as unknown as BattleResumeSnapshot));
        assert.equals('', data.get(BATTLE_RESUME_KEY));
    });

    suite.test('接不起來時亂數源還原', () => {
        const game = setup(4);
        const before = game.random.read();
        assert.isFalse(replayBattleJournal(game.ctrl, game.random, { setup: { digest: 'x' }, ops: [], digest: 'x' }).ok);
        assert.equals(before, game.random.read());
    });

    suite.test('單挑收下回覆、還沒結算時重開：單挑還在，不能靠重開避戰', () => {
        const first = setup(5);
        let saved: { setup: { digest: string }; ops: BattleJournal['ops']; digest: string } | null = null;
        const setupDigest = battleStateDigest(first.ctrl, first.random);
        const journal: BattleJournal = new BattleJournal(first.ctrl, first.random, () => {
            saved = JSON.parse(JSON.stringify({ setup: { digest: setupDigest }, ops: journal.ops, digest: battleStateDigest(first.ctrl, first.random) }));
        });
        journal.attach();
        first.ctrl.placeGeneralOnBoard(2, 2);
        let request = first.ctrl.offerDuelChoice();
        for (let turn = 1; turn <= 10 && !request; turn += 1) { playTurn(first, turn); request = first.ctrl.offerDuelChoice(); }
        assert.isTrue(!!request, '腳本應該遇得到單挑');
        first.ctrl.takeDuelChoice(request!.id, 'duel'); // 之後還沒呼叫 resolveDuelChallenge 就重載
        const again = setup(5);
        assert.isTrue(replayBattleJournal(again.ctrl, again.random, saved!).ok);
        assert.equals(request!.id, again.ctrl.pendingDuelChoice()?.id);
    });

    suite.test('打完那一步裡清掉暫存：這一步結束時不會又寫回去', () => {
        const game = setup(6);
        const storage = memory();
        const journal: BattleJournal = new BattleJournal(game.ctrl, game.random, () => { writeBattleResume(storage, { ops: journal.ops } as unknown as BattleResumeSnapshot); });
        journal.attach();
        const onEnd = (): void => { journal.detach(); clearBattleResume(storage); };
        services().event.on(EVENT_NAMES.BattleEnded, onEnd);
        try { game.ctrl.retreatBattle(); } finally { services().event.off(EVENT_NAMES.BattleEnded, onEnd); }
        assert.equals('', storage.getItem(BATTLE_RESUME_KEY));
    });

    /** 第 5 回合中斷再接 對照 不中斷；happened 回傳這個情況真的發生的次數 */
    const compare = (configure: (ctrl: BattleController) => void, act: (ctrl: BattleController, turn: number) => number): void => {
        const play = (game: Game, turn: number): number => { const n = act(game.ctrl, turn); playTurn(game, turn); return n; };
        const start = (): Game => { const g = setup(9); configure(g.ctrl); g.ctrl.placeGeneralOnBoard(2, 2); return g; };
        const whole = start();
        let happened = 0;
        for (let turn = 1; turn <= 9; turn += 1) happened += play(whole, turn);
        const expected = battleStateDigest(whole.ctrl, whole.random);
        assert.isTrue(happened > 0, '這個情況沒有發生，對照無意義');
        const first = start();
        const setupDigest = battleStateDigest(first.ctrl, first.random);
        const journal = new BattleJournal(first.ctrl, first.random);
        journal.attach();
        for (let turn = 1; turn <= 5; turn += 1) play(first, turn);
        const saved = JSON.parse(JSON.stringify({ setup: { digest: setupDigest }, ops: journal.ops, digest: battleStateDigest(first.ctrl, first.random) }));
        const again = start();
        const replayed = replayBattleJournal(again.ctrl, again.random, saved);
        assert.isTrue(replayed.ok, JSON.stringify(replayed));
        for (let turn = 6; turn <= 9; turn += 1) play(again, turn);
        assert.equals(expected, battleStateDigest(again.ctrl, again.random));
    };

    suite.test('手動放招：第 5 回合中斷再接相同', () => compare(
        () => undefined,
        (ctrl, turn) => (turn % 2 === 1 && ctrl.triggerGeneralSkill() ? 1 : 0),
    ));

    suite.test('天氣道具：第 5 回合中斷再接相同（中斷前後各用一個，用過不能再用）', () => compare(
        () => undefined,
        (ctrl, turn) => {
            const item = turn === 4 ? 'rain-charm' : turn === 7 ? 'wind-prayer' : null;
            if (!item) return 0;
            const used = ctrl.useWeatherItem(item as never).ok ? 1 : 0;
            assert.isFalse(ctrl.useWeatherItem(item as never).ok);
            return used;
        },
    ));

    suite.test('盟軍援軍：第 5 回合中斷再接相同', () => compare(
        (ctrl) => ctrl.configureAllyAid({ generalName: '趙雲', troop: TroopType.Cavalry, ref: undefined as never }),
        (ctrl, turn) => (turn === 4 && ctrl.getAllyAidReport().deployed ? 1 : 0),
    ));

    suite.test('放棄：接回後照撤退結算判敗', () => {
        const { game } = run([5]);
        assert.equals('enemy-win', game.ctrl.retreatBattle());
    });

    suite.test('超過 200KB 不寫並清掉舊的；沒有本機儲存不丟錯', () => {
        const storage = memory();
        storage.setItem(BATTLE_RESUME_KEY, 'old');
        const huge = { ops: [['x', ['y'.repeat(120 * 1024)], 0]] } as unknown as BattleResumeSnapshot;
        assert.isFalse(writeBattleResume(storage, huge));
        assert.equals('', storage.getItem(BATTLE_RESUME_KEY));
        assert.isFalse(writeBattleResume(null, huge));
        assert.equals('none', readBattleResume(null, NOW, RULE, 'k', null).status);
    });

    suite.test('結算與作廢同一次寫入：存檔帶已結算編號，暫存沒清也接不回來；種子結算後才換', async () => {
        setBattleResumeOverride(true); // 開關預設關，這條測開著時的存檔
        try {
        services().initialize();
        const session = services().session;
        const seed = session.nextBattleSeed();
        assert.equals(seed, session.nextBattleSeed());
        await session.recordBattle([], 'enemy-win', { battleClaimId: `battle-${seed}` });
        assert.equals(`battle-${seed}`, session.lastBattleClaimId);
        assert.equals(`battle-${seed}`, session.createSnapshot().lastBattleClaimId);
        assert.isTrue(seed !== session.nextBattleSeed());
        const storage = memory();
        const snapshot = {
            v: BATTLE_RESUME_VERSION, battleId: `battle-${seed}`, ruleVer: RULE, savedAt: NOW, saveKey: 'k', entry: {},
            setup: { rng: 1, rewardSeed: seed, digest: 'd' }, ops: [], digest: 'd', turn: 1,
        };
        assert.isTrue(writeBattleResume(storage, snapshot));
        const settled = readBattleResume(storage, NOW, RULE, 'k', session.lastBattleClaimId);
        assert.equals('discard:settled', settled.status === 'discard' ? `discard:${settled.reason}` : settled.status);
        assert.equals('ok', readBattleResume(storage, NOW, RULE, 'k', null).status);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('lastBattleClaimId：舊存檔缺欄照常讀、不升版號、只記最後一場', async () => {
        setBattleResumeOverride(true); // 開關預設關，這條測開著時的存檔
        try {
        services().initialize();
        const session = services().session;
        const adapter = new MemoryStorageAdapter();
        session.setSaveService(new PlayerSaveService(adapter));
        session.startNewGame(21);
        await session.save();
        const before = session.createSnapshot();
        assert.equals(undefined, before.lastBattleClaimId);
        await session.recordBattle([], 'enemy-win', { battleClaimId: 'battle-1' });
        await session.recordBattle([], 'player-win', { battleClaimId: 'battle-2' });
        const after = session.createSnapshot();
        assert.equals(before.schemaVersion, after.schemaVersion);
        assert.equals(before.saveVersion, after.saveVersion);
        assert.equals('battle-2', after.lastBattleClaimId);
        await session.save();
        assert.isTrue(await session.load());
        assert.equals('battle-2', session.lastBattleClaimId);
        // 舊存檔：沒有這欄
        const old = new MemoryStorageAdapter();
        const service = new PlayerSaveService(old);
        await service.save(before);
        session.setSaveService(service);
        assert.isTrue(await session.load());
        assert.equals(null, session.lastBattleClaimId);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('存檔指紋：進度不同就不同，名冊順序無關', () => {
        const parts = { saveId: 'npc-a', season: 2, leadId: 'a', leadProgress: '10', rosterIds: ['a', 'b'], cityTroops: 900 };
        assert.equals(battleResumeSaveKey(parts), battleResumeSaveKey({ ...parts, rosterIds: ['b', 'a'] }));
        assert.notEquals(battleResumeSaveKey(parts), battleResumeSaveKey({ ...parts, cityTroops: 800 }));
        assert.notEquals(battleResumeSaveKey(parts), battleResumeSaveKey({ ...parts, season: 3 }));
        assert.notEquals(battleResumeSaveKey(parts), battleResumeSaveKey({ ...parts, saveId: 'npc-b' }), '進度一樣的兩個新局不可撞號');
        services().initialize();
        const session = services().session;
        session.startNewGame(11);
        const first = battleResumeSaveKeyOfSession(session, 'a');
        session.startNewGame(12);
        assert.notEquals(first, battleResumeSaveKeyOfSession(session, 'a'));
    });

    suite.test('同步伺服器認得前，已結算編號不上傳', () => {
        assert.isTrue(BATTLE_RESUME_HELD_BACK_ROOTS.includes('lastBattleClaimId'));
        const loader = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'core', 'managers', 'ServiceLoader.ts'), 'utf8');
        assert.isTrue(loader.includes('unionHeldBackRoots(BATTLE_RESUME_HELD_BACK_ROOTS, this.session.unknownSaveRoots())'));
    });

    return suite;
}
