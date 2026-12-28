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
    troopCommandRankOf,
} from '../assets/scripts/battle/shared/TroopCommandInputs';
import {
    academyGradeOfHistory,
    historicalAcademyStrengthOf,
    withTroopCommandLobby,
    equipGainOfGeneral,
    meritCountOf,
    troopCommandLobbyInputOf,
    type TroopCommandLobbyInput,
} from '../assets/scripts/core/systems/TroopCommandLobbyInput';
import { BATTLE_MILESTONES } from '../assets/scripts/core/systems/BattleRecordStats';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/** 只開一個來源（coef 1、cap 1），其餘 0；總上限 1。 */
function onlyCoef(id: TroopCommandSourceId | null, coef = 1): TroopCommandConfig {
    const sources = { ...TROOP_COMMAND_CONFIG.sources };
    for (const key of TROOP_COMMAND_SOURCE_IDS) sources[key] = { ...sources[key], coef: 0, cap: 1 };
    if (id) sources[id] = { ...sources[id], coef, cap: 1 };
    return { ...TROOP_COMMAND_CONFIG, totalCap: 1, abilityBase: 0, sources };
}

/** 指定來源開啟（coef、cap 1），其餘 0；總上限 1。 */
function coefOn(ids: TroopCommandSourceId[], coef: number): TroopCommandConfig {
    const sources = { ...TROOP_COMMAND_CONFIG.sources };
    for (const key of TROOP_COMMAND_SOURCE_IDS) sources[key] = { ...sources[key], coef: 0, cap: 1 };
    for (const id of ids) sources[id] = { ...sources[id], coef, cap: 1 };
    return { ...TROOP_COMMAND_CONFIG, totalCap: 1, abilityBase: 0, sources };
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
    return runBattleWith(seed, on, null, { generalFame: 300, generalRank: 2, vitality: 60 });
}

/** 同 runBattle，但可指定主將資料與試係數（用來模擬「大廳組好的輸入」）。 */
function runBattleWith(seed: number, on: boolean, cfg: TroopCommandConfig | null, pExtra: Record<string, unknown>): string {
    setTroopCommandOverride(on);
    setTroopCommandConfigOverride(cfg);
    try {
        services().initialize();
        services().session.setRandomSource(lcg(seed));
        const ctrl = new BattleController();
        ctrl.initBattle(
            general('p', Faction.Player, pExtra),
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

    suite.test('守門：正式設定下，沒有「讀不到資料」的來源被上線', () => {
        const problems = troopCommandGateProblems((id) => TROOP_COMMAND_CONFIG.sources[id].coef);
        assert.equals('[]', JSON.stringify(problems), '正式設定不得有無資料來源的係數>0');
    });

    suite.test('守門會紅：讀不到資料的來源（mood）係數>0 時，守門回報它', () => {
        const problems = troopCommandGateProblems((id) => (id === 'mood' ? 1 : 0));
        assert.equals('["mood"]', JSON.stringify(problems), '無戰場資料來源的係數>0 必須被擋下');
    });

    suite.test('戰場政策表涵蓋 16 個來源，且只有 4 種處理方式', () => {
        for (const id of TROOP_COMMAND_SOURCE_IDS) {
            const policy = TROOP_COMMAND_BATTLE_POLICY[id];
            assert.equals(true, ['readable', 'partial', 'live-excluded', 'unreadable'].includes(policy), `${id} 有處理方式`);
        }
        const unreadable = TROOP_COMMAND_SOURCE_IDS.filter((id) => TROOP_COMMAND_BATTLE_POLICY[id] === 'unreadable');
        assert.equals('["item","network","mood"]', JSON.stringify(unreadable), '無資料來源清單（學府、裝備、戰功已由大廳帶入）');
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

    suite.test('全 0 逐位元相同：係數全 0（資料檔以外的零設定）時，固定種子跑 3 局整場戰鬥，開關開／關的完整紀錄完全一致', () => {
        for (const seed of [1, 7, 42]) {
            const off = runBattle(seed, false);
            const on = runBattleWith(seed, true, onlyCoef(null), {});
            assert.equals(off, on, `seed ${seed} 開關開／關應逐位元相同`);
            const trace = JSON.parse(off) as unknown[][];
            assert.equals(true, trace.filter((row) => row[0] === 'turn').length === 4, `seed ${seed} 跑滿 4 回合`);
            assert.equals(true, trace.some((row) => row[0] === 'deploy' && row[2] === true), `seed ${seed} 有實際部署`);
        }
    });

    suite.test('大廳輸入：學府評級取最近一屆；沒有結業紀錄（舊存檔）時不設，不猜', () => {
        const rec = (grade: string, cohort: number) => ({ cohort, academyId: 'yingchuan', grade, titleId: null, factors: [], mentorBonds: {} });
        assert.equals('S', academyGradeOfHistory([rec('B', 1), rec('S', 2)]), '取最後一屆');
        assert.equals(undefined, academyGradeOfHistory(undefined), '欄位缺失不設');
        assert.equals(undefined, academyGradeOfHistory([]), '空紀錄不設');
    });

    suite.test('大廳輸入：裝備增量只計本人穿戴的格位，加總定義表數值（SSR 青龍偃月刀 147 ＋ 青玉佩 24）', () => {
        const records = [
            { Inventory_ID: 'w1', Item_Type: 'OTHER', Gear_ID: 'GEAR_WEAPON_GREEN_DRAGON_GLAIVE', equippedBy: 'p', slotId: 'WEAPON' },
            { Inventory_ID: 'a1', Item_Type: 'OTHER', Gear_ID: 'GEAR_ACCESSORY_JADE_PENDANT', equippedBy: 'p', slotId: 'ACCESSORY' },
            { Inventory_ID: 'w2', Item_Type: 'OTHER', Gear_ID: 'GEAR_WEAPON_GREEN_DRAGON_GLAIVE', equippedBy: 'other', slotId: 'WEAPON' },
        ] as unknown as InventoryRecord[];
        assert.equals(171, equipGainOfGeneral(records, 'p'), '本人穿戴的兩件');
        assert.equals(0, equipGainOfGeneral(records, 'nobody'), '沒有穿戴為 0');
    });

    suite.test('大廳輸入：戰功稱號數＝名冊已達成的里程碑數；組輸入只帶取得到的欄位', () => {
        const ms = BATTLE_MILESTONES.slice(0, 2).map((m) => m.id);
        assert.equals(2, meritCountOf({ id: 'p', battleRecord: { milestones: ms } }), '已達成兩項');
        assert.equals(0, meritCountOf({ id: 'p' }), '沒有戰功紀錄為 0');
        const input: TroopCommandLobbyInput = troopCommandLobbyInputOf({ id: 'p' }, []);
        assert.equals(false, 'academyGrade' in input, '沒有結業紀錄不帶學府');
        assert.equals(0, input.equipGain, '沒有裝備為 0');
    });

    suite.test('官階換算集中一處：顯示值＝舊值＋1，舊值 0 與 1 得到不同強度', () => {
        assert.equals(1, troopCommandRankOf(0), '舊 0 → 顯示 1');
        assert.equals(2, troopCommandRankOf(1), '舊 1 → 顯示 2');
        assert.equals(undefined, troopCommandRankOf(undefined), '缺值不設');
        const at = (rank: number) => calculateTroopCommandMultiplier(troopCommandInputOfGeneral({ str: 0, int: 0, lea: 0, luk: 0, cha: 0, pol: 0, generalRank: rank }), onlyCoef('rank')).multiplier;
        assert.equals(1, at(0), '舊 0（顯示 1，最低）強度 0');
        assert.equals(true, at(1) > at(0), '舊 1 比舊 0 強');
        assert.equals(true, at(5) > at(4), '舊 5 比舊 4 強（最高階仍有差）');
    });

    suite.test('大廳來源：學府、裝備、戰功係數>0 時，主將出陣的小兵攻擊都改變（已接戰場）', () => {
        const base = firstInfantryAttack(false, null, {});
        const cases: Array<[TroopCommandSourceId, TroopCommandLobbyInput]> = [
            ['academy', { academyGrade: 'S' }],
            ['equipment', { equipGain: 171 }],
            ['merit', { meritCount: 6 }],
        ];
        for (const [id, lobby] of cases) {
            const got = firstInfantryAttack(true, onlyCoef(id), { troopInput: lobby });
            assert.equals(true, got !== null && base !== null && got > base, `${id} 應改變小兵攻擊（基準 ${base}，實際 ${got}）`);
        }
    });

    suite.test('敵方同規則：同樣的大廳輸入，敵我統軍乘數相同', () => {
        setTroopCommandOverride(true);
        setTroopCommandConfigOverride(coefOn(['academy', 'equipment', 'merit'], 0.1));
        try {
            services().initialize();
            const lobby = { academyGrade: 'A', equipGain: 300, meritCount: 4 };
            const ctrl = new BattleController();
            ctrl.initBattle(general('p', Faction.Player, { troopInput: lobby }), general('e', Faction.Enemy, { troopInput: lobby }));
            const mp = ctrl.troopCommandMultiplierOf(Faction.Player);
            const me = ctrl.troopCommandMultiplierOf(Faction.Enemy);
            assert.equals(true, mp > 1, '我方有加成');
            assert.equals(mp, me, '敵方同規則');
        } finally {
            setTroopCommandOverride(null);
            setTroopCommandConfigOverride(null);
        }
    });

    suite.test('中斷撿回一致：大廳輸入與係數不變時，重建的整場戰鬥紀錄逐位元相同，且與不加成不同', () => {
        const lobby = { academyGrade: 'S', equipGain: 171, meritCount: 6 };
        const cfg = coefOn(['academy', 'equipment', 'merit'], 0.1);
        const extra = { generalFame: 300, generalRank: 2, vitality: 60, troopInput: lobby };
        for (const seed of [1, 42]) {
            const first = runBattleWith(seed, true, cfg, extra);
            const rebuilt = runBattleWith(seed, true, cfg, { ...extra, troopInput: { ...lobby } });
            assert.equals(first, rebuilt, `seed ${seed} 重建後一致`);
            assert.equals(true, first !== runBattle(seed, false), `seed ${seed} 加成確實生效（與不加成不同）`);
        }
    });

    suite.test('歷史武將（非學府學生）學府強度＝預設值，高於畢業生平均（依資料檔的評等分布與強度表算）', () => {
        const hist = TROOP_COMMAND_CONFIG.historical?.academy;
        const counts = hist?.gradeCounts ?? {};
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        const weighted = Object.keys(counts).reduce((acc, g) => acc + counts[g] * (TROOP_COMMAND_CONFIG.tables.grade[g] ?? 0), 0);
        const average = weighted / total;
        assert.equals(180, total, '樣本 180 局');
        assert.equals(true, Math.abs(average - 0.3167) < 0.001, `畢業生平均 ${average}`);
        const strength = historicalAcademyStrengthOf({ id: 'cao-cao', isHistorical: true }) ?? -1;
        assert.equals(hist?.defaultStrength, strength, '歷史武將取資料檔預設值');
        assert.equals(true, strength > average && strength <= 1, `歷史 ${strength} > 平均 ${average}`);
    });

    suite.test('子嗣未入學（非史實、沒有結業紀錄）學府強度為 0；有評級的學生以評級為準', () => {
        const kid = troopCommandLobbyInputOf({ id: 'kid' }, []);
        assert.equals(false, 'academyStrength' in kid, '子嗣不帶學府強度');
        const rec = { cohort: 1, academyId: 'yingchuan', grade: 'C', titleId: null, factors: [], mentorBonds: {} };
        const graduate = troopCommandLobbyInputOf({ id: 'g', isHistorical: true, academyGraduateHistory: [rec] }, []);
        assert.equals('C', graduate.academyGrade, '有評級以評級為準');
        assert.equals(false, 'academyStrength' in graduate, '有評級不再套歷史強度');
        const view = (troopInput: unknown) => ({ str: 0, int: 0, lea: 0, luk: 0, cha: 0, pol: 0, troopInput }) as Parameters<typeof troopCommandInputOfGeneral>[0];
        assert.equals(0, normalizeSource('academy', troopCommandInputOfGeneral(view(kid))), '子嗣強度 0');
        assert.equals(1, calculateTroopCommandMultiplier(troopCommandInputOfGeneral(view(kid)), coefOn(['academy'], 1)).multiplier, '子嗣乘數 1');
    });

    suite.test('歷史強度生效：係數>0 時，歷史武將出陣的小兵攻擊改變', () => {
        const base = firstInfantryAttack(false, null, {});
        const got = firstInfantryAttack(true, coefOn(['academy'], 0.5), { troopInput: { academyStrength: historicalAcademyStrengthOf({ id: 'h', isHistorical: true }) } });
        assert.equals(true, got !== null && base !== null && got > base, `歷史強度應改變攻擊（基準 ${base}，實際 ${got}）`);
    });

    suite.test('敵將同規則：敵將沒有名冊結業紀錄，歷史敵將也吃到學府強度，與我方歷史主將乘數相同', () => {
        setTroopCommandOverride(true);
        setTroopCommandConfigOverride(coefOn(['academy'], 0.5));
        try {
            services().initialize();
            const ctrl = new BattleController();
            const hero = withTroopCommandLobby({ id: 'lu-bu', isHistorical: true });
            const foe = withTroopCommandLobby({ id: 'cao-cao', isHistorical: true });
            ctrl.initBattle(general('p', Faction.Player, { troopInput: hero.troopInput }), general('e', Faction.Enemy, { troopInput: foe.troopInput }));
            const mp = ctrl.troopCommandMultiplierOf(Faction.Player);
            const me = ctrl.troopCommandMultiplierOf(Faction.Enemy);
            assert.equals(true, me > 1, `敵將有值（乘數 ${me}）`);
            assert.equals(mp, me, '敵我同規則');
        } finally {
            setTroopCommandOverride(null);
            setTroopCommandConfigOverride(null);
        }
    });

    return suite;
}
