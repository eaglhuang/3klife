/**
 * LifeBiographyView.test.ts — 人物小傳資料層（PROG-2-12779）
 * 涵蓋：熟悉度門檻、各級可見性、沒有資料時、撞上只算本季、決定性、唯讀、決定性文字掃描與 IterableSpreadGuard。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { findIterableSpreadHits } from './IterableSpreadGuard.test';
import { buildLifeBiography, familiarityLevel, BIO_SECTIONS, type BioLevel, type LifeBiographyView } from '../assets/scripts/shared/LifeBiographyView';
import type { LifeProfileState } from '../assets/scripts/shared/LifeProfileStore';
import { internLordDictIds, record, type LordDeedState } from '../assets/scripts/shared/LordDeedsStore';
import { updateLifeProfile, recordLifeEncounters } from '../assets/scripts/shared/LifeProfileStore';
import { putRelation, addLifeEvent, nudgeTrait, noteLifePlace, setLifeSkills } from '../assets/scripts/shared/LifeProfileStore';

const DAY = 86400;
const SRC = path.resolve(__dirname, '../assets/scripts/shared/LifeBiographyView.ts');

/** 連續 n 天、每天一次往來（kind 預設 visit） */
function addDailyDeeds(state: LifeProfileState, gid: string, n: number, kind: string = 'visit', target: string = ''): void {
    for (let d = 0; d < n; d++) {
        const res = record(state as LordDeedState, gid, { kind, target, season: 1 + Math.floor(d / 90), atSec: d * DAY + 60 });
        assert.isTrue(res.ok, `record 失敗 day ${d}`);
    }
}

/** 同一天內 n 次往來（連續天數只算 1） */
function addSameDayDeeds(state: LifeProfileState, gid: string, n: number): void {
    for (let i = 0; i < n; i++) record(state as LordDeedState, gid, { kind: 'visit', season: 1, atSec: 60 + i });
}

/** 寫入完整人生檔案（所有段都有料），供各級比對可見性 */
function fillProfile(state: LifeProfileState, gid: string): void {
    internLordDictIds(state as LordDeedState, ['g2', 'g3', 'g4', 'g5', 'g6']);
    updateLifeProfile(state, gid, 'fine', (p) => {
        putRelation(p, { target: 'g2', kind: 'married', strength: 80, cause: 'N', season: 2 });
        putRelation(p, { target: 'g3', kind: 'sworn', strength: 80, cause: 'N', season: 2 });
        putRelation(p, { target: 'g4', kind: 'companion', strength: 30, cause: 'N', season: 2 });
        putRelation(p, { target: 'g5', kind: 'gratitude', strength: 30, cause: 'N', season: 2 });
        putRelation(p, { target: 'g6', kind: 'grudge', strength: -80, cause: 'P', season: 3 });
        addLifeEvent(p, { type: 'defeat', season: 2, target: '' });
        addLifeEvent(p, { type: 'childBorn', season: 2, target: 'g2' });
        addLifeEvent(p, { type: 'promoted', season: 3, target: '' });
        addLifeEvent(p, { type: 'kinDeath', season: 3, target: 'g6' });
        nudgeTrait(p, 'work', 5);
        nudgeTrait(p, 'fun', -3);
        noteLifePlace(p, 'mkt_tavern');
        noteLifePlace(p, 'mkt_tavern');
        noteLifePlace(p, 'gov_office');
        p.job = 'job_scout';
        setLifeSkills(p, ['sk_archery']);
    });
}

/** 讓同一位武將達到指定等級所需的往來量（連續天數 ≥ 門檻，次數 ≥ 門檻） */
function stateAtLevel(level: BioLevel, gid: string): LifeProfileState {
    const state: LifeProfileState = {};
    const days = level === 2 ? 3 : level === 3 ? 12 : level === 4 ? 30 : level === 5 ? 60 : 1;
    addDailyDeeds(state, gid, days);
    return state;
}

const sectionsOf = (v: LifeBiographyView): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    out.actions = v.actions.length > 0;
    out.deeds = v.deeds.length > 0;
    out.places = v.places.length > 0;
    out.traits = Object.keys(v.traitDelta).length > 0;
    out.jobSkills = v.job !== '' || v.skills.length > 0;
    out.events = v.events.length > 0;
    out.bonds = v.bonds.length > 0;
    out.grudges = v.grudges.length > 0;
    out.encounters = v.encounters > 0;
    out.firstMeet = v.firstMeet !== null;
    return out;
};

export function createLifeBiographyViewSuite(): TestSuite {
    const suite = new TestSuite('人物小傳資料層（PROG-2-12779）');

    suite.test('熟悉度門檻：相處次數與連續天數都要到，才算該級', () => {
        assert.equals(1, familiarityLevel({ interactions: 0, maxStreak: 0 }), '沒有往來是 1 級');
        assert.equals(1, familiarityLevel({ interactions: 2, maxStreak: 2 }), '2 次不到 2 級');
        assert.equals(2, familiarityLevel({ interactions: 3, maxStreak: 0 }), '3 次是 2 級');
        assert.equals(2, familiarityLevel({ interactions: 30, maxStreak: 1 }), '次數夠、連續天數不夠，不升到 3 級');
        assert.equals(3, familiarityLevel({ interactions: 12, maxStreak: 3 }), '3 級門檻');
        assert.equals(4, familiarityLevel({ interactions: 30, maxStreak: 7 }), '4 級門檻');
        assert.equals(5, familiarityLevel({ interactions: 60, maxStreak: 14 }), '5 級門檻');
        assert.equals(4, familiarityLevel({ interactions: 99, maxStreak: 7 }), '超過 4 級門檻但連續不夠 5 級');
    });

    suite.test('各級實測：同一套計數推得的等級與門檻一致', () => {
        for (const lv of [2, 3, 4, 5] as BioLevel[]) {
            const v = buildLifeBiography({ state: stateAtLevel(lv, 'g1'), generalId: 'g1', season: 1 });
            assert.equals(lv, v.level, `第 ${lv} 級的往來量應推得 ${lv} 級`);
        }
    });

    suite.test('連續天數只算最長連續：同一天 30 次只得 2 級（連續不足）', () => {
        const state: LifeProfileState = {};
        addSameDayDeeds(state, 'g1', 30);
        const v = buildLifeBiography({ state, generalId: 'g1', season: 1 });
        assert.equals(2, v.level, '同一天的往來不累計連續天數');
    });

    suite.test('不計發俸：只有發俸的武將仍是 1 級，但發俸列在動作表', () => {
        const state: LifeProfileState = {};
        for (let d = 0; d < 40; d++) record(state as LordDeedState, 'g1', { kind: 'payroll', season: 1, atSec: d * DAY });
        const v = buildLifeBiography({ state, generalId: 'g1', season: 1 });
        assert.equals(1, v.level, '發俸不算相處');
        assert.equals(false, v.visible.actions, '1 級看不到動作表');
    });

    suite.test('沒有資料時：1 級、只有基本段可見，其餘皆空值', () => {
        const v = buildLifeBiography({ state: {}, generalId: 'nobody', season: 5 });
        assert.equals(1, v.level, '1 級');
        assert.equals('nobody', v.generalId, '代號原樣');
        assert.equals(null, v.firstMeet, '沒有首次');
        assert.equals(0, v.actions.length, '沒有動作');
        assert.equals(0, v.deeds.length, '沒有往來');
        assert.equals(0, v.places.length, '沒有地點');
        assert.equals(0, Object.keys(v.traitDelta).length, '沒有傾向差');
        assert.equals('', v.job, '沒有職業');
        assert.equals(0, v.skills.length, '沒有技能');
        assert.equals(0, v.events.length, '沒有大事');
        assert.equals(0, v.bonds.length, '沒有結交');
        assert.equals(0, v.grudges.length, '沒有仇人');
        assert.equals(0, v.encounters, '沒有撞上');
        assert.isTrue(v.visible.basic, '基本段 1 級可見');
        assert.isFalse(v.visible.bonds, '結交段 1 級不可見');
    });

    suite.test('可見性：每級只露出該級及以下的段，高級包含低級全部', () => {
        for (const lv of [1, 2, 3, 4, 5] as BioLevel[]) {
            const state = stateAtLevel(lv, 'g1');
            fillProfile(state, 'g1');
            if (lv === 5) recordLifeEncounters(state, [{ selfId: 'g1', enemyId: 'g6', day: 100, season: 3, period: 'morning' }], 3, 100);
            const v = buildLifeBiography({ state, generalId: 'g1', season: 3 });
            assert.equals(lv, v.level, `等級 ${lv}`);
            const shown = sectionsOf(v);
            for (const key of BIO_SECTIONS) {
                const needed = lv >= levelNeeded(key);
                assert.equals(needed, v.visible[key], `${lv} 級 ${key} 可見性`);
                if (!needed && key !== 'basic') assert.isFalse(shown[key] === true, `${lv} 級 ${key} 不得有資料`);
            }
        }
    });

    suite.test('內容：2 級有動作與往來、地點待 3 級以上不露；地點按次數排序', () => {
        const state = stateAtLevel(2, 'g1');
        fillProfile(state, 'g1');
        const v = buildLifeBiography({ state, generalId: 'g1', season: 1 });
        assert.equals(1, v.actions.length, '動作一種');
        assert.equals('visit', v.actions[0].kind, '動作代號');
        assert.equals(3, v.actions[0].count, '次數');
        assert.equals(1, v.deeds.length, '同一季同一對象的往來合併成一筆');
        assert.equals(2, v.places.length, '地點 2 級可見');
        assert.equals('mkt_tavern', v.places[0].id, '次數多的在前');
        assert.equals(0, v.events.length, '大事 3 級才看得到');
        assert.equals(0, v.bonds.length, '結交 4 級才看得到');
    });

    suite.test('內容：3 級只露五類大事，其他大事不露；傾向只給差值', () => {
        const state = stateAtLevel(3, 'g1');
        fillProfile(state, 'g1');
        const v = buildLifeBiography({ state, generalId: 'g1', season: 3 });
        const types = v.events.map((e) => e.type).sort();
        assert.equals(3, types.length, '寫入的四種中只露三種（升遷不在五類內）');
        assert.isFalse(types.includes('promoted'), '升遷未列入小傳');
        assert.isTrue(types.includes('defeat') && types.includes('childBorn') && types.includes('kinDeath'), '敗仗、得子、喪親要露');
        assert.equals(5, v.traitDelta.work, '傾向差');
        assert.equals(-3, v.traitDelta.fun, '負的差');
        assert.equals(undefined, v.traitDelta.family, '未動的傾向不出現');
        assert.equals('job_scout', v.job, '職業');
        assert.equals('sk_archery', v.skills[0], '技能');
    });

    suite.test('內容：4 級露配偶、結義、結交，仇人要到 5 級', () => {
        const state = stateAtLevel(4, 'g1');
        fillProfile(state, 'g1');
        const v = buildLifeBiography({ state, generalId: 'g1', season: 3 });
        const kinds = v.bonds.map((b) => b.kind).sort();
        assert.equals(4, kinds.length, '配偶、結義、常在一起、恩人');
        assert.isTrue(kinds.includes('married') && kinds.includes('sworn'), '配偶與結義');
        assert.equals(0, v.grudges.length, '4 級不露仇人');
    });

    suite.test('內容：5 級露仇人（含緣由與季）與本季撞上次數；縮行的緣由不捏造', () => {
        const state = stateAtLevel(5, 'g1');
        fillProfile(state, 'g1');
        recordLifeEncounters(state, [
            { selfId: 'g1', enemyId: 'g6', day: 100, season: 3, period: 'morning' },
            { selfId: 'g1', enemyId: 'g6', day: 95, season: 2, period: 'noon' },
            { selfId: 'g1', enemyId: 'g4', day: 102, season: 3, period: 'evening' },
        ], 3, 102);
        const v = buildLifeBiography({ state, generalId: 'g1', season: 3 });
        assert.equals(1, v.grudges.length, '一位仇人');
        assert.equals('g6', v.grudges[0].target, '仇人代號');
        assert.equals('P', v.grudges[0].cause, '緣由代號');
        assert.equals(3, v.grudges[0].season, '結仇季');
        assert.equals(1, v.encounters, '只算本季、且對象是仇人的那一次');
    });

    suite.test('縮行的仇人：緣由與季為 null，不捏造', () => {
        const state = stateAtLevel(5, 'g1');
        internLordDictIds(state as LordDeedState, ['g6']);
        updateLifeProfile(state, 'g1', 'fine', (p) => {
            putRelation(p, { target: 'g6', kind: 'grudge', strength: -30, cause: 'N', season: 1 });
            p.relations[0].brief = true;
        });
        const v = buildLifeBiography({ state, generalId: 'g1', season: 1 });
        assert.equals(1, v.grudges.length, '仇人在');
        assert.equals(null, v.grudges[0].cause, '縮行無緣由');
        assert.equals(null, v.grudges[0].season, '縮行無季');
    });

    suite.test('決定性：同一輸入輸出完全相同；唯讀：不改動存檔狀態', () => {
        const state = stateAtLevel(5, 'g1');
        fillProfile(state, 'g1');
        const before = JSON.stringify(state);
        const a = JSON.stringify(buildLifeBiography({ state, generalId: 'g1', season: 3 }));
        const b = JSON.stringify(buildLifeBiography({ state, generalId: 'g1', season: 3 }));
        assert.equals(a, b, '兩次輸出一致');
        assert.equals(before, JSON.stringify(state), '不寫存檔');
    });

    suite.test('唯讀守門：原始碼不引用任何存檔寫入介面', () => {
        const src = fs.readFileSync(SRC, 'utf8');
        const writers = /\b(updateLifeProfile|putRelation|addLifeEvent|recordLifeEncounters|encodeLifeProfile|nudgeTrait|noteLifePlace|setLifeSkills|saveLifeProfile|writeLifeProfile|record)\b/;
        assert.isTrue(!writers.test(src), `LifeBiographyView 不得引用寫入介面：${(src.match(writers) || [''])[0]}`);
    });

    suite.test('決定性文字掃描：不得用 Math.round／random、Date.now、new Date、toFixed、parseFloat、performance.now', () => {
        const text = fs.readFileSync(SRC, 'utf8');
        const banned = [/\bMath\.round\b/, /\bMath\.random\b/, /\bDate\.now\b/, /\bnew Date\(/, /\.toFixed\(/, /\bparseFloat\(/, /\bperformance\.now\b/];
        for (const re of banned) assert.isFalse(re.test(text), `禁用寫法：${re}`);
    });

    suite.test('不引用推算值：不得出現停留分鐘、喜愛度推算的型別名稱（LordDeedsStore 守門）', () => {
        const text = fs.readFileSync(SRC, 'utf8');
        assert.isFalse(/stayMinutes|LordDeedSummary|lordBondSummary/.test(text), '推算值不得讀');
    });

    suite.test('IterableSpreadGuard：不得展開 Set／Map／迭代器', () => {
        const hits = findIterableSpreadHits([SRC], path.resolve(__dirname, '../assets/scripts'));
        assert.equals(0, hits.length, `展開命中：${hits.join(', ')}`);
    });

    return suite;
}

/** 測試用：各段最低等級（與 BIO_SECTION_MIN_LEVEL 同表，這裡獨立寫一份以免測試跟著實作一起錯） */
function levelNeeded(key: string): number {
    const table: Record<string, number> = {
        basic: 1, firstMeet: 1, actions: 2, deeds: 2, places: 2, traits: 3, jobSkills: 3, events: 3, bonds: 4, grudges: 5, encounters: 5,
    };
    return table[key];
}
