/**
 * TallyCardSlots.test.ts — 虎符卡列卡槽資料驅動（PROG-2-11420 第一步）
 * 卡片數不再限 4 格：超過模板數時以第 4 張複製；按壓手勢（短按／長按／拖曳）對第 5 張以後照常運作。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { TALLY_TEMPLATE_CARD_COUNT, extraTallyCardSlots, retargetTallySlotName } from '../assets/scripts/core/systems/TallyCardSlots';
import { TallyCardPressController } from '../assets/scripts/core/systems/TallyCardPress';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createTallyCardSlotsSuite(): TestSuite {
    const suite = new TestSuite('TallyCardSlots (虎符卡列卡槽資料驅動 PROG-2-11420)');

    suite.test('模板預先畫 4 槽；卡片數不超過模板數時不需要複製', () => {
        assert.equals(4, TALLY_TEMPLATE_CARD_COUNT);
        assert.equals(0, extraTallyCardSlots(0, 4));
        assert.equals(0, extraTallyCardSlots(4, 4));
    });

    suite.test('卡片超過 4 張時，補足的張數正確（5 張補 1、12 張補 8）', () => {
        assert.equals(1, extraTallyCardSlots(5, 4));
        assert.equals(8, extraTallyCardSlots(12, 4));
        // 已複製過的槽不重複複製；卡片變少時不回頭銷毀（只增不減）
        assert.equals(0, extraTallyCardSlots(5, 5));
        assert.equals(0, extraTallyCardSlots(3, 5));
    });

    suite.test('複製節點改名：英文字母＋槽號結尾換成新槽號，其他名稱原樣', () => {
        assert.equals('CostBadge5', retargetTallySlotName('CostBadge4', 4, 5));
        assert.equals('TallyCard6', retargetTallySlotName('TallyCard4', 4, 6));
        assert.equals('ArtBg9', retargetTallySlotName('ArtBg4', 4, 9));
        assert.equals('Glyph', retargetTallySlotName('Glyph', 4, 5));
        assert.equals('Layer44', retargetTallySlotName('Layer44', 4, 5), '數字前不是英文字母就不改');
        assert.equals('Bg', retargetTallySlotName('Bg', 4, 5));
    });

    suite.test('第 5 張以後的按壓手勢照常：按下後移動超過門檻進入拖曳，並發出拖曳事件', () => {
        const press = new TallyCardPressController(4);
        // 第 5 張（index 4）按下、移動超過門檻 → 進入拖曳，回傳 begin-drag
        press.down(4, 100, 100);
        assert.equals('pressing', press.phaseOf(4));
        const actions = press.move(4, 100, 140);
        assert.equals(true, actions.includes('begin-drag'), '拖曳事件要照發');
        assert.equals('drag', press.phaseOf(4));
        // 第 4 張不受影響
        assert.equals('idle', press.phaseOf(3));
    });

    suite.test('長按快覽與放開對第 6 張以後一樣可用', () => {
        const press = new TallyCardPressController(4);
        press.down(5, 10, 10);
        const held = press.hold(5);
        assert.equals(true, held.includes('show-peek'), '長按 0.4s 要開快覽');
        press.up(5);
        assert.equals('idle', press.phaseOf(5));
    });

    suite.test('超過 4 張的槽位未建構時不丟例外：reset／cancel 回空動作，phase 為 idle', () => {
        const press = new TallyCardPressController(4);
        assert.equals(0, press.reset(4).length, 'reset(4) 不該有動作');
        assert.equals(0, press.cancel(7).length, 'cancel(7) 不該有動作');
        assert.equals('idle', press.phaseOf(4));
        assert.equals('idle', press.phaseOf(7));
    });

    suite.test('第 5 張按下後 phase 不是 idle；reset(4) 後回到 idle', () => {
        const press = new TallyCardPressController(4);
        press.down(4, 0, 0);
        assert.equals(true, press.phaseOf(4) !== 'idle', '按下後不該是 idle');
        press.reset(4);
        assert.equals('idle', press.phaseOf(4));
    });

    suite.test('resetAll 含超過建構張數的槽位時不丟例外', () => {
        const press = new TallyCardPressController(4);
        press.down(5, 0, 0);
        const actions = press.resetAll();
        assert.equals(true, Array.isArray(actions));
        assert.equals('idle', press.phaseOf(5));
    });

    suite.test('reset 過高位槽（9）後 resetAll 不丟例外', () => {
        const press = new TallyCardPressController(4);
        press.reset(9);
        const actions = press.resetAll();
        assert.equals(true, Array.isArray(actions));
        assert.equals('idle', press.phaseOf(9));
    });

    suite.test('快覽開著的高位槽（6）resetAll 會回 hide-peek', () => {
        const press = new TallyCardPressController(4);
        press.down(6, 10, 10);
        press.hold(6);
        assert.equals('peek', press.phaseOf(6));
        const actions = press.resetAll();
        assert.equals(true, actions.includes('hide-peek'), '快覽要收起');
        assert.equals('idle', press.phaseOf(6));
    });

    suite.test('TigerTallyComposite 不再把卡數鎖在 4：不寫死 i<=4 收集、超過模板數時才複製', () => {
        const src = read('assets/scripts/ui/components/TigerTallyComposite.ts');
        assert.equals(false, src.includes('for (let i = 1; i <= 4; i++)'), '卡槽收集不寫死 4');
        assert.equals(true, src.includes('_ensureCardSlots(this._cards.length)'), '重畫前依卡數補槽');
        assert.equals(true, src.includes('instantiate(this._cardPrototype)') || src.includes('instantiate(this._cardPrototype!)'), '超過模板時以原型複製');
        assert.equals(true, src.includes('private _slotNode('), '子節點查找走統一入口（含複製節點）');
    });

    return suite;
}
