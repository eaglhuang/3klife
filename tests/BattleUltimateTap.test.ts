/**
 * BattleUltimateTap.test.ts — 手機奧義鈕：短按直接放選中的奧義，長按只看說明；多招在鈕上左右切換
 */
import { assert, TestSuite } from './TestRunner';
import { Node } from 'cc';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { bindLongPressPreview } from '../assets/scripts/ui/core/LongPressPreview';
import { setActiveBattlePhoneFrame, type BattlePhoneFrame } from '../assets/scripts/ui/core/BattlePhoneFrame';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { canSwitchUltimate, nextUltimateIndex, settleUltimateIndex } from '../assets/scripts/ui/core/UltimateSwitch';
import { ActionCommandComposite } from '../assets/scripts/ui/components/ActionCommandComposite';

interface Probe { opened: number; press(holdFires: boolean): void }

function probe(): Probe {
    const composite = Object.create(ActionCommandComposite.prototype) as Record<string, unknown>;
    const result = { opened: 0 } as Probe;
    Object.assign(composite, {
        _maxSp: 100, _currentSp: 100, _ultimateSkills: [{ skillId: 's', label: 's', costSp: 100 }],
        _usedUltimateSkillIds: new Set<string>(),
    });
    services().event.on(EVENT_NAMES.UltimateSkillSelected, () => { result.opened += 1; });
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

    suite.test('只有一招：短按直接放；長按不放；之後短按仍可放', () => {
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

    suite.test('多招左右切換：頭尾相接、跳過放過的；剩一招就不顯示箭頭', () => {
        const items = [{}, { used: true }, {}];
        assert.equals(2, nextUltimateIndex(items, 0, 1));
        assert.equals(0, nextUltimateIndex(items, 2, 1));
        assert.equals(2, nextUltimateIndex(items, 0, -1));
        assert.isTrue(canSwitchUltimate(items));
        assert.isFalse(canSwitchUltimate([{}, { used: true }]));
        assert.isFalse(canSwitchUltimate([{}]));
        assert.equals(2, settleUltimateIndex([{ used: true }, { used: true }, {}], 0), '放過就換到還能放的');
        assert.equals(0, settleUltimateIndex([{ used: true }], 0));
    });

    suite.test('剛換招或正在拖動時不施放', () => {
        // 「剛換招」看真實時間：時間停住
        const realNow = Date.now;
        const frozen = realNow();
        Date.now = () => frozen;
        try {
            let fired = 0;
            const off = services().event.on(EVENT_NAMES.UltimateSkillSelected, () => { fired += 1; });
            const tap = (extra: Record<string, unknown>): void => {
                const c = Object.assign(Object.create(ActionCommandComposite.prototype) as object, {
                    _maxSp: 100, _currentSp: 100, _ultimateSkills: [{ skillId: 'a', label: 'a', costSp: 100 }, { skillId: 'b', label: 'b', costSp: 100 }],
                    _usedUltimateSkillIds: new Set<string>(), _ultimateHelpHeld: () => false, ...extra,
                });
                (c as unknown as { _onUltimateClick(): void })._onUltimateClick();
            };
            tap({ _ultimateDragged: true });
            tap({ _ultimateSwitchedAt: Date.now() });
            assert.equals(0, fired);
            tap({ _ultimateSwitchedAt: Date.now() - 1000 });
            assert.equals(1, fired);
            off();
        } finally { Date.now = realNow; }
    });

    return suite;
}
