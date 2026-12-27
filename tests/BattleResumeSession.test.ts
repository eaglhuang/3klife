// 戰鬥中途暫存的接線：中斷→重開→接著打／放棄／不可接（大廳端與戰場端一起）
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { battleStateDigest } from '../assets/scripts/battle/shared/BattleJournal';
import { BattleResumeRecorder, battleRandomPort, lobbyBattleResumeCore } from '../assets/scripts/battle/views/BattleResumeSession';
import { BATTLE_RESUME_KEY, BATTLE_RESUME_TTL_MS } from '../assets/scripts/core/systems/BattleResume';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

/** 照原流程開一場（重開也走同一條路）；回傳紀錄器與控制器 */
function open(): { ctrl: BattleController; recorder: BattleResumeRecorder; ok: boolean } {
    services().initialize();
    // 別的測試組可能換掉亂數源；正式環境用的是存檔亂數
    const session = services().session as unknown as { _seeded: { next(): number } };
    services().session.setRandomSource(() => session._seeded.next());
    const recorder = new BattleResumeRecorder(ENTRY, false);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.publishEnemyIntent();
    const ok = recorder.ready(ctrl, 1234);
    return { ctrl, recorder, ok };
}

function playTurn(ctrl: BattleController): void {
    ctrl.tryDeployTroop(TroopType.Cavalry, 1);
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
}

async function withStorage(run: (data: Map<string, string>) => Promise<void>): Promise<void> {
    const host = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(host, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(host, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    setBattleResumeOverride(true);
    try { await run(data); } finally {
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(host, 'localStorage', had); else delete host.localStorage;
    }
}

export function createBattleResumeSessionSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeSession');

    suite.test('中斷→重開→接著打：戰場與中斷時相同', () => withStorage(async () => {
        const first = open();
        playTurn(first.ctrl);
        const before = battleStateDigest(first.ctrl, battleRandomPort());
        let entered: unknown = null;
        const core = lobbyBattleResumeCore((entry) => { entered = entry; });
        assert.equals('ready', (await core.check()).kind);
        assert.isTrue(await core.resume());
        assert.equals(JSON.stringify(ENTRY), JSON.stringify(entered));
        const again = open();
        assert.isTrue(again.ok);
        assert.equals(before, battleStateDigest(again.ctrl, battleRandomPort()));
        again.recorder.settle();
    }));

    suite.test('中斷→重開→放棄：接回後撤退，結算後不再寫回', () => withStorage(async (data) => {
        playTurn(open().ctrl);
        const core = lobbyBattleResumeCore(() => undefined);
        await core.abandon();
        const again = open();
        assert.equals('abandon', again.recorder.resuming?.mode);
        // 模擬結算在撤退這一步裡面發生
        const state = again.ctrl.state;
        const off = services().event.on('BattleEnded', () => again.recorder.settle());
        again.ctrl.retreatBattle();
        again.recorder.settle();
        off();
        assert.isTrue(!!state);
        assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '');
        assert.equals('none', (await core.check()).kind);
    }));

    suite.test('中斷→重開→不可接（超過 24 小時）：說原因一次並清掉', () => withStorage(async () => {
        playTurn(open().ctrl);
        const core = lobbyBattleResumeCore(() => undefined, () => Date.now() + BATTLE_RESUME_TTL_MS + 1000);
        assert.equals(JSON.stringify({ kind: 'rejected', reason: 'expired' }), JSON.stringify(await core.check()));
        assert.equals('none', (await core.check()).kind);
    }));

    suite.test('重播對不上：回大廳說明，亂數還原', () => withStorage(async (data) => {
        playTurn(open().ctrl);
        const snapshot = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        snapshot.digest = 'x';
        data.set(BATTLE_RESUME_KEY, JSON.stringify(snapshot));
        const core = lobbyBattleResumeCore(() => undefined);
        assert.isTrue(await core.resume());
        assert.isFalse(open().ok);
        assert.equals(JSON.stringify({ kind: 'rejected', reason: 'mismatch' }), JSON.stringify(await core.check()));
    }));

    suite.test('再戰那一場：暫存帶再戰與免費重打旗標，接回認得', () => withStorage(async (data) => {
        const first = open();
        playTurn(first.ctrl);
        first.recorder.settle();
        const rematch = new BattleResumeRecorder(ENTRY, false, true);
        first.ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        first.ctrl.publishEnemyIntent();
        assert.isTrue(rematch.ready(first.ctrl, 99));
        rematch.markFreeRetry();
        assert.isTrue(JSON.parse(data.get(BATTLE_RESUME_KEY)!).setup.extra.freeRetry);
        await lobbyBattleResumeCore(() => undefined).resume();
        const resumed = new BattleResumeRecorder(ENTRY, false);
        assert.isTrue(resumed.resumingRematch);
        assert.isTrue(resumed.resumingFreeRetry);
        assert.equals(99, resumed.rewardSeed);
        resumed.settle();
    }));

    suite.test('後開的分頁接手：舊分頁不寫、不結算', () => withStorage(async (data) => {
        const old = open();
        playTurn(old.ctrl);
        await lobbyBattleResumeCore(() => undefined).resume();
        const taken = open();
        const stored = data.get(BATTLE_RESUME_KEY);
        playTurn(old.ctrl);
        assert.equals(stored, data.get(BATTLE_RESUME_KEY));
        assert.isFalse(old.recorder.settle());
        assert.equals(stored, data.get(BATTLE_RESUME_KEY));
        assert.isTrue(taken.recorder.settle());
    }));

    suite.test('時鐘倒退：照接，不算過期', () => withStorage(async () => {
        playTurn(open().ctrl);
        const core = lobbyBattleResumeCore(() => undefined, () => Date.now() - BATTLE_RESUME_TTL_MS * 2);
        assert.equals('ready', (await core.check()).kind);
    }));

    suite.test('已入帳的場（清暫存沒做到）：不再詢問', () => withStorage(async (data) => {
        playTurn(open().ctrl);
        const snapshot = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        assert.equals('battle-1234', snapshot.battleId);
        const session = services().session as unknown as { _lastBattleClaimId: string | null };
        const before = session._lastBattleClaimId;
        session._lastBattleClaimId = snapshot.battleId;
        try {
            assert.equals('none', (await lobbyBattleResumeCore(() => undefined).check()).kind);
            assert.equals('', data.get(BATTLE_RESUME_KEY) ?? '');
        } finally { session._lastBattleClaimId = before; }
    }));

    suite.test('極速決戰決出後關頁：暫存帶著結果，接回拿到同一份', () => withStorage(async () => {
        const { recorder, ctrl } = open();
        playTurn(ctrl);
        const held = { result: 'enemy-win' as const, reportLines: ['甲', '乙'], playerPower: 10, enemyPower: 20 };
        recorder.holdQuickResult(held);
        const core = lobbyBattleResumeCore(() => undefined);
        assert.equals('ready', (await core.check()).kind);
        await core.resume();
        const again = new BattleResumeRecorder(ENTRY, false);
        assert.equals(JSON.stringify(held), JSON.stringify(again.heldQuickResult));
    }));

    suite.test('戰場接線：先記暫存再公布，接回直接套用', () => {
        const bridge = readFileSync('assets/scripts/battle/views/BattleUIBridge.ts', 'utf8');
        assert.isTrue(bridge.indexOf('this.onQuickResolved?.(') < bridge.indexOf('this.applyQuickResult(outcome);'));
        const scene = readFileSync('assets/scripts/battle/views/BattleScene.ts', 'utf8');
        assert.isTrue(scene.includes('if (held) this.battleUIBridge?.applyQuickResult(held);'));
    });

    return suite;
}
