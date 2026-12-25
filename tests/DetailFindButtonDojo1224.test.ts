/**
 * DetailFindButtonDojo1224 — general detail panel find button: only on the Bloodline tab's dojo page.
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { isDetailFindButtonVisible, isLineageDojoPageShown } from '../assets/scripts/ui/components/general-detail/DetailFindButtonRule';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const LOBBY_SRC = read('assets/scripts/ui/scenes/LobbyScene.ts');
const LINEAGE_SRC = read('assets/scripts/ui/components/lineage/LineagePagesView.ts');

export function createDetailFindButtonDojo1224Suite(): TestSuite {
    const suite = new TestSuite('DetailFindButtonDojo1224', 1);

    suite.test('dojo page shown: house sub tab, or browse list open', () => {
        assert.isTrue(isLineageDojoPageShown('house', false));
        assert.isTrue(isLineageDojoPageShown('house', true));
        assert.isTrue(isLineageDojoPageShown('tree', true));
        assert.isFalse(isLineageDojoPageShown('tree', false));
    });

    suite.test('find button visible only on Bloodline main tab with dojo page shown', () => {
        assert.isTrue(isDetailFindButtonVisible('Bloodline', true));
        assert.isFalse(isDetailFindButtonVisible('Bloodline', false));
        assert.isFalse(isDetailFindButtonVisible('Overview', true));
        assert.isFalse(isDetailFindButtonVisible('Stats', true));
        assert.isFalse(isDetailFindButtonVisible('Equip', true));
        assert.isFalse(isDetailFindButtonVisible(null, true));
    });

    suite.test('wiring guard: pages report dojo state, lobby refreshes the detail find button', () => {
        assert.isTrue(LINEAGE_SRC.indexOf('onDojoPageChange?.(isLineageDojoPageShown(') >= 0, 'pages report dojo state');
        assert.isTrue(LOBBY_SRC.indexOf('shown => this._refreshDetailFindButton(shown)') >= 0, 'lobby listens to dojo state');
        assert.isTrue(LOBBY_SRC.indexOf('this._detailPanel?.activeTab') >= 0, 'lobby reads main tab');
        assert.isTrue(LOBBY_SRC.indexOf('this._refreshDetailFindButton();') >= 0, 'lobby refreshes on tab switch');
    });

    return suite;
}
