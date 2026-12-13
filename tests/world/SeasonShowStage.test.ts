/**
 * SeasonShowStage 單元測試（PROG-2-12240）
 * 1. Q 頭組上限：預設 8；show.maxConcurrentGroups 降到 4、手機 low 檔再壓低；S 優先
 * 2. 超出上限的事件仍有字卡（hasHeads=false）
 * 3. 對話：點第 n 次輪流換態度，每組三種態度都有；同事件同次結果固定
 * 4. Runner：S 級特寫不可略過、A 級可略過；全部略過改靜態字卡；兩倍速只加速可倍速段；頭條可「知道了」
 * 5. 文字：沒有 AI／系統字樣；全部 key 有預設中文
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import {
    SeasonShowRunner, SeasonShowStageTuning, STANCES, allTalkLines, buildShowScript, dialogueFor, resolveMaxGroups,
} from '../../assets/scripts/core/world/SeasonShowStage';
import { allShowTexts, fmt, kindKey } from '../../assets/scripts/core/world/SeasonShowTexts';
import { demoGraded, demoRevealed, demoRumors } from '../../assets/scripts/core/world/SeasonShowDemoData';
import { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

const TUNING_PATH = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-tuning.json');

function tuning(): SeasonShowStageTuning {
    return JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as SeasonShowStageTuning;
}

function many(n: number): GradedEvent[] {
    const out: GradedEvent[] = [];
    for (let i = 0; i < n; i++) out.push({ event: { id: `b${String(i).padStart(2, '0')}`, kind: 'war', magnitude: i }, grade: 'B', ruleId: 't' });
    return out;
}

export function createSeasonShowStageSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowStage');

    suite.test('Q 頭組上限：預設 8，可降到 4，低階機更少', () => {
        const t = tuning();
        assert.equals(8, resolveMaxGroups(t));
        assert.equals(8, buildShowScript({ tuning: t, graded: many(12) }).groups.length);
        t.show = { maxConcurrentGroups: 4 };
        assert.equals(4, buildShowScript({ tuning: t, graded: many(12) }).groups.length);
        assert.equals(2, resolveMaxGroups(t, 'low'));
        t.show = { maxConcurrentGroups: 99 };
        assert.equals(8, resolveMaxGroups(t));
    });

    suite.test('S 級先分到 Q 頭組；超出上限者仍有字卡但沒有頭', () => {
        const t = tuning();
        t.show = { maxConcurrentGroups: 4 };
        const s = buildShowScript({ tuning: t, graded: [...many(10), ...demoGraded().filter((g) => g.grade === 'S')] });
        assert.equals(4, s.groups.length);
        assert.isTrue(s.groups.slice(0, 2).every((g) => g.grade === 'S'));
        assert.isTrue(s.worldCards.some((c) => !c.hasHeads));
        assert.isTrue(s.worldCards.filter((c) => c.hasHeads).length <= 4);
    });

    suite.test('範例資料：傳聞字卡、揭曉字卡、三則頭條', () => {
        const s = buildShowScript({ tuning: tuning(), graded: demoGraded(), rumorRecords: demoRumors(), revealed: demoRevealed() });
        assert.equals(2, s.rumorCards.length);
        assert.equals('season_show.rumor.flip', s.rumorCards.find((c) => c.eventId === 'd_c2')!.textKey);
        assert.equals(2, s.verifyCards.length);
        assert.equals(3, s.headlines.length);
        assert.isTrue(s.closeups.length > 0 && s.closeups.length <= 4);
    });

    suite.test('對話：點才有；態度輪流、三種都有、結果固定', () => {
        const g = { eventId: 'e1', kind: 'war' };
        const seen = new Set<string>();
        for (let i = 0; i < 3; i++) seen.add(dialogueFor(g, i).stance);
        assert.equals(3, seen.size);
        assert.equals('insult', dialogueFor(g, 0).stance);
        assert.equals(dialogueFor(g, 4).lines[0].key, dialogueFor(g, 4).lines[0].key);
        assert.equals(dialogueFor(g, 1).stance, dialogueFor(g, 4).stance);
        assert.equals('peace', dialogueFor({ eventId: 'e2', kind: 'truce' }, 0).stance);
        assert.equals(STANCES.length * 4, allTalkLines().length);
    });

    suite.test('Runner：S 級特寫不可略過，略過本段只跳可略過段', () => {
        const t = tuning();
        const s = buildShowScript({ tuning: t, graded: demoGraded(), rumorRecords: demoRumors(), revealed: demoRevealed() });
        const r = new SeasonShowRunner(s, t);
        assert.equals('entry', r.current!.id);
        assert.isTrue(r.skipSegment());
        assert.equals('worldMove', r.current!.id);
        assert.isTrue(r.skipSegment());
        assert.equals('closeup', r.current!.id);
        assert.isFalse(r.skipSegment());
        assert.equals('closeup', r.current!.id);
        r.update(100);
        assert.equals('rumor', r.current!.id);
    });

    suite.test('Runner：只有 A 級特寫時可略過', () => {
        const t = tuning();
        const g = demoGraded().filter((x) => x.grade !== 'S');
        const s = buildShowScript({ tuning: t, graded: g });
        const r = new SeasonShowRunner(s, t);
        r.skipSegment(); r.skipSegment();
        assert.equals('closeup', r.current!.id);
        assert.isTrue(r.skipSegment());
    });

    suite.test('Runner：全部略過 → S 級靜態字卡 → 頭條 → 縮回 → 結束', () => {
        const t = tuning();
        const s = buildShowScript({ tuning: t, graded: demoGraded(), rumorRecords: demoRumors(), revealed: demoRevealed() });
        const r = new SeasonShowRunner(s, t);
        r.skipAll();
        assert.isTrue(r.staticMode);
        assert.equals('closeup', r.current!.id);
        assert.equals(2, s.planSkipAll.staticCards.length);
        r.update(100);
        assert.equals('headline', r.current!.id);
        assert.isTrue(r.dismissHeadline());
        assert.equals('exit', r.current!.id);
        r.update(100);
        assert.isTrue(r.done);
    });

    suite.test('Runner：兩倍速只加速可倍速段；頭條不可略過但可知道了', () => {
        const t = tuning();
        const s = buildShowScript({ tuning: t, graded: demoGraded() });
        const a = new SeasonShowRunner(s, t);
        const b = new SeasonShowRunner(s, t);
        b.setDouble(true);
        a.skipSegment(); b.skipSegment();
        a.update(2); b.update(2);
        assert.equals(2, a.elapsed);
        assert.equals(4, b.elapsed);
        const c = new SeasonShowRunner(s, t);
        while (!c.done && c.current!.id !== 'headline') c.update(100);
        assert.isFalse(c.skipSegment());
        assert.isTrue(c.dismissHeadline());
    });

    suite.test('Runner：關閉的計畫直接結束', () => {
        const t = tuning();
        const s = buildShowScript({ tuning: t, graded: demoGraded(), fastForwardRemaining: 3 });
        assert.isTrue(new SeasonShowRunner(s, t).done);
    });

    suite.test('文字：無 AI／系統字樣，kind 有預設文字，fmt 代入參數', () => {
        const texts = allShowTexts();
        for (const [k, v] of Object.entries(texts)) {
            assert.isTrue(k.startsWith('season_show.'));
            assert.isTrue(v.length > 0);
            assert.isFalse(/AI|系統/.test(v), `${k} 含禁字`);
        }
        assert.equals('season_show.kind.other', kindKey('nope'));
        assert.equals('許昌戰事', fmt('{city}{kind}', { city: '許昌', kind: '戰事' }));
    });

    return suite;
}
