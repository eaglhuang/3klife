// @spec-source → cloud/D-quality battle-resume-fix2-regate-1228b
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { BattleResumeRecorder } from '../assets/scripts/battle/views/BattleResumeSession';
const { BattleScene } = require('../assets/scripts/battle/views/BattleScene');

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

function controller(): BattleController {
    services().initialize();
    const s = services().session as any;
    s.setRandomSource(() => s._seeded.next());
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    return ctrl;
}

export function createBattleResumeOwnerSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeOwner');

    suite.test('被接手的分頁按再戰：擋下，不清新分頁的暫存、不搶回分頁鎖', () => withStorage(async (data) => {
        data.set(BATTLE_RESUME_KEY, '新分頁的暫存');
        data.set(`${BATTLE_RESUME_KEY}.owner`, 'new-tab');
        let settled = 0;
        const started = await BattleScene.prototype.restartBattle.call({
            _resume: { takenOver: true, settle: () => { settled += 1; return false; } },
            battleUIBridge: { blockIfTakenOver: () => true },
            _battleParams: ENTRY, _isBattleCaptureMode: () => false, sceneFlow: null,
        });
        assert.isFalse(started);
        assert.equals(0, settled);
        assert.equals('新分頁的暫存', data.get(BATTLE_RESUME_KEY));
        assert.equals('new-tab', data.get(`${BATTLE_RESUME_KEY}.owner`));
    }));

    suite.test('舊大廳的分頁直接出征：不清別頁沒打完的場（含已決出的極速決戰），退回大廳', () => withStorage((data) => {
        const ctrlA = controller();
        const a = new BattleResumeRecorder(ENTRY, false);
        a.ready(ctrlA, 1234);
        a.holdQuickResult({ result: 'enemy-win', reportLines: [], playerPower: 1, enemyPower: 2 });
        const kept = data.get(BATTLE_RESUME_KEY);
        const owner = data.get(`${BATTLE_RESUME_KEY}.owner`);
        const b = new BattleResumeRecorder(ENTRY, false);
        assert.isFalse(b.ready(controller(), 999));
        assert.equals(kept, data.get(BATTLE_RESUME_KEY));
        assert.equals(owner, data.get(`${BATTLE_RESUME_KEY}.owner`));
        assert.isFalse(a.takenOver);
    }));

    suite.test('接回的場：代打在接續動作之後才開，放棄與已決出勝負不開', () => {
        const scene = readFileSync('assets/scripts/battle/views/BattleScene.ts', 'utf8');
        const resumed = scene.indexOf('continueResumedBattle(resume,');
        assert.isTrue(scene.includes('autoPlayPref && !resume.resuming)'));
        assert.isTrue(scene.indexOf("resume.resuming.mode !== 'abandon' && !resume.heldQuickResult") > resumed);
    });

    suite.test('再戰載入中、載入失敗、載入丟例外：不可判成另一分頁接手；真的被接手仍判得出', () => withStorage(async (data) => {
        for (const mode of ['ok', 'fail', 'throw']) {
            data.clear();
            const first = new BattleResumeRecorder(ENTRY, false);
            const self: any = { _resume: first, battleUIBridge: { blockIfTakenOver: () => false, battleRewardSeed: 1 }, _battleParams: ENTRY, _isBattleCaptureMode: () => false, ctrl: controller() };
            let during: boolean | null = null;
            self.sceneFlow = { restartBattle: async () => { during = self._resume.takenOver; if (mode === 'throw') throw new Error('載入失敗'); return false; } };
            if (mode === 'ok') self.sceneFlow = { restartBattle: async () => { during = self._resume.takenOver; return true; } };
            await BattleScene.prototype.restartBattle.call(self).catch(() => undefined);
            assert.equals(false, during, `${mode} 載入中`);
            assert.isFalse(self._resume.takenOver, `${mode} 之後`);
            data.set(`${BATTLE_RESUME_KEY}.owner`, 'other-tab');
            assert.isTrue(self._resume.takenOver, `${mode} 真的被接手`);
        }
    }));

    return suite;
}
