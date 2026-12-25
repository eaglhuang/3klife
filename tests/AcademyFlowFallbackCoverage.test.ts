/**
 * AcademyFlowFallbackCoverage.test.ts — 學府修業頁的翻譯鍵防回歸（academy-outing-mood-1224）：
 * 1. 外出結算浮字的心情句鍵：語系檔沒收時退回繁中，不露出鍵名。
 * 2. 修業頁程式裡寫死的 ui.academy.flow.* 鍵：每一個都要有繁中後備（FALLBACK／PENDING 表），
 *    或四語系 JSON 都已收錄，否則玩家會看到原始鍵。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { academyOutingMoodToastKey } from '../assets/scripts/core/systems/nurture/AcademyOutingResultModel';
import {
    ACADEMY_FLOW_FALLBACK_ZH_TW,
    ACADEMY_FLOW_PENDING_ZH_TW,
    academyTextOf,
} from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');
const K = 'ui.academy.flow.';
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const RAW_LOOKUP = (key: string): string => key; // 語系檔沒收：查無時回傳鍵本身

function readI18nKeys(): Record<string, Set<string>> {
    const out: Record<string, Set<string>> = {};
    for (const l of LANGS) out[l] = new Set();
    const add = (file: string, lang: string): void => {
        const json = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
        for (const k of Object.keys(json)) if (k.startsWith(K)) out[lang].add(k);
    };
    for (const l of LANGS) add(path.join(ROOT, 'assets', 'resources', 'i18n', `${l}.json`), l);
    const parts = path.join(ROOT, 'assets', 'resources', 'i18n', 'parts');
    for (const f of fs.readdirSync(parts)) {
        const m = f.match(/\.(zh-TW|zh-CN|en|ja)\.json$/);
        if (m) add(path.join(parts, f), m[1]);
    }
    return out;
}

/** 掃描修業頁程式的字面鍵：'ui.academy.flow.X'、_t('X')／t('X')、K + 'X' */
function literalFlowKeys(relFile: string): string[] {
    const src = fs.readFileSync(path.join(ROOT, relFile), 'utf8');
    const keys = new Set<string>();
    for (const m of src.matchAll(/['"`](ui\.academy\.flow\.[^'"`$]+)['"`]/g)) keys.add(m[1]);
    if (/const K = 'ui\.academy\.flow\.'/.test(src)) {
        for (const m of src.matchAll(/\b_?t\(\s*'([^']+)'/g)) keys.add(K + m[1]);
        for (const m of src.matchAll(/K \+ '([^']+)'/g)) keys.add(K + m[1]);
    }
    return [...keys];
}

export function createAcademyFlowFallbackCoverageSuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowFallbackCoverage');

    suite.test('外出心情浮字：語系檔沒收時退回繁中，不露出鍵名（上升／下降）', () => {
        const up = academyTextOf(RAW_LOOKUP, K + 'outing_mood_up', '市集');
        const down = academyTextOf(RAW_LOOKUP, K + 'outing_mood_down', '市集');
        assert.equals('市集，心情變好了', up, '上升退回繁中並代入標題');
        assert.equals('市集，心情變差了', down, '下降退回繁中並代入標題');
        assert.isTrue(up.indexOf('ui.academy') < 0 && down.indexOf('ui.academy') < 0, '不露出鍵名');
    });

    suite.test('外出心情浮字：控制器實際組出的鍵都有繁中後備', () => {
        const base = { turn: 1, placeId: null, iconKey: 'outing', titleKey: 't', lineKey: 'l', statRows: [], moodStageDelta: 0, energyDelta: 0, encounter: null } as const;
        for (const moodDelta of [4, -4]) {
            const id = academyOutingMoodToastKey({ ...base, moodDelta } as never);
            assert.isTrue(id !== null, `心情 ${moodDelta} 有對應鍵`);
            const fullKey = K + id;
            assert.isTrue(fullKey in ACADEMY_FLOW_FALLBACK_ZH_TW || fullKey in ACADEMY_FLOW_PENDING_ZH_TW, `${fullKey} 有繁中後備`);
            assert.isTrue(academyTextOf(RAW_LOOKUP, fullKey, '標題').indexOf('ui.academy') < 0, `${fullKey} 不露出鍵名`);
        }
    });

    suite.test('防回歸：修業頁字面鍵都有繁中後備，或四語系都已收錄', () => {
        const i18n = readI18nKeys();
        const problems: string[] = [];
        for (const file of ['assets/scripts/ui/core/AcademyFlowController.ts', 'assets/scripts/ui/core/AcademyFlowView.ts']) {
            for (const key of literalFlowKeys(file)) {
                if (key === K || key.indexOf('${') >= 0) continue;
                if (key in ACADEMY_FLOW_FALLBACK_ZH_TW || key in ACADEMY_FLOW_PENDING_ZH_TW) continue;
                if (LANGS.every((l) => i18n[l].has(key))) continue;
                problems.push(`${key}（${file}）`);
            }
        }
        assert.equals(0, problems.length, `缺後備且語系檔沒收的鍵：${problems.join('、')}`);
    });

    return suite;
}
