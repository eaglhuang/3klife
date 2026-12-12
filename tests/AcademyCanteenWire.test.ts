/**
 * 食堂推薦菜接線（PROG-2-11820）：每回合推薦、點了套用小回復、同回合只能吃一次
 */
import { assert, TestSuite } from './TestRunner';
import { canteenDishOfTurn, canteenEaten, canteenSeasonOfTurn, eatCanteenDish } from '../assets/scripts/core/systems/nurture/AcademyCanteenWire';
import { sessionView, type SessionViewModel } from '../assets/scripts/ui/core/AcademyFlowView';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function snap(over: Record<string, unknown> = {}): AcademyStateSnapshot {
    return { currentTurn: 5, childId: 'kid-1', energy: 50, energyMax: 100, mood: 50, graduated: false, stats: { str: 1, lea: 1, int: 1, pol: 1, cha: 1 }, ...over } as unknown as AcademyStateSnapshot;
}

export function createAcademyCanteenWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyCanteenWire (食堂接線 PROG-2-11820)');

    suite.test('精力已超過上限時吃菜不會掉精力', () => {
        for (let turn = 1; turn <= 36; turn++) {
            const r = eatCanteenDish(snap({ currentTurn: turn, energy: 120, energyMax: 100 }));
            assert.isTrue(r !== null && r.snapshot.energy >= 120, `第 ${turn} 回合精力不可下降`);
        }
    });

    suite.test('季節隨回合輪替：第 1 回合春、第 10 回合夏、第 19 回合秋、第 28 回合冬', () => {
        assert.equals('spring', canteenSeasonOfTurn(1));
        assert.equals('summer', canteenSeasonOfTurn(10));
        assert.equals('autumn', canteenSeasonOfTurn(19));
        assert.equals('winter', canteenSeasonOfTurn(28));
    });

    suite.test('同一回合同一孩子的推薦菜固定；菜單屬於該季', () => {
        const a = canteenDishOfTurn(snap());
        const b = canteenDishOfTurn(snap());
        assert.equals(a.id, b.id);
        assert.equals('spring', a.season);
    });

    suite.test('吃推薦菜：套用精力或心情回復、記下回合；同回合不能再吃；下一回合又能吃', () => {
        let found = { energy: false, mood: false };
        for (let turn = 1; turn <= 36 && !(found.energy && found.mood); turn++) {
            const before = snap({ currentTurn: turn });
            const dish = canteenDishOfTurn(before);
            const r = eatCanteenDish(before)!;
            assert.equals(turn, r.snapshot.canteenEatenTurn);
            assert.isTrue(canteenEaten(r.snapshot));
            assert.isTrue(eatCanteenDish(r.snapshot) === null, '同回合不能再吃');
            if (dish.effect.stat === 'energy') { found.energy = true; assert.equals(50 + dish.effect.amount, r.snapshot.energy); assert.equals(50, r.snapshot.mood); }
            else { found.mood = true; assert.equals(50 + dish.effect.amount, r.snapshot.mood); assert.equals(50, r.snapshot.energy); }
            assert.equals(50, before.energy, '不改原物件');
            assert.isFalse(canteenEaten({ ...r.snapshot, currentTurn: turn + 1 }));
        }
        assert.isTrue(found.energy && found.mood, '兩種效果都測到');
    });

    suite.test('精力不超過上限；結業後不能吃', () => {
        const full = snap({ energy: 99, energyMax: 100 });
        for (let turn = 1; turn <= 36; turn++) {
            const r = eatCanteenDish({ ...full, currentTurn: turn });
            assert.isTrue(r!.snapshot.energy <= 100);
        }
        assert.isTrue(eatCanteenDish(snap({ graduated: true })) === null);
    });

    suite.test('畫面：可操作回合顯示推薦菜並可按；吃過顯示已用餐且不可按；結算中不可按', () => {
        const real = (over: Record<string, unknown>): AcademyStateSnapshot => ({ ...createAcademySnapshot({ worldSeed: 'w', clanUuid: 'c', childId: 'kid-1', academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 } }, YINGCHUAN_GIMMICK), currentTurn: 5, ...over });
        const idleVm = (s: AcademyStateSnapshot, mode: SessionViewModel['mode'] = 'idle'): ReturnType<typeof sessionView> => sessionView({ snapshot: s, childName: 'k', mode, settle: null, notice: '', pickedCards: [] } as unknown as SessionViewModel);
        const view = idleVm(real({}));
        assert.isTrue(view.actives.btnAcCanteen === true && view.enabled.btnAcCanteen === true);
        assert.isTrue(view.texts.acCanteenLabel.indexOf('canteen.offer_') >= 0, view.texts.acCanteenLabel);
        const eaten = idleVm(real({ canteenEatenTurn: 5 }));
        assert.isTrue(eaten.enabled.btnAcCanteen === false);
        assert.isTrue(eaten.texts.acCanteenLabel.indexOf('canteen.eaten') >= 0);
        assert.isTrue(idleVm(real({}), 'settling').enabled.btnAcCanteen === false);
    });

    return suite;
}
