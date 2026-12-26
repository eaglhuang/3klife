/**
 * PasserbyZhOnly.test.ts — 醉漢、歌女只在繁中出現；不與未滿 18 歲武將相鄰或配對（純函式）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ADULT_ONLY_MIN_AGE, isMinorAge, nearMinor, passerbyFreeFromMinor, passerbyShownIn, passerbyZhOnly,
} from '../assets/scripts/ui/civilian/PasserbyZhOnly';

export function createPasserbyZhOnlySuite(): TestSuite {
    const suite = new TestSuite('PasserbyZhOnly（醉漢、歌女只在繁中；不與未成年同框）');

    suite.test('只有醉漢、歌女是繁中專屬', () => {
        assert.isTrue(passerbyZhOnly('drunkard'));
        assert.isTrue(passerbyZhOnly('songstress'));
        assert.isFalse(passerbyZhOnly('blacksmith'));
        assert.isFalse(passerbyZhOnly('tavern_owner'));
        assert.isFalse(passerbyZhOnly('toString'));
    });

    suite.test('非 zh-TW 語系：醉漢、歌女不出現；其他路人照常', () => {
        for (const locale of ['en', 'ja', 'zh-CN']) {
            assert.isFalse(passerbyShownIn('drunkard', locale));
            assert.isFalse(passerbyShownIn('songstress', locale));
            assert.isTrue(passerbyShownIn('fisher', locale));
            assert.isTrue(passerbyShownIn('innkeeper', locale));
        }
        assert.isTrue(passerbyShownIn('drunkard', 'zh-TW'));
        assert.isTrue(passerbyShownIn('songstress', 'zh-TW'));
    });

    suite.test('未滿 18 歲的判定；查不到年齡當未成年', () => {
        assert.equals(ADULT_ONLY_MIN_AGE, 18);
        assert.isTrue(isMinorAge(17));
        assert.isTrue(isMinorAge(0));
        assert.isFalse(isMinorAge(18));
        assert.isFalse(isMinorAge(30));
        assert.isTrue(isMinorAge(undefined));
        assert.isTrue(isMinorAge(null));
        assert.isTrue(isMinorAge(Number.NaN));
    });

    suite.test('落點相鄰（水平距離在三個直徑內）算相鄰', () => {
        const d = 40;
        assert.isTrue(nearMinor(100, [100], d));
        assert.isTrue(nearMinor(100, [100 + d * 2], d));
        assert.isFalse(nearMinor(100, [100 + d * 4], d));
        assert.isFalse(nearMinor(100, [], d));
    });

    suite.test('醉漢、歌女靠近未成年武將時不能上場；成年武將旁或其他路人不受限', () => {
        const d = 40;
        assert.isFalse(passerbyFreeFromMinor('drunkard', 100, [110], d));
        assert.isFalse(passerbyFreeFromMinor('songstress', 100, [60], d));
        assert.isTrue(passerbyFreeFromMinor('drunkard', 100, [400], d));
        assert.isTrue(passerbyFreeFromMinor('fisher', 100, [110], d));
        assert.isTrue(passerbyFreeFromMinor('drunkard', 100, [], d));
    });

    return suite;
}
