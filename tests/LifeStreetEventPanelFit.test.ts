import { TestSuite, assert } from './TestRunner';
import { streetPanelFitScale } from '../assets/scripts/ui/life/LifeStreetEventModel';

export function createLifeStreetEventPanelFitSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetEventPanel 版面縮放（街頭小事卡）');

    suite.test('可視區夠大時不放大，維持 1', () => {
        assert.equals(streetPanelFitScale(2560, 1920, 720, 580), 1);
    });

    suite.test('可視區較小時縮到整張卡落在留邊內', () => {
        const s = streetPanelFitScale(400, 300, 720, 580);
        assert.isTrue(s < 1, '應縮小');
        assert.isTrue(720 * s <= 400 * 0.92 + 1e-9, '寬度要在留邊內');
        assert.isTrue(580 * s <= 300 * 0.92 + 1e-9, '高度要在留邊內');
    });

    suite.test('可視區未知（0 或負值）時回傳 1，不把卡縮成 0', () => {
        assert.equals(streetPanelFitScale(0, 600, 720, 580), 1);
        assert.equals(streetPanelFitScale(800, -1, 720, 580), 1);
    });

    return suite;
}
