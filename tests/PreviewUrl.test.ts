import { previewSearch, setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest, worldTableOn } from '../assets/scripts/core/world/CityStartOwners';
import { ownerChangeFxOn } from '../assets/scripts/core/world/OwnerChangeFx';
import { TestSuite, assert } from './TestRunner';

export function createPreviewUrlSuite(): TestSuite {
    const suite = new TestSuite('PreviewUrl');
    suite.test('驗收網址參數只有預覽模式有效', () => {
        const g = globalThis as { location?: { search?: string } };
        const before = g.location;
        g.location = { search: '?worldTableOn=1&ownerChangeFx=1' };
        try {
            setPreviewUrlSwitches(false);
            assert.equals('', previewSearch());
            assert.isFalse(ownerChangeFxOn({}));
            setPreviewUrlSwitches(true);
            assert.isTrue(ownerChangeFxOn({}));
            // 天下總開關資料檔已開，網址不再是唯一來源：只驗強制關
            setWorldTableOnForTest(false);
            try { assert.isFalse(worldTableOn()); } finally { setWorldTableOnForTest(null); }
            assert.isTrue(worldTableOn());
        } finally {
            setPreviewUrlSwitches(false);
            g.location = before;
        }
    });
    return suite;
}
