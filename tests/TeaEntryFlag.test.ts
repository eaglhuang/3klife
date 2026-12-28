import { TestSuite, assert } from './TestRunner';
import { teaBrewEnabled } from '../assets/scripts/core/systems/life/TeaBrewFlag';

export function createTeaEntryFlagSuite(): TestSuite {
    const suite = new TestSuite('TeaEntryFlag 茶館泡茶入口開關');
    suite.test('預設關；只有預覽版帶 teaBrew=1 才開', () => {
        assert.equals(false, teaBrewEnabled(true, ''));
        assert.equals(true, teaBrewEnabled(true, '?teaBrew=1'));
        assert.equals(false, teaBrewEnabled(false, '?teaBrew=1'));
    });
    return suite;
}
