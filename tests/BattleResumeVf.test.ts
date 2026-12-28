import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleResumeRecorder, gateUnfinishedBattle } from '../assets/scripts/battle/views/BattleResumeSession';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');

const ENTRY = { entrySource: 'lobby', playerGeneralId: 'p', encounterId: 'x' };
const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80 });

async function withStorage(run: (data: Map<string, string>) => unknown): Promise<void> {
    const holder = globalThis as unknown as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(holder, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(holder, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
    setBattleResumeOverride(true);
    try { await run(data); } finally {
        setBattleResumeOverride(null);
        if (had) Object.defineProperty(holder, 'localStorage', had); else delete holder.localStorage;
    }
}

function build(limit: number) {
    services().initialize();
    const s = services().session as any;
    s.setRandomSource(() => s._seeded.next());
    const recorder = new BattleResumeRecorder(ENTRY, false);
    const ctrl = new BattleController();
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    ctrl.configureEncounterTurnLimit(limit, 'enemy-win' as any);
    ctrl.publishEnemyIntent();
    return { ctrl, recorder };
}

const turn = (c: BattleController) => { c.tryDeployTroop(TroopType.Cavalry, 1); c.resolvePlayerTurn(); c.resolveEnemyTurn(); c.finalizeEnemyTurn(); c.advanceTurn(); };

export function createBattleResumeVfSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeVf');

    suite.test('換版調低回合上限：不重播、不在接續途中判出勝負', () => withStorage(async () => {
        const a = build(10); a.recorder.ready(a.ctrl, 1234); turn(a.ctrl); turn(a.ctrl); turn(a.ctrl);
        await gateUnfinishedBattle(() => undefined);
        const b = build(2);
        let ended = 0;
        const off = services().event.on('battle-ended', () => { ended += 1; });
        const ok = b.recorder.ready(b.ctrl, 1234);
        off();
        await gateUnfinishedBattle(() => undefined); // 消化「重播對不上」旗標
        assert.isFalse(ok);
        assert.equals(0, ended);
    }));

    suite.test('落後的分頁按出戰：留在大廳，不清新分頁的暫存', () => withStorage(async (data) => {
        const db = new MemoryStorageAdapter();
        const open = () => {
            const service = new PlayerSaveService(db);
            const session = new GameSession(5);
            session.setSaveService(new ApiSaveGateway(createLocalApi(service).api, service));
            session.setAutoSave(false);
            return { service, session };
        };
        const old = open(); await old.session.load(); await old.session.save();
        const fresh = open(); await fresh.session.load(); await fresh.session.save();
        const a = build(10); a.recorder.ready(a.ctrl, 1234);
        const held = JSON.stringify({ ...JSON.parse(data.get(BATTLE_RESUME_KEY)!), saveKey: '新分頁的進度' });
        data.set(BATTLE_RESUME_KEY, held);
        const holder = services() as any;
        const before = holder.saveService;
        holder.saveService = old.service;
        try {
            assert.equals('held', await gateUnfinishedBattle(() => undefined));
            assert.equals(held, data.get(BATTLE_RESUME_KEY));
        } finally { holder.saveService = before; a.recorder.settle(); }
    }));

    suite.test('被接手的分頁打贏：不抓敵將', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
        ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food: 1000 });
        const ctx = createBattleSceneContext(); ctx.ctrl = ctrl; ctx.pg = ctrl.state.playerGeneral; ctx.eg = ctrl.state.enemyGeneral;
        const bridge = new BattleUIBridge(ctx, {});
        bridge.onBattleSettling = () => false;
        let captured = 0;
        bridge['_captureEnemyGeneral'] = () => { captured += 1; };
        bridge['_settleRosterBattle']('player-win');
        assert.equals(0, captured);
    });

    return suite;
}
