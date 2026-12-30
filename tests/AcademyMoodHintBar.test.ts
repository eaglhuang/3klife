/**
 * AcademyMoodHintBar.test.ts — 學府心情低落提示條（獨立元件）測試
 *
 * 涵蓋：低落才顯示、門檻讀引擎 academy-growth-rules.json（不寫死）、建議動作 id 只會是可去的外出去處、
 * 文案走語系鍵且四語系齊全、白話不出現「AI」「系統」、版面／screen／skin 節點齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MOOD_HINT_FALLBACK_ZH_TW,
    ACADEMY_MOOD_HINT_TEXT_KEY,
    academyMoodHintView,
    buildAcademyMoodHintModel,
} from '../assets/scripts/ui/core/AcademyMoodHintBar';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_OUTING_PLACE_IDS } from '../assets/scripts/core/systems/nurture/AcademyOutingPlaces';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

interface LayoutNode {
    name?: string;
    id?: string;
    type?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function snapshotWithMood(mood: number | undefined): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    s.currentTurn = 1;
    (s as { mood?: number }).mood = mood;
    return s;
}

function layoutNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-mood-hint-bar-main.json')).root);
    return out;
}

const identity = (key: string): string => key;

export function createAcademyMoodHintBarSuite(): TestSuite {
    const suite = new TestSuite('AcademyMoodHintBar (學府心情低落提示條)');

    suite.test('低落分段才顯示；門檻取自 academy-growth-rules.json，正常分段隱藏', () => {
        const low = ACADEMY_GROWTH_RULES.mood.tiers.find((t) => t.id === 'LOW');
        const normal = ACADEMY_GROWTH_RULES.mood.tiers.find((t) => t.id === 'NORMAL');
        assert.isTrue(low !== undefined && normal !== undefined, 'JSON 需有 LOW／NORMAL 分段');
        const edge = (normal as { minMood: number }).minMood;
        assert.isTrue(buildAcademyMoodHintModel(snapshotWithMood(edge - 1)).show, '分段邊界下一點要顯示');
        assert.isFalse(buildAcademyMoodHintModel(snapshotWithMood(edge)).show, '普通分段起點不顯示');
        assert.isTrue(buildAcademyMoodHintModel(snapshotWithMood(0)).show, '心情 0 顯示');
        assert.isFalse(buildAcademyMoodHintModel(snapshotWithMood(undefined)).show, '缺值視為初始值（良好），不顯示');
    });

    suite.test('建議動作 id 只會是可去的外出去處；低落時給出，正常時不給', () => {
        const low = buildAcademyMoodHintModel(snapshotWithMood(0));
        assert.isTrue(low.suggestedActionId !== null, '低落要有建議動作');
        assert.isTrue((ACADEMY_OUTING_PLACE_IDS as readonly string[]).includes(low.suggestedActionId as string), '建議動作必須是外出去處 id');
        const normal = buildAcademyMoodHintModel(snapshotWithMood(80));
        assert.equals(null, normal.suggestedActionId, '正常心情不給建議');
    });

    suite.test('不修改傳入快照', () => {
        const s = snapshotWithMood(10);
        const before = JSON.stringify(s);
        buildAcademyMoodHintModel(s);
        academyMoodHintView(buildAcademyMoodHintModel(s), identity);
        assert.equals(before, JSON.stringify(s), '快照不變');
    });

    suite.test('顯示文案：語系鍵查無時退回白話繁中，且顯示與隱藏由 moodHintBar 控制', () => {
        const shown = academyMoodHintView(buildAcademyMoodHintModel(snapshotWithMood(5)), identity);
        assert.equals(ACADEMY_MOOD_HINT_FALLBACK_ZH_TW[ACADEMY_MOOD_HINT_TEXT_KEY], shown.texts.moodHintText, '退回繁中文案');
        assert.equals('心情差，訓練容易失敗，建議外出散心', shown.texts.moodHintText, '白話句子');
        assert.isTrue(shown.actives.moodHintBar === true, '低落時顯示');
        const hidden = academyMoodHintView(buildAcademyMoodHintModel(snapshotWithMood(90)), identity);
        assert.isTrue(hidden.actives.moodHintBar === false, '正常時隱藏');
        assert.isTrue(hidden.texts.moodHintText === '', '隱藏時文案清空');
    });

    suite.test('白話：文案不出現「AI」或「系統」', () => {
        for (const v of Object.values(ACADEMY_MOOD_HINT_FALLBACK_ZH_TW)) {
            assert.isFalse(/AI|系統/.test(v), `文案不可含 AI／系統：${v}`);
        }
    });

    suite.test('四語系都有提示文案鍵，且 zh-TW 與後備字一致、不含 AI／系統', () => {
        for (const lang of LANGS) {
            const dict = readJson<Record<string, string>>(path.join(RES, 'i18n', `${lang}.json`));
            const text = dict[ACADEMY_MOOD_HINT_TEXT_KEY];
            assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${ACADEMY_MOOD_HINT_TEXT_KEY}`);
            if (lang === 'zh-TW') {
                assert.equals(ACADEMY_MOOD_HINT_FALLBACK_ZH_TW[ACADEMY_MOOD_HINT_TEXT_KEY], text, 'zh-TW 與後備字一致');
            }
            assert.isFalse(/AI|系統/.test(text as string), `${lang} 文案不可含 AI／系統`);
        }
    });

    suite.test('版面：節點 id 齊全，名稱與 skin 槽位齊全，screen 指向本版面與 skin', () => {
        const nodes = layoutNodes();
        const ids = nodes.map((n) => n.id).filter((x): x is string => typeof x === 'string');
        assert.isTrue(ids.includes('moodHintText'), '版面要有 moodHintText');
        assert.isTrue(nodes.some((n) => n.name === 'MoodHintBar'), '版面要有 MoodHintBar 根列');
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-mood-hint-bar-default.json'));
        for (const n of nodes) {
            if (n.skinSlot !== undefined) assert.isTrue(n.skinSlot in skin.slots, `skin 缺槽 ${n.skinSlot}`);
            if (n.styleSlot !== undefined) assert.isTrue(n.styleSlot in skin.slots, `skin 缺樣式 ${n.styleSlot}`);
        }
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, 'screens/academy-mood-hint-bar-screen.json'));
        assert.equals('academy-mood-hint-bar-main', screen.layout, 'screen 指向版面');
        assert.equals('academy-mood-hint-bar-default', screen.skin, 'screen 指向 skin');
    });

    return suite;
}
