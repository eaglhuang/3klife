/**
 * LifeSkillPracticeHotspots.test.ts — 練習熱區資料與 i18n 鍵一致性（PROG-2-10555）
 * 覆蓋：每個熱區的 game 必為已實作的練習、sceneId 非空、座標落在 0～1、labelKey 與面板用到的鍵在四語系都存在。
 * 目的：避免再出現「標題顯示 life.practice.undefined」「熱區技能對應錯」這類只能靠實拍才發現的問題。
 */
import { TestSuite, assert } from './TestRunner';
import areaMapsJson from '../assets/resources/data/life-area-maps.json';
import hotspotsJson from '../assets/resources/data/life-practice-hotspots.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import skillCatalogJson from '../assets/resources/data/life-skill-catalog.json';

const IMPLEMENTED_GAMES = ['smithing', 'fishing', 'timing', 'cooking', 'medicine', 'calligraphy', 'tea', 'pack'];
const PANEL_KEYS = [
    'life.practice.title', 'life.practice.close',
    'life.practice.smithing.name', 'life.practice.smithing.hint', 'life.practice.smithing.strike',
    'life.practice.fishing.name', 'life.practice.fishing.hint', 'life.practice.fishing.hold',
    'life.practice.tea.name', 'life.practice.tea.hint', 'life.practice.tea.strike', 'life.practice.tea.stop',
    'life.practice.pack.name', 'life.practice.pack.hint', 'life.practice.pack.confirm', 'life.practice.pack.item',
    'life.practice.result.success', 'life.practice.result.draw', 'life.practice.result.fail',
    'life.practice.result.exp', 'life.practice.result.level', 'life.practice.result.levelUp',
    'life.practice.result.capped', 'life.practice.result.noSave',
    'life.practice.quota.left', 'life.practice.quota.exhausted',
    'life.practice.noPerson',
];
const LOCALES: Record<string, Record<string, string>> = {
    'zh-TW': zhTW as Record<string, string>,
    'zh-CN': zhCN as Record<string, string>,
    en: en as Record<string, string>,
    ja: ja as Record<string, string>,
};

interface HotspotRow { id: string; skillId: string; sceneId: string; game: string; labelKey: string; x: number; y: number; w: number; h: number }
const HOTSPOTS = (hotspotsJson as unknown as { hotspots: HotspotRow[] }).hotspots;
const CATALOG_SKILL_IDS = new Set(
    (skillCatalogJson as unknown as { skills: { id: string }[] }).skills.map((s) => s.id),
);

function overlaps(a: HotspotRow, b: HotspotRow): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function createLifeSkillPracticeHotspotsSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeHotspots (PROG-2-10555)');

    suite.test('每個熱區的 game 都是已實作的練習，且 sceneId 非空', () => {
        assert.isTrue(HOTSPOTS.length > 0);
        for (const h of HOTSPOTS) {
            assert.isTrue(IMPLEMENTED_GAMES.includes(h.game));
            assert.isTrue(h.sceneId.length > 0);
        }
    });

    suite.test('每個熱區的 skillId 都存在於 life-skill-catalog；同一技能可在多個場景各有入口，但同場景不重複、熱區 id 不重複', () => {
        const seen = new Set<string>();
        const ids = new Set<string>();
        for (const h of HOTSPOTS) {
            assert.isTrue(CATALOG_SKILL_IDS.has(h.skillId), `skillId 不在 catalog：${h.skillId}`);
            const key = `${h.sceneId}/${h.skillId}`;
            assert.isTrue(!seen.has(key), `同場景技能重複：${key}`);
            assert.isTrue(!ids.has(h.id), `熱區 id 重複：${h.id}`);
            seen.add(key);
            ids.add(h.id);
        }
    });

    suite.test('同一場景內的熱區座標不重疊', () => {
        for (let i = 0; i < HOTSPOTS.length; i++) {
            for (let j = i + 1; j < HOTSPOTS.length; j++) {
                const a = HOTSPOTS[i];
                const b = HOTSPOTS[j];
                if (a.sceneId !== b.sceneId) continue;
                assert.isTrue(!overlaps(a, b), `${a.id} 與 ${b.id} 在 ${a.sceneId} 重疊`);
            }
        }
    });

    suite.test('熱區座標為 0～1 比例，且不超出畫面', () => {
        for (const h of HOTSPOTS) {
            assert.isTrue(h.x >= 0 && h.y >= 0 && h.w > 0 && h.h > 0);
            assert.isTrue(h.x + h.w <= 1 && h.y + h.h <= 1);
        }
    });

    suite.test('鍛造與釣魚各自的熱區 labelKey 在四語系都有翻譯', () => {
        for (const h of HOTSPOTS) {
            for (const [locale, dict] of Object.entries(LOCALES)) {
                assert.isTrue(typeof dict[h.labelKey] === 'string', `${locale} 缺少 ${h.labelKey}`);
            }
        }
    });

    suite.test('面板用到的 life.practice.* 鍵在四語系都存在（避免顯示 undefined 鍵）', () => {
        const keys = [
            ...PANEL_KEYS,
            'life.practice.hotspot.smithing', 'life.practice.hotspot.fishing', 'life.practice.hotspot.tea', 'life.practice.hotspot.pack',
        ];
        for (const [locale, dict] of Object.entries(LOCALES)) {
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string', `${locale} 缺少 ${k}`);
            }
        }
    });

    suite.test('每個熱點的 sceneId 都存在於 life-area-maps（場景登錄）', () => {
        const ids = new Set<string>();
        for (const area of (areaMapsJson as unknown as { areas: { scenes: { id: string }[] }[] }).areas) {
            for (const s of area.scenes) ids.add(s.id);
        }
        for (const h of HOTSPOTS) assert.isTrue(ids.has(h.sceneId), `${h.id} 指向未登錄的場景 ${h.sceneId}`);
    });

    return suite;
}
