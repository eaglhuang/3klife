/**
 * GachaMercenaryPanelOpaque.test.ts — 轉蛋「傭兵池」面板底色必須不透明（不露出後面的字）
 *
 * 起因：面板底色 alpha 為 235，後面的大廳字與按鈕會透出來，蓋在面板上看得到。
 * 面板由 LobbyScene 呼叫 createGachaPlainButton 建立，這裡直接驗證該建立函式的底色。
 *
 * Unity 對照：Image.color.a 必須為 1，不然 Panel 背景是半透明。
 */
import { Button, Label, Node, Widget } from 'cc';
import { SolidBackground } from '../assets/scripts/ui/components/SolidBackground';
import { createGachaPlainButton } from '../assets/scripts/ui/core/GachaScreenExtras';
import { assert, TestSuite } from './TestRunner';

/** 測試用 cc 型別樁缺列舉時補上（只補本測試用到的） */
function prepareCcEnums(): void {
    const b = Button as any;
    b.Transition = b.Transition ?? { NONE: 0 };
    const l = Label as any;
    l.Overflow = l.Overflow ?? { NONE: 0, SHRINK: 1 };
    l.HorizontalAlign = l.HorizontalAlign ?? { LEFT: 0, CENTER: 1 };
    l.VerticalAlign = l.VerticalAlign ?? { TOP: 0, CENTER: 1 };
    const w = Widget as any;
    w.AlignMode = w.AlignMode ?? { ALWAYS: 0 };
}

export function createGachaMercenaryPanelOpaqueSuite(): TestSuite {
    const suite = new TestSuite('轉蛋傭兵池面板底色不透明（不透字）');

    suite.test('MercenaryPoolPanel 底色 alpha 為 255', () => {
        prepareCcEnums();
        const host = new Node('GachaHost');
        const panel = createGachaPlainButton(host, 'MercenaryPoolPanel', '', 620, 480);
        const bg = panel.getComponent(SolidBackground)!;
        assert.isTrue(!!bg, '面板應掛 SolidBackground');
        assert.equals(bg.color.a, 255, '面板底色 alpha 應為 255（不透明）');
    });

    return suite;
}
