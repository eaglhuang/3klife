/**
 * FirstDefeatOverlaySkip.test.ts — 首敗援兵演出「點擊跳過」（PROG-2-11708）
 *
 * 覆蓋：跳過後 Promise 立即結束、停在最後一段的文字（與自然播完一致）、重複跳過不重複結束、
 *       只播一次的守門、分段表合計約 12 秒且最後一段含失敗原因。
 * 不改劇情與旗標：本測試只碰演出層。
 */
import { Node } from 'cc';
import { TestSuite, assert } from './TestRunner';
import {
    FIRST_DEFEAT_SEGMENT_SEC,
    FirstDefeatReinforcementOverlay,
    firstDefeatSteps,
    type FirstDefeatPresentCopy,
} from '../assets/scripts/battle/views/FirstDefeatReinforcementOverlay';

function copyOf(over: Partial<FirstDefeatPresentCopy> = {}): FirstDefeatPresentCopy {
    return {
        title: '危急',
        narrDown: '落荒而逃',
        narrArrive: '援軍趕到',
        narrLine: '反敗為勝',
        arrive: '張飛 率軍趕到！',
        narrFinal: '勝負已定',
        hintHeading: '失敗原因',
        hints: ['兵力不足', '糧草見底'],
        skipLabel: '點一下跳過',
        ...over,
    };
}

/** 測試用節點 API：stub 沒有 addChild／setPosition／destroy，只在本測試期間補上，結束即移除（同 BadgeBatchLayers 的做法） */
function withNodeApi(fn: () => void | Promise<void>): () => Promise<void> {
    return async () => {
        const proto = (Node as unknown as { prototype: Record<string, unknown> }).prototype;
        const added: string[] = [];
        const def = (k: string, v: unknown): void => { if (!(k in proto)) { proto[k] = v; added.push(k); } };
        def('addChild', function (this: any, c: any) { c.parent = this; this.children.push(c); });
        def('setPosition', function (this: any, x: number, y: number, z = 0) { this.position = { x, y, z }; });
        def('destroy', function (this: any) {
            if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
            this.parent = null; this._destroyed = true; return true;
        });
        try {
            await fn();
        } finally {
            for (const k of added) delete proto[k];
        }
    };
}

export function createFirstDefeatOverlaySkipSuite(): TestSuite {
    const suite = new TestSuite('FirstDefeatOverlaySkip');

    suite.test('分段表四段、合計約 12 秒，最後一段附失敗原因條列', withNodeApi(() => {
        const steps = firstDefeatSteps(copyOf());
        assert.equals(4, steps.length);
        assert.equals(0, steps[0].sec);
        assert.equals(FIRST_DEFEAT_SEGMENT_SEC.down, steps[1].sec);
        const total = FIRST_DEFEAT_SEGMENT_SEC.down + FIRST_DEFEAT_SEGMENT_SEC.arrive + FIRST_DEFEAT_SEGMENT_SEC.clash + FIRST_DEFEAT_SEGMENT_SEC.final;
        assert.equals(12, total);
        const last = steps[steps.length - 1].text;
        assert.equals('勝負已定', last.line);
        assert.equals('失敗原因\n・兵力不足\n・糧草見底', last.extra);
    }));

    suite.test('沒有失敗原因時最後一段附加文字為空', withNodeApi(() => {
        const steps = firstDefeatSteps(copyOf({ hints: [] }));
        assert.equals('', steps[steps.length - 1].text.extra);
    }));

    suite.test('點擊跳過：Promise 立即結束，回傳的是最後一段文字（與自然播完一致）', withNodeApi(async () => {
        const overlay = new FirstDefeatReinforcementOverlay(new Node('Scene'));
        const copy = copyOf();
        const done = overlay.play(copy);
        const shown = overlay.skip();
        assert.isTrue(shown !== null, '演出進行中跳過應回傳文字');
        assert.equals(firstDefeatSteps(copy)[3].text.line, shown!.line);
        assert.equals(firstDefeatSteps(copy)[3].text.extra, shown!.extra);
        assert.equals('', shown!.title);
        await done;
    }));

    suite.test('重複跳過不重複結束；跳過後再點回傳 null', withNodeApi(async () => {
        const overlay = new FirstDefeatReinforcementOverlay(new Node('Scene'));
        const done = overlay.play(copyOf());
        assert.isTrue(overlay.skip() !== null);
        assert.isTrue(overlay.skip() === null, '第二次跳過不應再有效果');
        await done;
    }));

    suite.test('未播放就跳過不出錯，回傳 null', withNodeApi(() => {
        const overlay = new FirstDefeatReinforcementOverlay(new Node('Scene'));
        assert.isTrue(overlay.skip() === null);
    }));

    suite.test('沒有跳過字也能跳過', withNodeApi(async () => {
        const overlay = new FirstDefeatReinforcementOverlay(new Node('Scene'));
        const done = overlay.play(copyOf({ skipLabel: undefined }));
        assert.isTrue(overlay.skip() !== null);
        await done;
    }));

    suite.test('同一演出只播一次：第二次 play 直接結束、不再建立節點', withNodeApi(async () => {
        const overlay = new FirstDefeatReinforcementOverlay(new Node('Scene'));
        const first = overlay.play(copyOf());
        overlay.skip();
        await first;
        await overlay.play(copyOf());
        assert.isTrue(overlay.skip() === null, '第二次 play 之後沒有進行中的演出');
    }));

    return suite;
}
