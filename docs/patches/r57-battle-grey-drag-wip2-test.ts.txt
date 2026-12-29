/**
 * BattleGreyCardDrag.test.ts — 戰場灰卡不可拖曳（r57 守門）
 * ① 灰卡（軍勢／糧草不足、鎖定、殼戰法、停用）長拖不發 CardDragStart，改開說明面板（既有 CardShortTapped）
 * ② 可用卡照常能拖（發 begin-drag → CardDragStart）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { createSortieState, type SortieState, type SortieUnitRecord } from '../assets/scripts/core/systems/SortieDeploy';
import { describeDeployShortfall } from '../assets/scripts/core/systems/SortieDeployScripts';
import { resolveTallyDeployBadges, isTallyCardGreyed } from '../assets/scripts/core/systems/TallyCardDeployBadge';
import { TallyCardPressController } from '../assets/scripts/core/systems/TallyCardPress';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

function unit(id: string, isElite: boolean): SortieUnitRecord {
    return { unitId: id, troopCost: 10, currentTroops: 10, isElite, retired: false };
}
function stateWith(patch: Partial<SortieState>): SortieState {
    return { ...createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 500 }), ...patch };
}

export function createBattleGreyCardDragSuite(): TestSuite {
    const suite = new TestSuite('BattleGreyCardDrag (戰場灰卡不可拖曳 r57)');

    suite.test('① 糧草不足的灰卡：判定為灰，長拖不可發 CardDragStart，改走說明面板', () => {
        const sf = describeDeployShortfall(stateWith({ food: 0 }), { troopType: 'infantry' });
        assert.equals(true, isTallyCardGreyed({ shortfall: sf }), '糧草不足要灰');
        const src = read('assets/scripts/ui/components/TigerTallyComposite.ts');
        const body = src.slice(src.indexOf('private _runPressActions('), src.indexOf('private _clearPressTimer('));
        const gate = body.indexOf('isTallyCardGreyed(');
        const drag = body.indexOf('UI_EVENTS.CardDragStart');
        assert.equals(true, gate >= 0, '拖曳分支要先過灰卡判定');
        assert.equals(true, gate < drag, '判定要在 CardDragStart 之前');
        assert.equals(true, body.includes('UI_EVENTS.CardShortTapped'), '灰卡長拖要開說明面板');
    });

    suite.test('① 鎖定／停用／殼戰法的卡也灰，不可拖', () => {
        assert.equals(true, isTallyCardGreyed({ lockReason: 'TALLY_UNEQUIPPED' }));
        assert.equals(true, isTallyCardGreyed({ isDisabled: true }));
        assert.equals(true, isTallyCardGreyed({ pendingEffect: true }));
    });

    suite.test('② 可用卡（資源足、未鎖）不灰，長拖照常發拖曳事件', () => {
        const sf = describeDeployShortfall(stateWith({}), { troopType: 'infantry' });
        assert.equals(false, resolveTallyDeployBadges({ shortfall: sf }).grayed, '資源足不灰');
        const press = new TallyCardPressController(4);
        press.down(0, 100, 100);
        const actions = press.move(0, 100, 140);
        assert.equals(true, actions.includes('begin-drag'), '可用卡拖曳事件照發');
    });

    return suite;
}
