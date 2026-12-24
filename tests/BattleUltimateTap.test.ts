/**
 * BattleUltimateTap.test.ts — 手機奧義鈕：短按開奧義選單，長按只看說明
 */
import { assert, TestSuite } from './TestRunner';
import { Node } from 'cc';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { bindLongPressPreview } from '../assets/scripts/ui/core/LongPressPreview';
import { setActiveBattlePhoneFrame, type BattlePhoneFrame } from '../assets/scripts/ui/core/BattlePhoneFrame';
import { ActionCommandComposite } from '../assets/scripts/ui/components/ActionCommandComposite';

interface Probe { opened: number; press(holdFires: boolean): void }

function probe(): Probe {
    const composite = Object.create(ActionCommandComposite.prototype) as Record<string, unknown>;
    const result = { opened: 0 } as Probe;
    Object.assign(composite, {
        _maxSp: 100, _currentSp: 100, _ultimateSkills: [{ skillId: 's', label: 's', costSp: 100 }],
        _usedUltimateSkillIds: new Set<string>(), _previewHintShown: true,
        _ensureUltimatePopup: () => undefined,
        ultimateSelectPopup: { show: () => { result.opened += 1; } },
    });
    const handlers: Record<string, () => void> = {};
    const node = { on: (type: string, fn: () => void) => { handlers[type] = fn; } } as unknown as Node;
    let timer: (() => void) | null = null;
    const host = { scheduleOnce: (fn: () => void) => { timer = fn; }, unschedule: () => { timer = null; } };
    composite._ultimateHelpHeld = bindLongPressPreview(host as never, node, () => undefined, () => undefined);
    result.press = (holdFires: boolean): void => {
        handlers[Node.EventType.TOUCH_START]();
        if (holdFires) (timer as (() => void) | null)?.();
        // Button 的 CLICK 先於 TOUCH_END
        (composite as unknown as { _onUltimateClick(): void })._onUltimateClick();
        handlers[Node.EventType.TOUCH_END]();
    };
    return result;
}

export function createBattleUltimateTapSuite(): TestSuite {
    const suite = new TestSuite('BattleUltimateTap (手機奧義短按／長按)');

    suite.test('短按開奧義選單；長按不開；之後短按仍可開', () => {
        void services();
        setActiveBattlePhoneFrame({} as BattlePhoneFrame);
        try {
            const p = probe();
            p.press(false);
            assert.equals(1, p.opened);
            p.press(true);
            assert.equals(1, p.opened);
            p.press(false);
            assert.equals(2, p.opened);
        } finally {
            setActiveBattlePhoneFrame(null);
        }
    });

    return suite;
}
