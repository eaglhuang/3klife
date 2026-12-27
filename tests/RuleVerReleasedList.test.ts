/**
 * 伺服器允許的規則版本改成「明列真正發布過的版本」（PROG-2-12709；總PM 12/25 10:20、21:20）。
 *
 * 鎖住：發布清單有跳號時（22 → 28 → 30）往回取最近 3 個發布過的版本，不靠數字往回算；
 * 清單不夠 3 個時往下補數字（跟舊行為一樣）；目前版本一定在內；清單裡比伺服器新的版本不算；
 * 過渡期 28 與 30 一起收；沒傳清單時與舊行為完全相同。
 */
import { assert, TestSuite } from './TestRunner';
import { decideRuleVer, keptRuleVers, RELEASED_RULE_VERS } from '../assets/scripts/shared/api/RuleVersion';

export function createRuleVerReleasedListSuite(): TestSuite {
    const suite = new TestSuite('RuleVerReleasedList');

    suite.test('跳號：伺服器 30、發布過 22／28／30 → 允許 30、28、22', () => {
        assert.equals('30,28,22', keptRuleVers(30, 3, [22, 28, 30]).join(','));
    });

    suite.test('過渡期 28 與 30 都重演；29（沒公開過）不在內也不影響', () => {
        const kept = keptRuleVers(30, 3, [22, 28, 30]);
        assert.equals('replay', decideRuleVer(28, 30, kept).mode);
        assert.equals('replay', decideRuleVer(30, 30, kept).mode);
        assert.equals('clamp', decideRuleVer(29, 30, kept).mode);
    });

    suite.test('清單不夠 3 個時往下補數字；目前版本一定在內；比伺服器新的不算', () => {
        assert.equals('22,21,20', keptRuleVers(22, 3, [22, 28, 30]).join(','));
        assert.equals('25,22,21', keptRuleVers(25, 3, [22, 28]).join(','));
        assert.equals('2,1', keptRuleVers(2, 3, []).join(','));
    });

    suite.test('v61 公開 34 後：伺服器 34 收 34、30、28（總PM 12/26 12:15）', () => {
        assert.equals('34,30,28', keptRuleVers(34).join(','));
        assert.isTrue(RELEASED_RULE_VERS.indexOf(34) >= 0);
    });

    suite.test('v62 公開 35 後：伺服器 35 收 35、34、30（總PM 12/26 21:55）', () => {
        assert.equals('35,34,30', keptRuleVers(35).join(','));
    });

    suite.test('v63 公開 37 後：伺服器 37 收 37、35、34（36 沒公開過）', () => {
        assert.equals('37,35,34', keptRuleVers(37).join(','));
    });

    suite.test('v64 公開 38、1228-a 40（總PM 12/27）：伺服器 38 收 38、37、35；40 收 40、38、37', () => {
        assert.equals('38,37,35', keptRuleVers(38).join(','));
        assert.equals('40,38,37', keptRuleVers(40).join(','));
    });

    suite.test('44 保留在清單（使用者 12/27 21:22「好，一起補」）、第一年完整版 45、下一版 46：45 收 45、44、40；46 收 46、45、44', () => {
        assert.equals('44,40,38', keptRuleVers(44).join(','));
        assert.equals('45,44,40', keptRuleVers(45).join(','));
        assert.equals('46,45,44', keptRuleVers(46).join(','));
    });

    suite.test('沒傳清單時與舊行為相同（數字往回算）', () => {
        assert.equals('30,29,28', keptRuleVers(30, 3, []).join(','));
        assert.isTrue(Array.isArray(RELEASED_RULE_VERS));
        assert.isTrue(RELEASED_RULE_VERS.every((v, i, a) => Number.isInteger(v) && v >= 1 && (i === 0 || v > a[i - 1])), '清單遞增、整數');
    });

    return suite;
}
