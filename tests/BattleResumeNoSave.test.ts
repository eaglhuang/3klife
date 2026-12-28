// 存不進去（沒有存檔服務、或寫檔失敗）時：不存接續檔、不顯示「接續」，本場照一般流程結算（PROG-2-12795）
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { TestSuite, assert } from './TestRunner';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleResumeRecorder, unfinishedBattle } from '../assets/scripts/battle/views/BattleResumeSession';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

/** 開一場並打一回合；回傳是否有掛上紀錄器 */
function playOneBattle(): { recorder: BattleResumeRecorder; ctrl: BattleController } {
    services().initialize();
    const session = services().session as unknown as { _seeded: { next(): number } };
    services().session.setRandomSource(() => session._seeded.next());
    const recorder = new BattleResumeRecorder(ENTRY, false);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.publishEnemyIntent();
    recorder.ready(ctrl, 1234);
    ctrl.tryDeployTroop(TroopType.Cavalry, 1);
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
    return { recorder, ctrl };
}

async function withStorage(run: (data: Map<string, string>) => Promise<void>): Promise<void> {
    const host = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(host, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(host, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } } });
    setBattleResumeOverride(true);
    try { await run(data); } finally {
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(host, 'localStorage', had); else delete host.localStorage;
    }
}

export function createBattleResumeNoSaveSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeNoSave');

    suite.test('無存檔服務或寫檔失敗：不存接續檔、不顯示接續，戰鬥照常結算', () => withStorage(async (data) => {
        services().initialize();
        const session = services().session as unknown as { _save: unknown; _saveFailing: boolean };
        const savedService = session._save;
        try {
            // 情境一：沒有存檔服務
            services().session.setSaveService(null);
            assert.equals(false, services().session.battleResumeSaveable, '沒有存檔服務時不可接續');
            playOneBattle();
            assert.equals(undefined, data.get(BATTLE_RESUME_KEY), '沒有存檔服務時不可寫接續檔');
            assert.equals('none', unfinishedBattle().kind, '沒有存檔服務時不顯示接續');

            // 情境二：存檔服務寫入失敗
            services().session.setSaveService({ save: async () => { throw new Error('disk full'); } } as never);
            await services().session.save().catch(() => undefined);
            assert.equals(true, services().session.saveFailing, '寫檔失敗應記下');
            assert.equals(false, services().session.battleResumeSaveable, '寫檔失敗後不可接續');
            playOneBattle();
            assert.equals(undefined, data.get(BATTLE_RESUME_KEY), '寫檔失敗後不可寫接續檔');
            assert.equals('none', unfinishedBattle().kind, '寫檔失敗後不顯示接續');
        } finally {
            services().session.setSaveService(savedService as never);
            // 還原寫檔失敗旗標，不影響同一支程式的其他測試
            session._saveFailing = false;
        }
    }));

    return suite;
}
