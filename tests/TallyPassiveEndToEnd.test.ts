/**
 * TallyPassiveEndToEnd.test.ts — 16 張已接被動的虎符：出陣→實際戰鬥→效果生效；並能被出陣判定放行。
 * 綁定走正式路徑（BattleController.tryDeployTroop 帶 tally，內部 bindTallyAffinity）；不直接呼叫被動 helper。
 * 對照組：同兵種、同戰場、不帶卡。南蠻象兵／勇士／豹騎三張維持擋。
 */
import { Faction, TroopType, TerrainType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { tallyBattleInfoOf } from '../assets/scripts/core/systems/TigerTallyStar';
import { isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { SeededRandom } from '../assets/scripts/core/systems/SeededRandom';
import { TestSuite, assert } from './TestRunner';

type Metric = 'enemyLost' | 'ownLost' | 'ownDepthGain' | 'defected';

interface PassiveCase {
    tacticId: string;
    troop: TroopType;
    quality: string;
    /** 戰場地形（僅此格列，預設平原） */
    terrain?: TerrainType;
    enemy: TroopType;
    /** 敵軍出生列（預設 3；金帆需貼身 1） */
    spawnDepth?: number;
    /** 比對方向：card 相對對照組 > 或 < */
    metric: Metric;
    op: '>' | '<';
    /** 敵方血量比例（鷹視狼顧：殘兵才策反） */
    enemyHpRatio?: number;
}

const CASES: readonly PassiveCase[] = [
    { tacticId: 'tiger-tally-dan-yang', troop: TroopType.Infantry, quality: 'R', terrain: TerrainType.Mountain, enemy: TroopType.Infantry, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-tie-qi', troop: TroopType.Cavalry, quality: 'SR', enemy: TroopType.Infantry, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-changshan-nu', troop: TroopType.Cavalry, quality: 'R', enemy: TroopType.Infantry, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-teng-jia', troop: TroopType.Infantry, quality: 'R', enemy: TroopType.Infantry, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-xian-deng', troop: TroopType.Archer, quality: 'R', enemy: TroopType.Infantry, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-jie-fan', troop: TroopType.Infantry, quality: 'R', enemy: TroopType.Infantry, metric: 'ownDepthGain', op: '>' },
    { tacticId: 'tiger-tally-da-qiao', troop: TroopType.Archer, quality: 'R', enemy: TroopType.Infantry, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-wu-guo', troop: TroopType.Navy, quality: 'SR', terrain: TerrainType.River, enemy: TroopType.Infantry, metric: 'ownDepthGain', op: '>' },
    { tacticId: 'tiger-tally-jin-fan', troop: TroopType.Infantry, quality: 'SR', terrain: TerrainType.River, enemy: TroopType.Infantry, spawnDepth: 1, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-bai-er', troop: TroopType.Shield, quality: 'R', enemy: TroopType.Archer, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-yuan-rong', troop: TroopType.Archer, quality: 'SR', enemy: TroopType.Infantry, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-long-dan', troop: TroopType.Cavalry, quality: 'SR', enemy: TroopType.Infantry, metric: 'ownDepthGain', op: '>' },
    { tacticId: 'tiger-tally-hu-chi-fu', troop: TroopType.Infantry, quality: 'SR', enemy: TroopType.Infantry, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-e-lai-fu', troop: TroopType.Infantry, quality: 'SR', enemy: TroopType.Infantry, metric: 'ownLost', op: '<' },
    { tacticId: 'tiger-tally-feng-xiao-fu', troop: TroopType.Archer, quality: 'SR', enemy: TroopType.Infantry, metric: 'enemyLost', op: '>' },
    { tacticId: 'tiger-tally-lang-gu-fu', troop: TroopType.Archer, quality: 'SR', enemy: TroopType.Infantry, metric: 'defected', op: '>', enemyHpRatio: 0.2 },
];

/** 南蠻三張維持擋（象兵有被動但規格未定；勇士、豹騎為裁定追加、無被動） */
const KEPT_BLOCKED = ['tiger-tally-nan-man', 'tiger-tally-nan-man-yong-shi', 'tiger-tally-nan-man-bao-qi'];

const TURNS = 4;
/** 固定亂數種子：戰鬥擲骰可重現，對照組每次一致 */
const FIXED_SEED = 1;

function hero(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [], ultimateSlots: [], rebirthCount: 0,
    } as unknown as ConstructorParameters<typeof GeneralUnit>[0]);
}

interface Outcome { enemyLost: number; ownLost: number; ownDepthGain: number; defected: boolean }

/** 走正式綁定路徑出陣、跑幾回合戰鬥；tacticId 為 null 時是不帶卡的對照組 */
function fight(c: PassiveCase, tacticId: string | null): Outcome {
    services().initialize();
    const sess = services().session as unknown as { _random: () => number };
    const savedRandom = sess._random;
    const rng = new SeededRandom(FIXED_SEED);
    sess._random = () => rng.next();
    try {
        return fightWithSeed(c, tacticId);
    } finally {
        sess._random = savedRandom;
    }
}

function fightWithSeed(c: PassiveCase, tacticId: string | null): Outcome {
    const ctrl = new BattleController();
    ctrl.initBattle(hero('p', Faction.Player), hero('e', Faction.Enemy));
    ctrl.tallyInfoOf = (uid) => (tacticId ? tallyBattleInfoOf({ uid, templateId: tacticId, star: 1, quality: c.quality } as never) : null);
    ctrl.placeGeneralOnBoard(2, 2);
    if (c.terrain) for (let d = 0; d < 6; d++) { const cell = ctrl.state.getCell(2, d); if (cell) cell.terrain = c.terrain; }

    const enemyId = ctrl.qaSpawnTroop(Faction.Enemy, c.enemy, 2, c.spawnDepth ?? 3);
    assert.isTrue(enemyId !== null, '敵軍出生');
    const enemy = ctrl.state.units.get(enemyId!)!;
    if (c.enemyHpRatio !== undefined) enemy.currentHp = Math.max(1, Math.floor(enemy.maxHp * c.enemyHpRatio));
    const enemyHp0 = enemy.currentHp;

    const deployed = tacticId
        ? ctrl.tryDeployTroop(c.troop, 2, undefined, { tally: { cardUid: 'card-1', templateId: tacticId, quality: c.quality } })
        : ctrl.tryDeployTroop(c.troop, 2);
    assert.isTrue(deployed.ok, '出陣：' + String(deployed.reason));
    const unit = deployed.unit!;
    const ownHp0 = unit.currentHp;
    const depth0 = unit.depth;

    let defected = false;
    for (let t = 0; t < TURNS; t++) {
        (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood = 100000;
        ctrl.resolvePlayerTurn();
        // 策反發生在己方回合開始；記下曾經轉為我方（之後可能陣亡，不能只看最後狀態）
        if (enemy.faction === Faction.Player) defected = true;
        ctrl.resolveEnemyTurn();
        ctrl.finalizeEnemyTurn();
    }
    const enemyNow = ctrl.state.units.get(enemyId!);
    const ownNow = ctrl.state.units.get(unit.id);
    return {
        enemyLost: enemyHp0 - (enemyNow?.currentHp ?? 0),
        ownLost: ownHp0 - (ownNow?.currentHp ?? 0),
        ownDepthGain: (ownNow?.depth ?? depth0) - depth0,
        defected,
    };
}

function metricValue(o: Outcome, m: Metric): number {
    if (m === 'defected') return o.defected ? 1 : 0;
    return o[m];
}

export function createTallyPassiveEndToEndSuite(): TestSuite {
    const suite = new TestSuite('TallyPassiveEndToEnd (16 張已接被動：出陣→戰鬥生效；南蠻三張維持擋)');
    const catalog = buildTallyCardCatalog();

    for (const c of CASES) {
        suite.test(`${c.tacticId}：出陣放行，戰鬥中效果生效（對照不帶卡）`, () => {
            const entry = catalog.get(c.tacticId);
            assert.isTrue(entry !== undefined, '目錄有此卡');
            // 介面判定：有被動就放行（改之前這裡會擋住）
            assert.isFalse(isTallyCardPendingEffect({ battleSkillId: entry!.battleSkillId }), '出陣判定放行');

            const card = fight(c, c.tacticId);
            const control = fight(c, null);
            const cv = metricValue(card, c.metric);
            const kv = metricValue(control, c.metric);
            const ok = c.op === '>' ? cv > kv : cv < kv;
            assert.isTrue(ok, `${c.tacticId} ${c.metric}：帶卡 ${cv} 應 ${c.op} 對照 ${kv}`);
        });
    }

    suite.test('南蠻象兵、南蠻勇士、南蠻豹騎仍擋（不因有被動而放行）', () => {
        for (const id of KEPT_BLOCKED) {
            const entry = catalog.get(id);
            assert.isTrue(entry !== undefined, `目錄有 ${id}`);
            assert.isTrue(isTallyCardPendingEffect({ battleSkillId: entry!.battleSkillId }), `${id} 仍擋`);
        }
    });

    return suite;
}
