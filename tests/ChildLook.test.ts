// @spec-source → 孩子 7、11、15 歲三個樣子
import { assert, TestSuite } from './TestRunner';
import { childLookPaths, childLookStage, familyChildLookPaths, pendingChildLookCard } from '../assets/scripts/core/systems/ChildLook';

export function createChildLookSuite(): TestSuite {
    const suite = new TestSuite('孩子三個樣子');

    suite.test('年齡推樣子：含季齡小數與缺值', () => {
        const got = [6.75, 7, 10.75, 11, 14.75, 15, 40, undefined, NaN].map((age) => String(childLookStage(age)));
        assert.equals('null,7,7,11,11,15,15,null,null', got.join());
    });

    suite.test('祖念／祖晴先找本人圖，親生孩子用共用圖；未滿 7 照現有圖', () => {
        assert.equals('sprites/generals/child-look/zu_nian_11,sprites/generals/child-look/child_m_11',
            childLookPaths({ id: 'child_first_year_entrusted', gender: '男', age: 12 }).join());
        assert.equals('sprites/generals/child-look/zu_qing_7', childLookPaths({ id: 'child_first_year_entrusted', gender: '女', age: 7 })[0]);
        assert.equals('sprites/generals/child-look/child_f_15', childLookPaths({ id: 'kid_1', gender: '女', age: 16 }).join());
        assert.equals(0, childLookPaths({ id: 'kid_1', gender: '男', age: 3 }).length);
    });

    suite.test('換樣子卡：11 先、15 後，看過不重出，沒看的下一季還在', () => {
        const seen = new Set<string>();
        const next = (age: number) => pendingChildLookCard(age, (id) => seen.has(id));
        assert.equals(null, next(10.75));
        assert.equals(11, next(11));
        assert.equals(11, next(11.25), '被擠掉不消失');
        seen.add('child_look_11');
        assert.equals(null, next(14.75));
        assert.equals(15, next(15));
        seen.add('child_look_15');
        assert.equals(null, next(20));
    });

    suite.test('只有親生與託付的孩子換圖；收養的名將照本人圖', () => {
        const roster = [{ id: 'kid', gender: '男', age: 12 }, { id: 'zhao_yun', gender: '男', age: 30 }];
        assert.equals(1, familyChildLookPaths('kid', roster, 'biological').length);
        assert.equals(0, familyChildLookPaths('zhao_yun', roster, 'adopted').length);
        assert.equals(0, familyChildLookPaths('zhao_yun', roster, undefined).length);
        assert.equals(0, familyChildLookPaths('gone', roster, 'biological').length);
    });

    return suite;
}
