/** 從「更多」返回後，舊畫面收回總覽；下次再進不會停在命頁（1227-a）。替身節點，不是真 Cocos。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const { GeneralDetailComposite } = require('../assets/scripts/ui/components/GeneralDetailComposite') as { GeneralDetailComposite: { prototype: object } };
type Loose = Record<string, unknown>;

export function createGeneralDetailMoreReturn1227Suite(): TestSuite {
    const suite = new TestSuite('武將詳情更多返回 1227');
    const reset = async (tab: string, ds3 = true): Promise<string> => {
        const switched: string[] = [];
        const panel = Object.create(GeneralDetailComposite.prototype) as Loose;
        Object.assign(panel, { _activeTab: tab, _isDs3Active: () => ds3, _switchToDs3Tab: async (next: string) => { switched.push(next); } });
        await (panel.resetLegacyTab as () => Promise<void>).call(panel);
        return switched.join(',');
    };

    suite.test('停在命頁：收回總覽', async () => { assert.equals('Overview', await reset('Bloodline')); });
    suite.test('本來就在總覽或舊版面：不動', async () => {
        assert.equals('', await reset('Overview'));
        assert.equals('', await reset('Bloodline', false));
    });
    suite.test('返回接線：裝備頁重接借用內容，其他頁收回總覽', () => {
        const wire = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/general-detail/GeneralDetailPortraitWire.ts'), 'utf8');
        const more = wire.slice(wire.indexOf('onMore: () => {'), wire.indexOf('onGoLife'));
        assert.isTrue(more.includes("if (screen.page === 'gear') void attachEquip(open);"));
        assert.isTrue(more.includes('else void open.host.resetLegacyTab();'));
    });
    suite.test('按「更多」先把借走的裝備內容還給舊畫面，再藏新畫面', () => {
        const wire = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/general-detail/GeneralDetailPortraitWire.ts'), 'utf8');
        const more = wire.slice(wire.indexOf('onMore: () => {'), wire.indexOf('onGoLife'));
        const detach = more.indexOf('screen.detachEmbed();');
        assert.isTrue(detach >= 0 && detach < more.indexOf('screen.node.active = false;'));
    });
    return suite;
}
