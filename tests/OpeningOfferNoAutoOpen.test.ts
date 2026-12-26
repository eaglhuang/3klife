/**
 * 守門：紅顏來信在任何年份，進大廳、戰後、讀檔換季都不自動開窗，只收信箱；玩家從信箱點「去看看」才開。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { OpeningOfferPopupController } from '../assets/scripts/ui/core/OpeningOfferPopupController';

export function createOpeningOfferNoAutoOpenSuite(): TestSuite {
    const suite = new TestSuite('OpeningOfferNoAutoOpen (紅顏來信不自動跳)');

    suite.test('沒有玩家要求就只靜默收信箱；重複觸發也一樣', async () => {
        const host = { node: { active: false }, binder: null };
        let quiet = 0;
        const popup = new OpeningOfferPopupController<typeof host>({
            mountHost: async () => host,
            apply: () => undefined,
            next: () => ({ id: 'faction-set-pack', price: 29.99, quote: 'q', trigger: 'lead-selected' }),
            resolve: async () => true,
            now: () => 0,
            isReady: () => true,
            toast: () => undefined,
            autoOpen: false,
            onQuiet: () => { quiet++; },
        });
        await popup.mount();
        for (let i = 0; i < 3; i++) assert.isFalse(popup.tryOpen());
        assert.isFalse(host.node.active);
        assert.equals(3, quiet);
        OpeningOfferPopupController.requestByPlayer();
        assert.isTrue(popup.tryOpen());
        assert.isTrue(host.node.active);
    });

    suite.test('大廳接線：固定不自動開（不依年份），開窗只有走 tryOpen', () => {
        const panels = fs.readFileSync('assets/scripts/ui/scenes/lobby/LobbyWishOfferPanels.ts', 'utf8');
        assert.isTrue(/\n\s*autoOpen: false,/.test(panels));
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isFalse(lobby.includes('OpeningOfferPopupController.requestByPlayer'));
    });

    return suite;
}
