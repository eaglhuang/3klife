/**
 * PracticeSpotIcon.test.ts
 *
 * 練習熱點套用技能 icon（PRACTICE_SPOT_ICON）：載入失敗或無 frame 時保留色塊、不拋錯；
 * 有 frame 時換上 frame 並把色調設為白。
 */
import { TestSuite, assert } from './TestRunner';

type FakeSprite = { spriteFrame: unknown; color: { r: number; g: number; b: number; a: number } | null };

function makeNode(sprite: FakeSprite | null, valid = true) {
    return {
        isValid: valid,
        getComponent: () => sprite,
    };
}

export function createPracticeSpotIconSuite(): TestSuite {
    const suite = new TestSuite('PracticeSpotIcon');

    suite.test('載入失敗（無 icon 檔）時保留色塊，不拋錯', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { applyPracticeSpotIcon } = require('../assets/scripts/ui/life/cocos/PracticeSpotIcon');
        const sprite: FakeSprite = { spriteFrame: null, color: { r: 120, g: 82, b: 46, a: 240 } };
        const node = makeNode(sprite);
        let requested = '';
        const load = (path: string, cb: (err: unknown, frame: unknown) => void) => {
            requested = path;
            cb(new Error('not found'), null);
        };
        applyPracticeSpotIcon(node, 'paper_making', load);
        assert.equals('life/skill-art/paper_making/spriteFrame', requested);
        assert.equals(null, sprite.spriteFrame);
        assert.equals(120, sprite.color!.r);
        assert.equals(240, sprite.color!.a);
    });

    suite.test('回調 frame 為空時保留色塊', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { applyPracticeSpotIcon } = require('../assets/scripts/ui/life/cocos/PracticeSpotIcon');
        const sprite: FakeSprite = { spriteFrame: null, color: { r: 120, g: 82, b: 46, a: 240 } };
        applyPracticeSpotIcon(makeNode(sprite), 'beekeeping', (_p: string, cb: (e: unknown, f: unknown) => void) => cb(null, null));
        assert.equals(null, sprite.spriteFrame);
        assert.equals(120, sprite.color!.r);
    });

    suite.test('節點已失效時不改 sprite', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { applyPracticeSpotIcon } = require('../assets/scripts/ui/life/cocos/PracticeSpotIcon');
        const sprite: FakeSprite = { spriteFrame: null, color: { r: 120, g: 82, b: 46, a: 240 } };
        const frame = { name: 'herbal' };
        applyPracticeSpotIcon(makeNode(sprite, false), 'herbal', (_p: string, cb: (e: unknown, f: unknown) => void) => cb(null, frame));
        assert.equals(null, sprite.spriteFrame);
    });

    suite.test('有 frame 時換上 frame 並設白色', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { applyPracticeSpotIcon } = require('../assets/scripts/ui/life/cocos/PracticeSpotIcon');
        const sprite: FakeSprite = { spriteFrame: null, color: { r: 120, g: 82, b: 46, a: 240 } };
        const frame = { name: 'herbal' };
        applyPracticeSpotIcon(makeNode(sprite), 'herbal', (_p: string, cb: (e: unknown, f: unknown) => void) => cb(null, frame));
        assert.equals(frame, sprite.spriteFrame);
        assert.equals(255, sprite.color!.r);
        assert.equals(255, sprite.color!.g);
        assert.equals(255, sprite.color!.b);
        assert.equals(255, sprite.color!.a);
    });

    return suite;
}
