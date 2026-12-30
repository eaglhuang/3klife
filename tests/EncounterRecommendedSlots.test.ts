/**
 * EncounterRecommendedSlots — 關卡資料填入推薦對策槽數（PROG-2-11274）
 * 用 encounters.json 真實資料檢查：每關填的 recommendedSlotCount 為整數、落在 1～TACTIC_LOADOUT_MAX，
 * 且不會被 recommendedSlotCountOf 夾掉（代表填值真的會生效）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { recommendedSlotCountOf } from '../assets/scripts/core/systems/StageLoadoutSlots';
import { TACTIC_LOADOUT_MAX } from '../assets/scripts/core/systems/TacticLoadout';

const ENCOUNTERS_PATH = path.resolve(__dirname, '../assets/resources/data/encounters.json');

interface EncounterRow {
    id: string;
    recommendedSlotCount?: unknown;
    requiredLoadout?: string[];
}

const DRAFT_IDS = [
    'encounter-001',
    'encounter-002',
    'theme-canyon-wakou',
    'theme-flood-fancheng',
    'theme-night-ruxu',
    'theme-ambush-bowang',
    'extreme-lu-bu',
    'extreme-cao-cao',
    'extreme-guan-yu',
    'defense-tier-1',
    'defense-tier-2',
    'defense-tier-3',
];

function loadEncounters(): EncounterRow[] {
    const raw = JSON.parse(fs.readFileSync(ENCOUNTERS_PATH, 'utf8')) as { encounters: EncounterRow[] };
    return raw.encounters;
}

export function createEncounterRecommendedSlotsSuite(): TestSuite {
    const suite = new TestSuite('EncounterRecommendedSlots (關卡推薦對策槽數資料 PROG-2-11274)');

    suite.test('草擬的十二個關卡 id 都存在於 encounters.json', () => {
        const ids = new Set(loadEncounters().map((e) => e.id));
        for (const id of DRAFT_IDS) assert.isTrue(ids.has(id), `缺少關卡 ${id}`);
    });

    suite.test('已填的 recommendedSlotCount 都是整數，且落在 1～TACTIC_LOADOUT_MAX', () => {
        for (const e of loadEncounters()) {
            if (e.recommendedSlotCount === undefined) continue;
            const v = e.recommendedSlotCount;
            assert.isTrue(typeof v === 'number' && Number.isInteger(v), `${e.id} 的 recommendedSlotCount 不是整數：${String(v)}`);
            assert.isTrue((v as number) >= 1 && (v as number) <= TACTIC_LOADOUT_MAX, `${e.id} 的 recommendedSlotCount 超出 1～${TACTIC_LOADOUT_MAX}：${String(v)}`);
        }
    });

    suite.test('草擬的十二關都已填值，且未被 recommendedSlotCountOf 夾掉', () => {
        const byId = new Map(loadEncounters().map((e) => [e.id, e]));
        for (const id of DRAFT_IDS) {
            const row = byId.get(id);
            assert.isTrue(row !== undefined, `缺少關卡 ${id}`);
            const declared = row!.recommendedSlotCount;
            assert.isTrue(typeof declared === 'number', `${id} 未填 recommendedSlotCount`);
            const resolved = recommendedSlotCountOf(declared as number, row!.requiredLoadout ?? []);
            assert.isTrue(resolved === declared, `${id} 填值 ${String(declared)} 被解析成 ${resolved}`);
        }
    });

    return suite;
}
