// @spec-source → cloud/D-quality battle-resume-regate-1228b
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { BATTLE_RESUME_DEFAULT_ON, battleResumeEnabled, setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import * as session from '../assets/scripts/battle/views/BattleResumeSession';
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');
const { BattleUIBridge } = require('../assets/scripts/battle/views/BattleUIBridge');

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };

async function withStorage(run: (data: Map<string, string>) => unknown): Promise<void> {
    const g = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(g, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    setBattleResumeOverride(true);
    try { await run(data); } finally {
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(g, 'localStorage', had); else delete g.localStorage;
    }
}

function open(): { ctrl: BattleController; recorder: session.BattleResumeRecorder } {
    services().initialize();
    const s = services().session as any;
    s.setRandomSource(() => s._seeded.next());
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const recorder = new session.BattleResumeRecorder(ENTRY, false);
    recorder.ready(ctrl, 1234);
    return { ctrl, recorder };
}

export function createBattleResumeFix2Suite(): TestSuite {
    const suite = new TestSuite('BattleResumeFix2');

    suite.test('雙分頁：建紀錄器時以本機最新暫存為準（含已決出的極速決戰）', () => withStorage(async (data) => {
        open();
        const core = session.lobbyBattleResumeCore(() => undefined);
        await core.check();
        await core.resume();
        const latest = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        latest.setup.extra.quick = { result: 'enemy-win', reportLines: [], playerPower: 1, enemyPower: 2 };
        data.set(BATTLE_RESUME_KEY, JSON.stringify(latest));
        assert.equals('enemy-win', new session.BattleResumeRecorder(ENTRY, false).heldQuickResult?.result);
    }));

    suite.test('雙分頁：被接手的分頁不擲極速決戰、不扣次數', async () => {
        const toasts: string[] = [];
        let spent = 0;
        services().initialize();
        const s = services().session as any;
        const original = s.spendQuickResolveUse;
        s.spendQuickResolveUse = async () => { spent += 1; return true; };
        try {
            await BattleUIBridge.prototype._skipToQuickResolve.call({
                ctx: { ctrl: { state: {} }, deployRuntime: { showToast: (t: string) => toasts.push(t) } },
                blockIfTakenOver: BattleUIBridge.prototype.blockIfTakenOver,
                isStillOwner: () => false, appendLog() {}, _quickResolveGate: () => ({ stage: null }),
            }, false);
        } finally { s.spendQuickResolveUse = original; }
        assert.equals(0, spent);
        assert.equals(1, toasts.length);
    });

    suite.test('自動代打接回：補完敵方回合後重排代打', () => {
        let scheduled = 0;
        const ctx: any = { isAdvancingTurn: false, isDuelPanelActive: false, combatVisualQueue: [], ctrl: { pendingDuelChoice: () => null, resolveEnemyTurn() {}, finalizeEnemyTurn() {} } };
        const flow = new TurnFlowManager(ctx, { isValid: true, scheduleOnce() {}, unschedule() {} } as any, { refreshBattleViews() {} } as any);
        flow._syncEndTurnLock = () => undefined;
        flow.checkDuelChallenge = () => undefined;
        flow.scheduleAutoPlayEndTurn = () => { assert.isFalse(ctx.isAdvancingTurn); scheduled += 1; };
        flow.resumeAfterReplay('enemy-turn', true);
        assert.equals(1, scheduled);
    });

    suite.test('放棄與已決出勝負：不開單挑窗', () => {
        const run = (mode: 'abandon' | 'resume', held: unknown) => {
            const calls: string[] = [];
            (session as any).continueResumedBattle(
                { resuming: { mode }, heldQuickResult: held, interruptedStep: () => 'enemy-turn', interruptedDuelChecked: () => false },
                { resumeAfterReplay: () => calls.push('補回合'), discardReplayedVisuals: () => calls.push('清演出') },
                { retreatNow: () => calls.push('撤退'), applyQuickResult: () => calls.push('套結果') });
            return calls.join();
        };
        assert.equals('清演出,撤退', run('abandon', null));
        assert.equals('清演出,套結果', run('abandon', { result: 'player-win' }));
        assert.equals('補回合', run('resume', null));
        assert.isTrue(readFileSync('assets/scripts/battle/views/BattleScene.ts', 'utf8').includes('continueResumedBattle(resume,'));
    });

    suite.test('正式版忽略 ?battleResume=1；預覽版才開', () => {
        const g = globalThis as { location?: unknown };
        const before = g.location;
        try {
            g.location = { search: '?battleResume=1' };
            setPreviewUrlSwitches(false);
            assert.equals(BATTLE_RESUME_DEFAULT_ON, battleResumeEnabled());
            setPreviewUrlSwitches(true);
            assert.isTrue(battleResumeEnabled());
        } finally { setPreviewUrlSwitches(false); g.location = before; }
    });

    return suite;
}
