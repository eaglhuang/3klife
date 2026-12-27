import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { coversHallBleed } from '../assets/scripts/ui/core/HallBleed';

export function createHallBleedPopupsSuite(): TestSuite {
    const suite = new TestSuite('HallBleedPopups');

    suite.test('換季彈窗蓋住大廳時收掉上下背景條', () => {
        assert.isTrue(coversHallBleed('SeasonNewsPopup'));
        assert.isTrue(coversHallBleed('DomesticOutcomeView'));
    });

    suite.test('薪餉賞賜面板開著時也收', () => {
        assert.isTrue(coversHallBleed('PayrollGiftPanel'));
    });

    suite.test('諸侯來訪面板開著時也收', () => {
        const scene = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, 'bleedPanelOpen || this._lordInteractionHost?.panelVisible === true ||');
    });

    return suite;
}
