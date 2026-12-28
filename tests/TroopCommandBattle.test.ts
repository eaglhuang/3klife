// @spec-source → 總PM 12/28 統軍加成裁定；1231b 戰場接線與守門測試
/**
 * TroopCommandBattle — 統軍加成接戰場（1231b）的測試。
 * 1. 守門：係數>0 的來源戰場一定讀得到；讀不到的列清單，係數>0 時紅。
 * 2. 不重複計算：已生效的來源組輸入時排除。
 * 3. 逐位元相同：係數全 0 時，開關開／關的整場戰鬥結果完全一致（固定種子多局比對）。
 * 4. 超強者的乘數高於強者（正規化不在資料上限前飽和）。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction, GAME_CONFIG, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { setTroopCommandConfigOverride, setTroopCommandOverride } from '../assets/scripts/core/config/TroopCommandSwitch';
import {
    calculateTroopCommandMultiplier,
    normalizeSource,
    TROOP_COMMAND_CONFIG,
    TROOP_COMMAND_SOURCE_IDS,
    type TroopCommandConfig,
    type TroopCommandSourceId,
} from '../assets/scripts/core/systems/TroopCommandBonus';
import {
    TROOP_COMMAND_BATTLE_POLICY,
    troopCommandGateProblems,
    troopCommandInputOfGeneral,
} from '../assets/scripts/battle/shared/TroopCommandInputs';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/** 只開一個來源（coef 1、cap 1），其餘 0；總上限 1。 */
function onlyCoef(id: TroopCommandSourceId | null, coef = 1): TroopCommandConfig {
    const sources = { ...TROOP_COMMAND_CONFIG.sources };
    for (const key of TROOP_COMMAND_SOURCE_IDS) sources[key] = { ...sources[key], coef: 0, cap: 1 };
    if (id) sources[id] = { ...sources[id], coef, cap: 1 };
    return { ...TROOP_COMMAND_CONFIG, totalCap: 1, sources };
}

/** 固定種子（線性同餘），供整場戰鬥比對用。 */
function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function general(id: string, faction: Faction, extra: Record<string, unknown> = {}): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80, ...extra } as ConstructorParameters<typeof GeneralUnit>[0]);
}

function unitsOf(ctrl: BattleController): unknown[] {
    return Array.from(ctrl.state.units.values()).map((u) => [u.id, u.faction, u.lane, u.depth, u.currentHp, u.attack, u.defense]);
}

/** 整場戰鬥的紀錄：每回合的部署、回合結果、單位血量與攻防。 */
function runBattle(seed: number, on: boolean): string {
    setTroopCommandOverride(on);
    setTroopCommandConfigOverride(null);
    try {
        services().initialize();
        services().session.setRandomSource(lcg(seed));
        const ctrl = new BattleController();
        ctrl.initBattle(
            general('p', Faction.Player, { generalFame: 300, generalRank: 2, vitality: 60 }),
            general('e', Faction.Enemy, {}),
        );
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

/** 第一支步兵的攻擊值，給定開關與設定。 */
function firstInfantryAttack(on: boolean, cfg: TroopCommandConfig | null, extra: Record<string, unknown>, patch?: (g: GeneralUnit) => void): number | null {
    setTroopCommandOverride(on);
    setTroopCommandConfigOverride(cfg);
    try {
        services().initialize();
        services().session.setRandomSource(lcg(3));
        const ctrl = new BattleController();
        const p = general('p', Faction.Player, extra);
        patch?.(p);
        ctrl.initBattle(p, general('e', Faction.Enemy, {}));
        const unit = ctrl.deployTroop(TroopType.Infantry, 1);
        return unit ? unit.attack : null;
    } finally {
        setTroopCommandOverride(null);
        setTroopCommandConfigOverride(null);
    }
}

export function createTroopCommandBattleSuite(): TestSuite {
    const suite = new TestSuite('TroopCommandBattle');

    suite.test('守門：正式設定（係數全 0）下，沒有「讀不到資料」的來源被上線', () => {
        const problems = troopCommandGateProblems((id) => TROOP_COMMAND_CONFIG.sources[id].coef);
        assert.equals('[]', JSON.stringify(problems), '正式設定不得有無資料來源的係數>0');
    });

    suite.test('守門會紅：讀不到資料的來源（equipment）係數>0 時，守門回報它', () => {
        const problems = troopCommandGateProblems((id) => (id === 'equipment' ? 1 : 0));
        assert.equals('["equipment"]', JSON.stringify(problems), '無戰場資料來源的係數>0 必須被擋下');
    });

    suite.test('戰場政策表涵蓋 16 個來源，且只有 4 種處理方式', () => {
        for (const id of TROOP_COMMAND_SOURCE_IDS) {
            const policy = TROOP_COMMAND_BATTLE_POLICY[id];
            assert.equals(true, ['readable', 'partial', 'live-excluded', 'unreadable'].includes(policy), `${id} 有處理方式`);
        }
        const unreadable = TROOP_COMMAND_SOURCE_IDS.filter((id) => TROOP_COMMAND_BATTLE_POLICY[id] === 'unreadable');
        assert.equals('["academy","equipment","item","network","mood","merit"]', JSON.stringify(unreadable), '無資料來源清單');
    });

    suite.test('資料檔：所有數值來源都有正的除數；列舉表與官階範圍都在資料檔', () => {
        for (const id of ['stats', 'equipment', 'tactic', 'ultimate', 'family', 'item', 'network', 'mood', 'fame', 'merit', 'bloodline', 'stamina'] as const) {
            const norm = TROOP_COMMAND_CONFIG.sources[id].norm;
            assert.equals(true, typeof norm === 'number' && norm > 0, `${id} 有除數（資料檔）`);
        }
        assert.equals(true, Object.keys(TROOP_COMMAND_CONFIG.tables.grade).length === 5, '學府等第表');
        assert.equals(true, Object.keys(TROOP_COMMAND_CONFIG.tables.quality).length === 4, '虎符品質表');
        assert.equals(1, TROOP_COMMAND_CONFIG.rank.min, '官階下限');
        assert.equals(10, TROOP_COMMAND_CONFIG.rank.max, '官階上限');
    });

    suite.test('除數來自資料檔：改資料檔的除數，強度跟著變（不寫死）', () => {
        const base = normalizeSource('fame', { fame: 750 });
        const cfg = { ...TROOP_COMMAND_CONFIG, sources: { ...TROOP_COMMAND_CONFIG.sources, fame: { ...TROOP_COMMAND_CONFIG.sources.fame, norm: 3000 } } };
        assert.equals(true, near(base, 0.5), '預設 1500 時 750 為 0.5');
        assert.equals(true, near(normalizeSource('fame', { fame: 750 }, cfg), 0.25), '除數 3000 時為 0.25');
    });

    suite.test('不飽和：資料上限 100 的六圍，100 的強度低於 1；超強者（110）乘數高於強者（100）', () => {
        const six = (v: number) => ({ stats: { str: v, int: v, lea: v, luk: v, cha: v, pol: v } });
        assert.equals(true, normalizeSource('stats', six(100)) < 1, '100 不飽和');
        const strong = calculateTroopCommandMultiplier(six(100), onlyCoef('stats')).multiplier;
        const super_ = calculateTroopCommandMultiplier(six(110), onlyCoef('stats')).multiplier;
        assert.equals(true, super_ > strong, `超強者 ${super_} > 強者 ${strong}`);
    });

    suite.test('戰場輸入：已生效來源（戰法、世家、虎符、適性、血脈）組輸入時一律排除；六圍只帶 luk／cha／pol', () => {
        const input = troopCommandInputOfGeneral({
            str: 100, int: 100, lea: 100, luk: 50, cha: 60, pol: 70,
            generalFame: 200, generalRank: 3, vitality: 50, maxVitality: 100,
            ultimateSlots: [{ inheritedFromGeneId: 'x' }, {}],
        });
        assert.equals('["cha","luk","pol"]', JSON.stringify(Object.keys(input.stats ?? {}).sort()), '六圍只帶尚未生效的三項');
        for (const key of ['tacticCount', 'familyCount', 'tally', 'aptitude', 'bloodlineCount', 'academyGrade', 'equipGain']) {
            assert.equals(true, !(key in input), `${key} 未設值`);
        }
        assert.equals(1, input.ultimateCount, '傳承奧義只計有 inheritedFromGeneId 的槽');
        assert.equals(50, input.stamina, '精力為 vitality 占 maxVitality 的百分比');
    });

    suite.test('戰場讀得到：係數>0 時，名聲、官階、奧義、精力、六圍（luk/cha/pol）都會改變小兵攻防', () => {
        const base = firstInfantryAttack(false, null, { generalFame: 1500 });
        assert.equals(true, base !== null, '有部署');
        const cases: Array<[TroopCommandSourceId, Record<string, unknown>, ((g: GeneralUnit) => void)?]> = [
            ['fame', { generalFame: 1500 }],
            ['rank', { generalRank: 5 }],
            ['stamina', { vitality: 100, maxVitality: 100 }],
            ['stats', { luk: 100, cha: 100, pol: 100 }],
            ['ultimate', {}, (g) => Object.assign(g, { ultimateSlots: [{ ultimateId: 'u', slot: 1, unlockReincarnation: 0, inheritedFromGeneId: 'g' }, { ultimateId: 'v', slot: 2, unlockReincarnation: 0 }, { ultimateId: 'w', slot: 3, unlockReincarnation: 0 }, { ultimateId: 'y', slot: 4, unlockReincarnation: 0 }, { ultimateId: 'z', slot: 5, unlockReincarnation: 0 }] })],
        ];
        for (const [id, extra, patch] of cases) {
            const cfg = onlyCoef(id);
            const withCoef = firstInfantryAttack(true, cfg, extra, patch);
            assert.equals(true, withCoef !== null && base !== null && withCoef > base, `${id} 應改變小兵攻擊（基準 ${base}，實際 ${withCoef}）`);
        }
    });

    suite.test('不重複計算：已生效來源即使係數>0，小兵攻防也不變', () => {
        const base = firstInfantryAttack(false, null, {});
        const live: Array<[TroopCommandSourceId, Record<string, unknown>]> = [
            ['tactic', { tacticSlots: [{ slotId: 's', tacticId: 't' }] }],
            ['family', {}],
            ['tally', {}],
            ['aptitude', { troopAptitude: { INFANTRY: 'S' } }],
            ['bloodline', { genes: [{ id: 'fury', level: 3 }] }],
        ];
        for (const [id, extra] of live) {
            const got = firstInfantryAttack(true, onlyCoef(id), extra);
            assert.equals(base, got, `${id} 已生效，組輸入時排除，攻擊不應改變`);
        }
    });

    suite.test('全 0 逐位元相同：固定種子跑 3 局整場戰鬥，開關開／關的完整紀錄（回合、傷亡、血量、攻防）完全一致', () => {
        for (const seed of [1, 7, 42]) {
            const off = runBattle(seed, false);
            const on = runBattle(seed, true);
            assert.equals(off, on, `seed ${seed} 開關開／關應逐位元相同`);
            const trace = JSON.parse(off) as unknown[][];
            assert.equals(true, trace.filter((row) => row[0] === 'turn').length === 4, `seed ${seed} 跑滿 4 回合`);
            assert.equals(true, trace.some((row) => row[0] === 'deploy' && row[2] === true), `seed ${seed} 有實際部署`);
        }
    });

    return suite;
}
