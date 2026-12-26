// 名酒結義兩個邊角：確認窗開著按返回只關窗；走名酒時條件清單寫「以名酒代替」
import { TestSuite, assert } from './TestRunner';
import { buildMercenaryPanelView } from '../assets/scripts/core/systems/MercenaryPanelView';
import type { MercenaryState } from '../assets/scripts/core/systems/MercenaryBond';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const merc: MercenaryState = { uid: 'm', daysLeft: 0, bond: 6, affection: 60, status: 'Trial', generalId: 'g' };
const view = (bondPoints: number, payment: any) => buildMercenaryPanelView(merc, {
    originalOwnerName: '舊主', generalName: '名酒客', bondPoints, rarity: 'SSR', payment, wineName: '杜康佳釀',
});
const winePay = { ok: true, path: 'wine', wineId: 'DUKANG_WINE', itemId: 'ITEM_WINE_DUKANG', qty: 2 };

export function createMercenaryWineBondEdgesSuite(): TestSuite {
    const suite = new TestSuite('名酒結義邊角');

    suite.test('走名酒：點數那一行打勾並寫明用名酒代替', () => {
        const lines = view(0, winePay).conditionsText.split('\n');
        assert.equals('✓ 結義點數以名酒代替（杜康佳釀 2 瓶）', lines[2]);
        assert.equals(3, lines.length);
    });

    suite.test('沒有名酒可代替：點數那一行維持未達', () => {
        const lines = view(0, { ok: false, reason: 'insufficient-points' }).conditionsText.split('\n');
        assert.isTrue(lines[2].startsWith('○ 結義點數達'), lines[2]);
    });

    suite.test('確認窗開著按返回：只取消確認窗，底下面板不關；下一次返回才關面板', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        let destroyed = 0;
        const panelNode = { isValid: true, active: true, activeInHierarchy: true, uuid: 'p', parent: null };
        const scene: any = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _secondaryOverlayHosts: () => [{ node: panelNode }],
            _records: {}, _codex: {},
        });
        const answer = scene._trackWineBondConfirm((done: (ok: boolean) => void) => {
            void done;
            return { isValid: true, destroy: () => { destroyed++; } };
        });
        assert.isTrue(scene._closeTopLobbyOverlay());
        assert.equals(false, await answer);
        assert.equals(1, destroyed);
        assert.isTrue(panelNode.active);
        assert.isTrue(scene._closeTopLobbyOverlay());
        assert.isFalse(panelNode.active);
    });

    suite.test('按確認後返回鍵不再攔截', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene: any = Object.create(LobbyScene.prototype);
        const answer = scene._trackWineBondConfirm((done: (ok: boolean) => void) => {
            setTimeout(() => done(true), 0);
            return { isValid: true, destroy: () => undefined };
        });
        assert.equals(true, await answer);
        assert.equals(null, scene._cancelWineBond);
    });

    return suite;
}
