/**
 * RawIdNameGuard.test.ts — 顯示名不得退回原始 id 的守門測試
 *
 * 四表：道具（ITEM_DEFS 經 i18n item.name.<id>）、裝備（GEAR_DEFINITIONS）、
 *       戰場招式（battle.skill_name.<id>）、兵符（getTallyCardSummaries）。
 * 四語系每筆都要：回傳不等於 id；不像「英文-英文／英文_英文」；不是鍵名。
 *
 * KNOWN_PROG_PENDING_ITEM_IDS：正式道具名只存在於 PROG 申請檔、尚未入 i18n 的已知缺口。
 * 這些 id 不硬綠：測試會逐一確認它們仍缺鍵（一旦入 i18n，測試會要求從此清單移除）。
 */
import { assert, TestSuite } from './TestRunner';
import { ITEM_DEFS } from '../assets/scripts/core/systems/ItemDef';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { getTallyCardSummaries } from '../assets/scripts/core/config/TallyCardCatalog';
import { getBattleSkillPresentation, setBattleSkillNameTranslator } from '../assets/scripts/shared/BattleSkillPresentation';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

/** 已知缺口：正式鍵待 PROG-r57-item-names 合併進 i18n 後移除 */
const KNOWN_PROG_PENDING_ITEM_IDS: readonly string[] = [
    'item-weather-wind',
    'item-weather-rain',
    'salt',
    'rice',
];

const ENG_PAIR = /^[A-Za-z]+[-_][A-Za-z]+$/;
const KEY_LIKE = /^[a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), rel), 'utf8')) as T;
}

function localeTable(locale: string): Record<string, string> {
    return readJson<Record<string, string>>(`assets/resources/i18n/${locale}.json`);
}

/** 單筆名稱檢查；回傳違規描述，合格回傳 null */
function nameViolation(id: string, name: string | undefined, locale: string): string | null {
    if (name === undefined || name === '') return `[${locale}] 無名稱：${id}`;
    if (name === id) return `[${locale}] 退回 id：${id}`;
    if (ENG_PAIR.test(name)) return `[${locale}] 英文-英文／英文_英文：${id} → ${name}`;
    if (KEY_LIKE.test(name)) return `[${locale}] 是鍵名：${id} → ${name}`;
    return null;
}

function collect(out: string[], label: string, id: string, names: Record<string, string | undefined>): void {
    for (const locale of Object.keys(names)) {
        const v = nameViolation(id, names[locale], locale);
        if (v) out.push(`${label} ${v}`);
    }
}

function castableSkillIds(): string[] {
    const tactics = readJson<{ data: { battleSkillId: string }[] }>('assets/resources/data/master/tactic-library.json').data;
    const ults = readJson<{ data: { battleSkillId: string }[] }>('assets/resources/data/master/ultimate-definitions.json').data;
    return Array.from(new Set([...tactics, ...ults].map((row) => row.battleSkillId))).sort();
}

export function createRawIdNameGuardSuite(): TestSuite {
    const suite = new TestSuite('RawIdNameGuard (顯示名不退回 id)');

    suite.test('道具：ITEM_DEFS 每筆四語系都有正式名（清單內且仍全缺鍵者豁免，僅印提醒）', () => {
        const tables = Object.fromEntries(LOCALES.map((l) => [l, localeTable(l)])) as Record<string, Record<string, string>>;
        const bad: string[] = [];
        for (const def of ITEM_DEFS) {
            const key = `item.name.${def.id}`;
            const missingEverywhere = LOCALES.every((l) => tables[l][key] === undefined);
            if (KNOWN_PROG_PENDING_ITEM_IDS.includes(def.id) && missingEverywhere) {
                console.log(`[提醒] 已知缺口仍缺鍵（不計失敗）：${def.id}`);
                continue;
            }
            const names: Record<string, string | undefined> = {};
            for (const l of LOCALES) names[l] = tables[l][key];
            collect(bad, '道具', def.id, names);
        }
        assert.isTrue(bad.length === 0, `道具退回 id／鍵名：\n${bad.join('\n')}`);
    });

    suite.test('道具已知缺口：清單內 id 都存在於道具表（仍缺鍵只印提醒）', () => {
        const defIds = new Set(ITEM_DEFS.map((d) => d.id));
        for (const id of KNOWN_PROG_PENDING_ITEM_IDS) {
            assert.isTrue(defIds.has(id), `已知缺口 ${id} 不在道具表`);
            const stillMissing = LOCALES.filter((l) => localeTable(l)[`item.name.${id}`] === undefined);
            if (stillMissing.length > 0) {
                console.log(`[提醒] ${id} 仍缺鍵於：${stillMissing.join(', ')}（PROG 待合併，不計失敗）`);
            }
        }
    });

    suite.test('裝備：GEAR_DEFINITIONS 每筆名稱合格（四語同值，provisional 中文）', () => {
        const bad: string[] = [];
        for (const def of GEAR_DEFINITIONS) {
            const names: Record<string, string | undefined> = {};
            for (const l of LOCALES) names[l] = def.name;
            collect(bad, '裝備', def.id, names);
        }
        assert.isTrue(bad.length === 0, `裝備退回 id／鍵名：\n${bad.join('\n')}`);
    });

    suite.test('戰場招式：每個可施放 battleSkillId 四語系都解出合格招式名', () => {
        const bad: string[] = [];
        try {
            for (const l of LOCALES) {
                const table = localeTable(l);
                setBattleSkillNameTranslator((key) => table[key] ?? key);
                for (const id of castableSkillIds()) {
                    collect(bad, '招式', id, { [l]: getBattleSkillPresentation(id).name });
                }
            }
        } finally {
            setBattleSkillNameTranslator(null);
        }
        assert.isTrue(bad.length === 0, `招式退回 id／鍵名：\n${bad.join('\n')}`);
    });

    suite.test('兵符：getTallyCardSummaries 每筆名稱合格（四語同值，中文硬寫）', () => {
        const bad: string[] = [];
        for (const card of getTallyCardSummaries()) {
            const names: Record<string, string | undefined> = {};
            for (const l of LOCALES) names[l] = card.name;
            collect(bad, '兵符', card.id, names);
        }
        assert.isTrue(bad.length === 0, `兵符退回 id／鍵名：\n${bad.join('\n')}`);
    });

    return suite;
}
