import { TestSuite, assert } from './TestRunner';
import raw from '../assets/resources/data/riding/famous-horses.json';
import riding from '../assets/resources/data/riding-tiers.json';
import loreZhTW from '../assets/resources/i18n/parts/HORSE.zh-TW.json';
import loreZhCN from '../assets/resources/i18n/parts/HORSE.zh-CN.json';
import loreEn from '../assets/resources/i18n/parts/HORSE.en.json';
import loreJa from '../assets/resources/i18n/parts/HORSE.ja.json';
import {
    advanceHorseEvent,
    canAttemptHorseStep,
    getFamousHorse,
    parseFamousHorseData,
    rollHorseCapture,
    startHorseEvent,
} from '../assets/scripts/core/systems/riding/FamousHorseEvents';

const data = parseFamousHorseData(raw);
const chitu = getFamousHorse(data, 'mount_chitu')!;

export function createFamousHorseEventsSuite(): TestSuite {
    const suite = new TestSuite('FamousHorseEvents');

    suite.test('資料含八十三匹名駒，且 id 不重複', () => {
        assert.equals(83, data.horses.length);
        const ids = new Set(data.horses.map((h) => h.id));
        assert.equals(83, ids.size);
    });

    suite.test('每匹名駒都有 lore 鍵、loreSource，且 HORSE 四語系皆有該鍵', () => {
        const langs = [
            loreZhTW as Record<string, string>,
            loreZhCN as Record<string, string>,
            loreEn as Record<string, string>,
            loreJa as Record<string, string>,
        ];
        for (const horse of raw.horses) {
            assert.isTrue(typeof horse.lore === 'string' && horse.lore.startsWith('HORSE.'), `${horse.id} 缺 lore 鍵`);
            assert.isTrue(typeof horse.loreSource === 'string' && horse.loreSource.length > 0, `${horse.id} 缺 loreSource`);
            for (const dict of langs) {
                assert.isTrue(typeof dict[horse.lore] === 'string' && dict[horse.lore].length > 0, `${horse.id} 缺 ${horse.lore} 譯文`);
            }
        }
    });

    suite.test('名駒 id 與 riding-tiers.json 的 famousMounts 完全對上', () => {
        const masterIds = riding.famousMounts.map((m) => m.id).sort();
        const ids = data.horses.map((h) => h.id).sort();
        assert.equals(JSON.stringify(masterIds), JSON.stringify(ids));
    });

    suite.test('每匹名駒都有取得事件、步驟且最後一步是收服', () => {
        for (const horse of data.horses) {
            assert.isTrue(horse.event.steps.length >= 2, `${horse.id} 步驟太少`);
            assert.equals('capture', horse.event.steps[horse.event.steps.length - 1].kind);
            assert.isTrue(horse.event.riderTierMin >= 2, `${horse.id} 騎術門檻應 ≥2`);
        }
    });

    suite.test('名駒不可進轉蛋：gachaAllowed 非 false 時解析失敗', () => {
        let threw = false;
        try {
            parseFamousHorseData({ ...raw, gachaAllowed: true });
        } catch {
            threw = true;
        }
        assert.isTrue(threw);
    });

    suite.test('最後一步不是收服時解析失敗', () => {
        let threw = false;
        const bad = JSON.parse(JSON.stringify(raw));
        bad.horses[0].event.steps.pop();
        try {
            parseFamousHorseData(bad);
        } catch {
            threw = true;
        }
        assert.isTrue(threw);
    });

    suite.test('赤兔事件：擊敗呂布且騎術 2 級才能開始', () => {
        const none = new Set<string>();
        const wrongTrigger = startHorseEvent(chitu, { type: 'quest', targetId: 'quest_dilu_river_escape' }, 2, none);
        assert.equals(false, wrongTrigger.ok);
        const lowTier = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 1, none);
        assert.equals(false, lowTier.ok);
        const ok = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 2, none);
        assert.equals(true, ok.ok);
    });

    suite.test('已擁有的名駒不會再次開始事件', () => {
        const r = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 3, new Set(['mount_chitu']));
        assert.equals(false, r.ok);
    });

    suite.test('步驟騎術門檻：騎術 1 級可偵查但不能進行試騎', () => {
        const started = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 2, new Set());
        assert.isTrue(started.ok);
        if (!started.ok) return;
        const scout = started.progress;
        assert.equals(true, canAttemptHorseStep(chitu.event, scout, 1));
        const trial = advanceHorseEvent(chitu.event, scout, true);
        assert.equals(false, canAttemptHorseStep(chitu.event, trial, 1));
        assert.equals(true, canAttemptHorseStep(chitu.event, trial, 2));
    });

    suite.test('步驟失敗會讓事件標為 failed，之後不再推進', () => {
        const started = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 2, new Set());
        if (!started.ok) throw new Error('setup');
        const failed = advanceHorseEvent(chitu.event, started.progress, false);
        assert.equals('failed', failed.status);
        const again = advanceHorseEvent(chitu.event, failed, true);
        assert.equals(failed.stepIndex, again.stepIndex);
    });

    suite.test('收服判定：亂數小於機率即收服', () => {
        const started = startHorseEvent(chitu, { type: 'defeat_general', targetId: 'lu-bu' }, 2, new Set());
        if (!started.ok) throw new Error('setup');
        const hit = rollHorseCapture(chitu.event, started.progress, 0.1);
        assert.equals(true, hit.captured);
        assert.equals('captured', hit.progress.status);
        const miss = rollHorseCapture(chitu.event, started.progress, 0.99);
        assert.equals(false, miss.captured);
        assert.equals(1, miss.progress.failStreak);
    });

    suite.test('保底：連續失敗達 pityEvery 次後下一次必收服', () => {
        const fact = { type: 'defeat_general' as const, targetId: 'lu-bu' };
        // 失敗次數跨次累計，外層把上次的 failStreak 傳入 startHorseEvent
        const started = startHorseEvent(chitu, fact, 2, new Set(), chitu.event.capture.pityEvery);
        if (!started.ok) throw new Error('setup');
        const forced = rollHorseCapture(chitu.event, started.progress, 0.999);
        assert.equals(true, forced.captured);
        assert.equals(true, forced.forced);
    });

    suite.test('數值為暫定：每匹名駒都標 effectTentative', () => {
        for (const horse of data.horses) {
            assert.equals(true, horse.effectTentative);
        }
    });

    return suite;
}
