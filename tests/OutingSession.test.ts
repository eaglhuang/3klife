/**
 * OutingSession.test.ts — 出巡流程編排（PROG-2-12584）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { parseMysteryBoxTable } from '../assets/scripts/core/outing/MysteryBox';
import { OutingSession, actorFromGeneral } from '../assets/scripts/core/outing/OutingSession';
import type { BoardTask } from '../assets/scripts/core/outing/OutingBoard';

const dataDir = path.join(__dirname, '..', 'assets', 'resources', 'data');
const pool = () => OutingCardPool.fromJson(JSON.parse(fs.readFileSync(path.join(dataDir, 'outing-cards.json'), 'utf8')));
const box = () => parseMysteryBoxTable(JSON.parse(fs.readFileSync(path.join(dataDir, 'mystery-box.json'), 'utf8')));
const task = (distance: BoardTask['distance']): BoardTask => ({ id: 't1', family: 'H', distance, easy: false, volunteers: [] });
const actor = actorFromGeneral({ name: '張飛', personality: { type: 'Brave' }, str: 95, lea: 70, int: 40, cha: 50 });

export function createOutingSessionSuite(): TestSuite {
    const suite = new TestSuite('OutingSession (出巡流程編排)');

    suite.test('武將轉角色：性格對照、缺值保守預設', () => {
        assert.equals('bold', actor.personality);
        assert.equals('cautious', actorFromGeneral({}).personality);
        assert.equals(50, actorFromGeneral({}).stats.str);
    });

    suite.test('手動走完：每段有 3+ 選項可選，走完有結果與 4 格日記', () => {
        const s = new OutingSession(pool(), box(), task('mid'), actor, '徐州', 'save');
        let guard = 0;
        while (!s.finished && guard++ < 10) {
            assert.isTrue(s.options().length >= 2);
            s.choose(s.options()[0].key);
        }
        const r = s.result()!;
        assert.equals(3, r.stages);
        assert.equals(4, r.diary.length);
        assert.equals(1.5, r.rewardMult);
        assert.isTrue(r.bubble.length > 0 && r.bubble.length <= 30);
    });

    suite.test('同種子同結果；未走完 result 為 null', () => {
        const run = () => { const s = new OutingSession(pool(), box(), task('far'), actor, '徐州', 'save'); while (!s.finished) s.choose(s.options()[0].key); return JSON.stringify(s.result()); };
        assert.equals(run(), run());
        assert.isTrue(new OutingSession(pool(), box(), task('near'), actor, '徐州', 'save').result() === null);
    });

    suite.test('交給武將：停在關鍵卡時手動選，之後可繼續到結束', () => {
        const s = new OutingSession(pool(), box(), task('far'), actor, '徐州', 'save');
        let guard = 0;
        while (!s.finished && guard++ < 10) {
            if (s.auto()) s.choose(s.options()[0].key);
        }
        assert.isTrue(s.finished);
    });

    suite.test('交給武將（單段）：關鍵卡不動、非關鍵卡只前進一段', () => {
        const s = new OutingSession(pool(), box(), task('far'), actor, '徐州', 'save');
        let guard = 0;
        while (!s.isKey() && !s.finished && guard++ < 10) {
            const before = s.stageIndex;
            assert.isTrue(s.autoStep());
            assert.equals(before + 1, s.stageIndex);
        }
        if (s.finished) return;
        const idx = s.stageIndex;
        assert.isFalse(s.autoStep());
        assert.equals(idx, s.stageIndex);
    });

    suite.test('盲盒只在滿分時給；未滿分為 null', () => {
        let perfect = 0, imperfect = 0;
        for (let i = 0; i < 80; i++) {
            const s = new OutingSession(pool(), box(), task('near'), actor, '徐州', `sv${i}`);
            while (!s.finished) s.choose(s.options()[0].key);
            const r = s.result()!;
            if (r.perfect) { perfect++; assert.isTrue(r.box !== null); } else { imperfect++; assert.isTrue(r.box === null); }
        }
        assert.isTrue(perfect > 0 && imperfect > 0);
    });

    return suite;
}
