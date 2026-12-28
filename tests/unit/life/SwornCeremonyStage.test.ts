/** 結拜搞笑演出：花版／裙版判斷、武將表情表查詢、時間線步驟 */
import { assert, TestSuite } from '../../TestRunner';
import {
    ceremonyVariantFor, childUnder18Flag, getFaceEntry, isUnder18, SWORN_FACE_DEFAULT, SWORN_FLOWER_BLOW_IDS, SWORN_FUNNY_CEREMONY_ENABLED, timelineAt,
} from '../../../assets/scripts/ui/life/SwornCeremonyStage';

export function createSwornCeremonyStageSuite(): TestSuite {
    const suite = new TestSuite('SwornCeremonyStage (結拜搞笑演出)');

    suite.test('開關預設關閉', () => {
        assert.equals(false, SWORN_FUNNY_CEREMONY_ENABLED);
    });

    suite.test('花版：名單內的少女任一人在就回 flower', () => {
        for (const girl of SWORN_FLOWER_BLOW_IDS) {
            assert.equals('flower', ceremonyVariantFor([girl, 'liu_bei'], false), girl);
            assert.equals('flower', ceremonyVariantFor(['guan_yu', girl], false), girl);
        }
        assert.equals('flower', ceremonyVariantFor(['dong_bai', 'tang_ji'], false));
    });

    suite.test('花版：玩家子嗣未滿 18 歲即使兩人都不在名單也回 flower', () => {
        assert.equals('flower', ceremonyVariantFor(['liu_bei', 'guan_yu'], true));
    });

    suite.test('未滿 18 判定：undefined、null、NaN 視為未滿；17 未滿、18 與 30 已滿', () => {
        assert.equals(true, isUnder18(undefined));
        assert.equals(true, isUnder18(null));
        assert.equals(true, isUnder18(NaN));
        assert.equals(true, isUnder18(17));
        assert.equals(false, isUnder18(18));
        assert.equals(false, isUnder18(30));
    });

    suite.test('子女未滿判定：空陣列 → false；一位 17 歲 → true；全部 20 歲 → false；年齡查不到 → true', () => {
        assert.equals(false, childUnder18Flag([], () => 20));
        assert.equals(true, childUnder18Flag(['a'], () => 17));
        assert.equals(false, childUnder18Flag(['a', 'b'], () => 20));
        assert.equals(true, childUnder18Flag(['a'], () => undefined));
    });

    suite.test('花版：under18 為 true 時 ceremonyVariantFor 回傳 flower', () => {
        assert.equals('flower', ceremonyVariantFor(['liu_bei', 'guan_yu'], childUnder18Flag(['kid'], () => 17)));
    });

    suite.test('裙版：兩人都不在名單且玩家子嗣已滿 18 歲', () => {
        assert.equals('skirt', ceremonyVariantFor(['liu_bei', 'guan_yu'], false));
        assert.equals('skirt', ceremonyVariantFor(['zhang_fei', 'zhao_yun'], false));
    });

    suite.test('表情表：已知武將回傳自己的膚色（張飛 deep、馬超 light）', () => {
        const zf = getFaceEntry('zhang_fei');
        assert.equals('zhang_fei', zf.generalId);
        assert.equals('deep', zf.skin);
        assert.equals('light', getFaceEntry('ma_chao').skin);
        assert.equals('light', getFaceEntry('huang_zhong').skin);
    });

    suite.test('表情表：未知武將回傳 DEFAULT，膚色 light', () => {
        const unknown = getFaceEntry('no_such_general');
        assert.equals(SWORN_FACE_DEFAULT, unknown);
        assert.equals('light', unknown.skin);
        assert.equals(SWORN_FACE_DEFAULT, getFaceEntry('constructor'));
    });

    suite.test('時間線：第一步之前為 intro，3.0 不在任何演出步驟內', () => {
        assert.equals('intro', timelineAt(3.0));
    });

    suite.test('時間線：3.4 起 wind_start，3.9 與 4.3 都在 stare_hold 內', () => {
        assert.equals('wind_start', timelineAt(3.4));
        assert.equals('stare_hold', timelineAt(3.9));
        assert.equals('stare_hold', timelineAt(4.3));
        assert.equals('fall', timelineAt(4.5));
    });

    suite.test('時間線：8.0 起為 end', () => {
        assert.equals('rite_done', timelineAt(7.9));
        assert.equals('end', timelineAt(8.0));
        assert.equals('end', timelineAt(9.0));
    });

    return suite;
}
