// @spec-source → 總PM 12/28 統軍加成裁定；r33 合流後：開關關時 withTroopCommandLobby 仍無條件掛 troopInput
/**
 * BattleSceneLoaderTroopInputOff — troopCommandOn=false 時，troopInput 不影響戰鬥結果，也不送伺服器。
 * 1. 逐位元相同：開關關時，帶 troopInput 與不帶的整場戰鬥紀錄完全一致（固定種子多局）。
 * 2. 不送伺服器：開關關時跑整場戰鬥，全域 fetch 被呼叫 0 次（stub 記錄），且送出內容不含 troopInput。
 * 3. 對照：開關開時，同一份 troopInput 確實改變結果（證明比對不是空轉）。
 *
 * 注意：BattleSceneLoader 的 withTroopCommandLobby 不看開關（無條件掛 troopInput）；
 * 影響戰鬥的唯一入口是 BattleController.troopCommandMultiplierOf，開關關時直接回 1。
 * 伺服器同步（SyncManager）只送存檔 patch，troopInput 不在存檔欄位內。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction, GAME_CONFIG, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { setTroopCommandConfigOverride, setTroopCommandOverride } from '../assets/scripts/core/config/TroopCommandSwitch';
import { TROOP_COMMAND_CONFIG, TROOP_COMMAND_SOURCE_IDS, type TroopCommandConfig, type TroopCommandSourceId } from '../assets/scripts/core/systems/TroopCommandBonus';
import { withTroopCommandLobby } from '../assets/scripts/core/systems/TroopCommandLobbyInput';

/** 固定種子（線性同餘），同 TroopCommandBattle.test.ts。 */
function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** 指定來源開啟（coef、cap 1），其餘 0；總上限 1。 */
function coefOn(ids: TroopCommandSourceId[], coef: number): TroopCommandConfig {
    const sources = { ...TROOP_COMMAND_CONFIG.sources };
    for (const key of TROOP_COMMAND_SOURCE_IDS) sources[key] = { ...sources[key], coef: 0, cap: 1 };
    for (const id of ids) sources[id] = { ...sources[id], coef, cap: 1 };
    return { ...TROOP_COMMAND_CONFIG, totalCap: 1, abilityBase: 0, sources };
}

function general(id: string, faction: Faction, extra: Record<string, unknown> = {}): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80, ...extra } as ConstructorParameters<typeof GeneralUnit>[0]);
}

function unitsOf(ctrl: BattleController): unknown[] {
    return Array.from(ctrl.state.units.values()).map((u) => [u.id, u.faction, u.lane, u.depth, u.currentHp, u.attack, u.defense]);
}

/** 整場戰鬥紀錄（同 TroopCommandBattle.test.ts 的 runBattleWith 結構）。主將可帶 troopInput。 */
function runBattle(seed: number, on: boolean, cfg: TroopCommandConfig | null, pExtra: Record<string, unknown>): string {
    setTroopCommandOverride(on);
    setTroopCommandConfigOverride(cfg);
    try {
        services().initialize();
        services().session.setRandomSource(lcg(seed));
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player, pExtra), general('e', Faction.Enemy, {}));
        const trace: unknown[] = [];
        for (let turn = 1; turn <= 4; turn++) {
            for (const lane of [turn % GAME_CONFIG.GRID_LANES, (turn + 2) % GAME_CONFIG.GRID_LANES]) {
                const unit = ctrl.deployTroop(TroopType.Infantry, lane);
                trace.push(['deploy', lane, !!unit, unit ? unit.attack : null, unit ? unit.defense : null]);
            }
            const result = ctrl.resolvePlayerTurn();
            ctrl.resolveEnemyTurn();
            ctrl.resolveEnemyTurn();
            ctrl.finalizeEnemyTurn();
            ctrl.finalizeEnemyTurn();
            trace.push(['turn', turn, services().battle.getSnapshot().turn, result, unitsOf(ctrl)]);
        }
        return JSON.stringify(trace);
    } finally {
        setTroopCommandOverride(null);
        setTroopCommandConfigOverride(null);
    }
}

/** 大廳組好的輸入（同 r33 withTroopCommandLobby 掛上的形狀）。 */
const LOBBY = { academyGrade: 'S', equipGain: 171, meritCount: 6 };
const BASE = { generalFame: 300, generalRank: 2, vitality: 60 };

export function createBattleSceneLoaderTroopInputOffSuite(): TestSuite {
    const suite = new TestSuite('BattleSceneLoaderTroopInputOff');

    suite.test('開關關：帶 troopInput 與不帶的整場戰鬥紀錄逐位元相同（固定種子 3 局，係數開到 0.1 仍不影響）', () => {
        const cfg = coefOn(['academy', 'equipment', 'merit'], 0.1);
        for (const seed of [1, 7, 42]) {
            const without = runBattle(seed, false, cfg, BASE);
            const withInput = runBattle(seed, false, cfg, { ...BASE, troopInput: { ...LOBBY } });
            assert.equals(without, withInput, `seed ${seed} 開關關時 troopInput 不得改變結果`);
        }
    });

    suite.test('開關關：BattleSceneLoader 無條件掛上的 troopInput，整場戰鬥仍與無 troopInput 相同', () => {
        const cfg = coefOn(['academy', 'equipment', 'merit'], 0.1);
        const loaderShape = withTroopCommandLobby({ id: 'lu-bu', isHistorical: true });
        for (const seed of [1, 42]) {
            const without = runBattle(seed, false, cfg, BASE);
            const withLoader = runBattle(seed, false, cfg, { ...BASE, troopInput: loaderShape.troopInput });
            assert.equals(without, withLoader, `seed ${seed} 載入器掛的 troopInput 在開關關時不影響`);
        }
    });

    suite.test('開關關：整場戰鬥期間全域 fetch 0 次，且不送出 troopInput', () => {
        const cfg = coefOn(['academy', 'equipment', 'merit'], 0.1);
        const g = globalThis as { fetch?: unknown };
        const original = g.fetch;
        const calls: { url: string; body: string }[] = [];
        g.fetch = (url: unknown, init?: { body?: unknown }) => {
            calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : JSON.stringify(init?.body ?? null) });
            return Promise.reject(new Error('stub: 不應送出'));
        };
        try {
            runBattle(42, false, cfg, { ...BASE, troopInput: { ...LOBBY } });
        } finally {
            if (original === undefined) delete g.fetch;
            else g.fetch = original;
        }
        assert.equals(0, calls.length, `開關關時不得有任何送出（實際 ${calls.map((c) => c.url).join(',')}）`);
        assert.equals(false, calls.some((c) => c.body.indexOf('troopInput') >= 0), '送出內容不得含 troopInput');
    });

    suite.test('對照：開關開時，同一份 troopInput 確實改變結果（證明上面的比對有效）', () => {
        const cfg = coefOn(['academy', 'equipment', 'merit'], 0.1);
        const seed = 42;
        const without = runBattle(seed, true, cfg, BASE);
        const withInput = runBattle(seed, true, cfg, { ...BASE, troopInput: { ...LOBBY } });
        assert.equals(true, without !== withInput, '開關開時 troopInput 應改變結果');
    });

    return suite;
}
