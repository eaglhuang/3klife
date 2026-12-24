/**
 * OutingFork.test.ts — 出巡岔路（段與段之間二選一「下一段事件類型」，總PM 12/24 裁定）。
 * 鎖住：第一段前不問；段間才問；穩行只抽日常單張、險行只抽伏筆卡；只影響下一張；不改成功率。
 */
import { TestSuite, assert } from './TestRunner';
import { applyLane, forkOpen, LANE_CHOICES } from '../assets/scripts/core/outing/OutingFork';
import { OutingCard, OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { chooseOption, currentCard, startRun, successRate, type OutingActor } from '../assets/scripts/core/outing/OutingStageFlow';

const bold: OutingActor = { name: '張飛', personality: 'bold', stats: { str: 95, lea: 70, int: 40, cha: 50 } };
const opt = (key: string) => ({ key, label: key, effectsText: '', grants: [], requires: [] });
const card = (id: string, role: OutingCard['role']): OutingCard => ({ id, family: 'H', role, title: id, desc: id, options: [opt('A'), opt('B')] });
const pool = new OutingCardPool([card('S1', 'single'), card('S2', 'single'), card('F1', 'foreshadow'), card('F2', 'foreshadow')]);

export function createOutingForkSuite(): TestSuite {
    const suite = new TestSuite('OutingFork (出巡岔路)');

    suite.test('第一段前不問岔路；段與段之間才問；選完同一段不再問', () => {
        const run = startRun('m', 's', 'H', 'far');
        assert.isFalse(forkOpen(run));
        const picked = { ...run, stageIndex: 1 };
        assert.isTrue(forkOpen(picked));
        const after = applyLane(picked, 'steady');
        assert.isFalse(forkOpen(after));
    });

    suite.test('兩個岔路：穩行（日常）、險行（伏筆）', () => {
        assert.equals(2, LANE_CHOICES.length);
        assert.equals('steady', LANE_CHOICES[0]);
        assert.equals('wild', LANE_CHOICES[1]);
    });

    suite.test('岔路不改成功率：穩行與險行的判定率與不選時相同', () => {
        const base = { ...startRun('m', 's', 'H', 'mid'), stageIndex: 1 };
        const o = opt('A');
        const c = card('T', 'single');
        const r0 = successRate(bold, base, o, c);
        assert.equals(r0, successRate(bold, applyLane(base, 'steady'), o, c));
        assert.equals(r0, successRate(bold, applyLane(base, 'wild'), o, c));
    });

    suite.test('穩行：下一張只抽日常單張卡；險行：下一張只抽伏筆卡', () => {
        const base = { ...startRun('m', 's', 'H', 'far'), stageIndex: 1 };
        for (let i = 0; i < 6; i++) {
            const seed = `x${i}`;
            const steady = currentCard(pool, { ...applyLane({ ...base, seed }, 'steady') });
            const wild = currentCard(pool, { ...applyLane({ ...base, seed }, 'wild') });
            assert.equals('single', steady!.role);
            assert.equals('foreshadow', wild!.role);
        }
    });

    suite.test('只影響下一張：判定後換成下一段，不再沿用岔路的卡池', () => {
        const base = { ...startRun('m', 's', 'H', 'far'), stageIndex: 1 };
        const picked = applyLane(base, 'wild');
        const card1 = currentCard(pool, picked)!;
        assert.equals('foreshadow', card1.role);
        const next = chooseOption(card1, 'A', bold, picked);
        assert.equals(2, next.stageIndex);
        assert.isTrue(next.laneStage !== next.stageIndex);
        assert.isTrue(currentCard(pool, next) !== null);
    });

    return suite;
}
