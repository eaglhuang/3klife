/**
 * AcademyProgressReviewView — 學府進度回顧畫面（五維現況、期中差距、教官評語、確定鍵、版面與語系對照）
 *
 * 涵蓋：五維依序列出且數值與快照一致、期中前顯示五維合計差距、期中後不顯示差距、
 * 無歷史時用提示文字、教官評語取自鼓勵語鍵、確定鍵只回呼一次、不改快照、
 * 版面節點 id 與 skin 槽齊全、四語系文案齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW,
    ACADEMY_PROGRESS_REVIEW_STAT_SLOTS,
    academyProgressReviewView,
    buildAcademyProgressReviewViewModel,
    pressAcademyProgressReviewConfirm,
} from '../assets/scripts/ui/core/AcademyProgressReviewView';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');

interface LayoutNode {
    id?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function layoutIds(): Set<string> {
    const ids = new Set<string>();
    const walk = (n: LayoutNode): void => {
        if (n.id) ids.add(n.id);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-progress-review-main.json')).root);
    return ids;
}

function fresh(turn = 1, stats = { str: 30, lea: 40, int: 50, pol: 45, cha: 35 }): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: stats,
    });
    s.currentTurn = turn;
    return s;
}

const identity = (key: string): string => key;

export function createAcademyProgressReviewViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyProgressReviewView (學府進度回顧畫面)');

    suite.test('五維現況依序列出，數值與快照一致', () => {
        const snap = fresh(6);
        const m = buildAcademyProgressReviewViewModel(snap);
        assert.equals('str,lea,int,pol,cha', m.stats.map((r) => r.key).join(','), '順序');
        for (const row of m.stats) {
            assert.equals(snap.stats[row.key], row.value, `${row.key} 數值`);
        }
        assert.equals(ACADEMY_PROGRESS_REVIEW_STAT_SLOTS, m.stats.length, '列數');
        const texts = academyProgressReviewView(m, identity).texts;
        assert.equals('30', texts.academyProgressStatValue0, '第一維數值文字');
        assert.equals('35', texts.academyProgressStatValue4, '第五維數值文字');
    });

    suite.test('期中前顯示五維合計差距；差距 = 門檻 − 合計，不小於 0', () => {
        const snap = fresh(6);
        const m = buildAcademyProgressReviewViewModel(snap);
        const target = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        assert.equals(target, m.gap?.target ?? -1, '門檻');
        assert.equals(200, m.gap?.total ?? -1, '合計 200');
        assert.equals(target - 200, m.gap?.remaining ?? -1, '還差');
        assert.isFalse(m.gap?.met ?? true, '未達');
        const view = academyProgressReviewView(m, identity);
        assert.isTrue(view.actives.academyProgressGap, '差距列顯示');
        assert.contains(view.texts.academyProgressGap, String(target - 200), '差距文字含還差數');
    });

    suite.test('已達期中門檻：顯示已達文字，還差為 0', () => {
        const target = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const per = Math.ceil(target / 5);
        const snap = fresh(6, { str: per, lea: per, int: per, pol: per, cha: per });
        const m = buildAcademyProgressReviewViewModel(snap);
        assert.isTrue(m.gap?.met ?? false, '已達');
        assert.equals(0, m.gap?.remaining ?? -1, '還差 0');
        const view = academyProgressReviewView(m, identity);
        assert.contains(view.texts.academyProgressGap, '已達', '已達文字');
    });

    suite.test('期中回合之後（下一個里程碑不是期中）不顯示差距', () => {
        const m = buildAcademyProgressReviewViewModel(fresh(19));
        assert.equals(null, m.gap, '無差距');
        const view = academyProgressReviewView(m, identity);
        assert.isFalse(view.actives.academyProgressGap, '差距列隱藏');
        assert.equals('', view.texts.academyProgressGap, '差距文字空白');
    });

    suite.test('沒有歷史紀錄：增量列用無紀錄提示；有歷史則列出增量', () => {
        const none = academyProgressReviewView(buildAcademyProgressReviewViewModel(fresh(6)), identity);
        assert.equals(ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW['ui.academy.progress_review.no_history'], none.texts.academyProgressGain, '無歷史提示');

        const withHistory = fresh(6);
        withHistory.turnTotalHistory = [100, 110, 125];
        const m = buildAcademyProgressReviewViewModel(withHistory);
        assert.isTrue(m.review.hasHistory, '有歷史');
        assert.equals(25, m.review.totalGain, '增量 = 末 − 首');
    });

    suite.test('教官評語取自鼓勵語鍵；確定鍵恆可按並只回呼一次', () => {
        const m = buildAcademyProgressReviewViewModel(fresh(6));
        const view = academyProgressReviewView(m, identity);
        assert.equals(ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW[m.review.encourageKey], view.texts.academyProgressTutorLine, '評語取自鼓勵語');
        assert.isTrue(view.enabled.academyProgressConfirm, '確定鍵可按');

        let calls = 0;
        const ok = pressAcademyProgressReviewConfirm(() => { calls += 1; });
        assert.isTrue(ok, '回傳 true');
        assert.equals(1, calls, '只回呼一次');
    });

    suite.test('不修改傳入的快照', () => {
        const snap = fresh(6);
        snap.turnTotalHistory = [1, 2, 3];
        const before = JSON.stringify(snap);
        buildAcademyProgressReviewViewModel(snap);
        academyProgressReviewView(buildAcademyProgressReviewViewModel(snap), identity);
        assert.equals(before, JSON.stringify(snap), '快照不變');
    });

    suite.test('版面：每個畫面節點 id 都在版面裡；skin 槽齊全', () => {
        const ids = layoutIds();
        const m = buildAcademyProgressReviewViewModel(fresh(6));
        const view = academyProgressReviewView(m, identity);
        const textKeys = Object.keys(view.texts);
        for (const key of textKeys) {
            assert.isTrue(ids.has(key), `版面缺節點 ${key}`);
        }
        for (const id of ['academyProgressConfirm']) {
            assert.isTrue(ids.has(id), `版面缺按鈕 ${id}`);
        }
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-progress-review-default.json'));
        const layoutSlots = new Set<string>();
        const walkSlots = (n: { skinSlot?: string; styleSlot?: string; children?: unknown[] }): void => {
            if (n.skinSlot) layoutSlots.add(n.skinSlot);
            if (n.styleSlot) layoutSlots.add(n.styleSlot);
            for (const c of (n.children ?? []) as typeof n[]) walkSlots(c);
        };
        walkSlots(readJson<{ root: { skinSlot?: string; styleSlot?: string; children?: unknown[] } }>(path.join(SPEC, 'layouts/academy-progress-review-main.json')).root);
        for (const slot of layoutSlots) {
            assert.isTrue(slot in skin.slots, `skin 缺槽 ${slot}`);
        }
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, 'screens/academy-progress-review-screen.json'));
        assert.equals('academy-progress-review-main', screen.layout, '畫面指向版面');
        assert.equals('academy-progress-review-default', screen.skin, '畫面指向 skin');
    });

    suite.test('四語系文案齊全，且與 zh-TW 後備字一致', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        for (const lang of langs) {
            const dict = readJson<Record<string, string>>(path.join(RES, 'i18n', `${lang}.json`));
            for (const key of Object.keys(ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW)) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
            }
        }
        const zh = readJson<Record<string, string>>(path.join(RES, 'i18n', 'zh-TW.json'));
        for (const key of Object.keys(ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW)) {
            assert.equals(zh[key], ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW[key], `${key} 後備字同 zh-TW`);
        }
    });

    return suite;
}
