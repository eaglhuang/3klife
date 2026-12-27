/**
 * RebuildNextFrame.test.ts — 轉向時確認窗與說明卡合併到下一幀只重建一次（假 director，不等於真 Cocos）。
 */
import { assert, TestSuite } from './TestRunner';

const fs = require('fs');
const path = require('path');
const cc = require('cc');

function withDirector(body: (frame: () => void, queued: () => number) => void): void {
    const queue: Array<() => void> = [];
    const saved = { director: cc.director, Director: cc.Director };
    cc.Director = { EVENT_BEFORE_UPDATE: 'director_before_update' };
    cc.director = {
        once: (_event: string, fn: () => void) => { queue.push(fn); },
        off: (_event: string, fn: () => void) => { const i = queue.indexOf(fn); if (i >= 0) queue.splice(i, 1); },
    };
    try {
        body(() => { queue.splice(0).forEach((fn) => fn()); }, () => queue.length);
    } finally {
        cc.director = saved.director;
        cc.Director = saved.Director;
    }
}

export function createRebuildNextFrameSuite(): TestSuite {
    const suite = new TestSuite('RebuildNextFrame');

    suite.test('同一幀要求兩次只做一次；取消後不做；做完可再排', () => withDirector((frame, queued) => {
        const { nextFrameOnce } = require('../assets/scripts/ui/core/NextFrameOnce');
        let runs = 0;
        const later = nextFrameOnce(() => { runs += 1; });
        later.request();
        later.request();
        assert.equals(0, runs);
        frame();
        assert.equals(1, runs);
        later.request();
        later.cancel();
        assert.equals(0, queued());
        frame();
        assert.equals(1, runs);
        later.request();
        frame();
        assert.equals(2, runs);
    }));

    suite.test('確認窗與說明卡的尺寸通知都走下一幀重建', () => {
        for (const rel of ['ui/components/ConfirmModal.ts', 'ui/life/cocos/LifeHowToCard.ts']) {
            const source: string = fs.readFileSync(path.resolve(__dirname, '../assets/scripts', rel), 'utf8');
            assert.isTrue(/nextFrameOnce\(/.test(source) && /later\.request\(\)/.test(source) && /later\.cancel\(\)/.test(source), rel);
        }
    });

    return suite;
}
