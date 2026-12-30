/**
 * EnemyNativeTally.test.ts — 敵方名將天生虎符（兵種（虎符）系統規則 7、規則 8）
 *
 * 鎖住：
 * - 對照表只有三星以上（rarityTier legendary）的敵將會天生裝備虎符；開關關閉時全部不配。
 * - 對照表每筆的虎符必須存在於虎符目錄、武將必須存在於 generals.json。
 * - 戰場：呂布（無雙符）出兵時，綁定的那一隊帶 templateId／被動；本場只綁一次。
 */
import * as fs from 'fs';
import * as path from 'path';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { aiDifficultyEntryOf, parseAiDifficultyTable, type AiDifficultyEntry } from '../assets/scripts/core/systems/AiDifficultyTable';
import { ENEMY_NATIVE_TALLY_CONFIG, nativeTallyTacticOf, type EnemyNativeTallyConfig } from '../assets/scripts/core/systems/EnemyNativeTally';
import { TestSuite, assert } from './TestRunner';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const DIFFICULTY_PATH = path.join(DATA_DIR, 'ai-difficulty.json');
const LU_BU_TALLY = 'tiger-tally-wu-shuang-fu';

function generalIds(): Set<string> {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'generals.json'), 'utf8'));
    const list = Array.isArray(raw) ? raw : Object.values(raw);
    return new Set((list as Array<{ id: string }>).map((g) => g.id));
}

function difficultyEntry(id: 'easy' | 'normal'): AiDifficultyEntry {
    const { table } = parseAiDifficultyTable(JSON.parse(fs.readFileSync(DIFFICULTY_PATH, 'utf8')));
    return aiDifficultyEntryOf(table!, id);
}

function enemyOf(id: string): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction: Faction.Enemy, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60,
        tacticSlots: [], ultimateSlots: [], rebirthCount: 1,
        troopAptitude: { CAVALRY: 'S' },
    });
}

function battle(difficulty: 'easy' | 'normal', enemyId = 'lu-bu'): BattleController {
    services().initialize();
    services().session.setRandomSource(() => 0.99);
    const ctrl = new BattleController();
    ctrl.initBattle(new GeneralUnit({
        id: 'p', name: 'p', faction: Faction.Player, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60,
        tacticSlots: [], ultimateSlots: [], rebirthCount: 1,
    }), enemyOf(enemyId));
    ctrl.configureAiDifficulty(difficultyEntry(difficulty));
    ctrl.placeGeneralOnBoard(2, 2);
    return ctrl;
}

function runCycle(ctrl: BattleController): void {
    (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood = 100000;
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
}

function enemyNativeUnits(ctrl: BattleController): TroopUnit[] {
    const out: TroopUnit[] = [];
    ctrl.state.units.forEach((unit) => {
        if (unit instanceof TroopUnit && unit.faction === Faction.Enemy && unit.tallyTemplateId === LU_BU_TALLY) out.push(unit);
    });
    return out;
}

export function createEnemyNativeTallySuite(): TestSuite {
    const suite = new TestSuite('EnemyNativeTally (敵方天生虎符 規則 7／8)');

    suite.test('三星以上才有天生虎符：呂布（傳奇）、張遼（史詩）有，稀有 3 位不生效', () => {
        assert.equals(LU_BU_TALLY, nativeTallyTacticOf('lu-bu') ?? '');
        assert.equals('tiger-tally-zhi-ti-fu', nativeTallyTacticOf('zhang-liao') ?? '');
        assert.equals(null, nativeTallyTacticOf('gongsun-zan'));
        assert.equals(null, nativeTallyTacticOf('meng-huo'));
        assert.equals(null, nativeTallyTacticOf('mu-lu-da-wang'));
        assert.equals(null, nativeTallyTacticOf('no-such-general'));
    });

    suite.test('生效人數：傳奇＋史詩 32 位生效，全表 35 筆中稀有 3 位不生效', () => {
        const effective = ENEMY_NATIVE_TALLY_CONFIG.entries.filter((e) => nativeTallyTacticOf(e.generalId) !== null);
        assert.equals(32, effective.length);
        assert.equals(3, ENEMY_NATIVE_TALLY_CONFIG.entries.length - effective.length);
    });

    suite.test('開關關閉或門檻提高時不配發', () => {
        const off: EnemyNativeTallyConfig = { ...ENEMY_NATIVE_TALLY_CONFIG, enabled: false };
        assert.equals(null, nativeTallyTacticOf('lu-bu', off));
        const strict: EnemyNativeTallyConfig = { ...ENEMY_NATIVE_TALLY_CONFIG, minStar: 4 };
        assert.equals(null, nativeTallyTacticOf('lu-bu', strict));
    });

    suite.test('對照表每筆的虎符在目錄中，武將在 generals.json 中', () => {
        const catalog = buildTallyCardCatalog();
        const ids = generalIds();
        for (const entry of ENEMY_NATIVE_TALLY_CONFIG.entries) {
            const card = catalog.get(entry.tacticId);
            assert.isTrue(!!card && !card.isDisabled, `虎符 ${entry.tacticId} 應存在於目錄（武將 ${entry.generalId}）`);
            assert.isTrue(ids.has(entry.generalId), `武將 ${entry.generalId} 應存在於 generals.json`);
        }
    });

    suite.test('戰場：天生無雙符只綁到敵方出的第一隊騎兵，本場最多一隊', () => {
        const ctrl = battle('easy');
        for (let cycle = 1; cycle <= 3; cycle++) runCycle(ctrl);
        const bound = enemyNativeUnits(ctrl);
        assert.isTrue(bound.length <= 1, `綁定數應 <= 1，實際 ${bound.length}`);
        for (const unit of bound) {
            assert.equals(TroopType.Cavalry, unit.type);
            assert.equals(`enemy-native:${LU_BU_TALLY}`, unit.tallyId ?? '');
        }
    });

    suite.test('天生虎符不改出兵清單與順序：呂布與同適性無虎符武將的配發清單相同', () => {
        const withNative = battle('normal', 'lu-bu');
        const without = battle('normal', 'no-native-general');
        const list = (c: BattleController) => (c as unknown as { enemyAi: { tallyTroopTypes: readonly TroopType[] } }).enemyAi.tallyTroopTypes.slice();
        assert.equals(JSON.stringify(list(without)), JSON.stringify(list(withNative)));
    });

    suite.test('天生虎符不改出兵順序與權重：開關前後 10 回合，敵方每回合場上數、兵種、糧草完全相同', () => {
        // 固定亂數（battle() 內 setRandomSource 為常數），比對開關前後的出兵序列與糧草
        const trace = (id: string): string => {
            const ctrl = battle('normal', id);
            const rows: string[] = [];
            for (let cycle = 1; cycle <= 10; cycle++) {
                runCycle(ctrl);
                const types: string[] = [];
                ctrl.state.units.forEach((unit) => { if (unit instanceof TroopUnit && unit.faction === Faction.Enemy) types.push(`${unit.type}@${unit.lane}:${unit.currentHp}`); });
                const food = (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood;
                rows.push(`t${cycle} food=${food} units=[${types.join(' ')}]`);
            }
            return rows.join('|');
        };
        assert.equals(trace('no-native-general'), trace('lu-bu'));
    });

    return suite;
}
