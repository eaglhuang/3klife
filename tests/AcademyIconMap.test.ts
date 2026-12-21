/**
 * AcademyIconMap — 學府圖示對照表（PROG-2-12589 卡 A 缺口 2 與 PROG-2-12602 心情臉譜）
 *
 * Unity 對照：EditMode Test 驗證圖示對照表涵蓋全部 id、缺圖時退回文字佔位。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_ICON_GROUPS,
    ACADEMY_ICON_MAP,
    academyIconCandidates,
    academyIconResourcePath,
    loadAcademyIcon,
    type AcademyIconGroup,
} from '../assets/scripts/ui/core/AcademyIconMap';
import { ACADEMY_STAT_KEYS } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
const ICON_DIR = path.join(ROOT, 'assets', 'resources', 'icons', 'academy');
const MOOD_IDS = ['EXCELLENT', 'GOOD', 'NORMAL', 'LOW', 'VERY_LOW'];
const OUTING_IDS = ['outing', 'theater', 'banquet'];

/** 對照表裡所有檔名（不含副檔名） */
function allMappedFiles(): string[] {
    const files: string[] = [];
    for (const group of ACADEMY_ICON_GROUPS) {
        files.push(...Object.values(ACADEMY_ICON_MAP[group]));
    }
    return files;
}

export function createAcademyIconMapSuite(): TestSuite {
    const suite = new TestSuite('AcademyIconMap');

    suite.test('五維與訓練卡涵蓋全部五項屬性（str/lea/int/pol/cha）', () => {
        for (const key of ACADEMY_STAT_KEYS) {
            assert.isTrue(!!ACADEMY_ICON_MAP.stat[key], `stat 缺 ${key}`);
            assert.isTrue(!!ACADEMY_ICON_MAP.training[key], `training 缺 ${key}`);
        }
        assert.equals(ACADEMY_STAT_KEYS.length, Object.keys(ACADEMY_ICON_MAP.stat).length);
        assert.equals(ACADEMY_STAT_KEYS.length, Object.keys(ACADEMY_ICON_MAP.training).length);
    });

    suite.test('心情五段涵蓋 EXCELLENT／GOOD／NORMAL／LOW／VERY_LOW', () => {
        for (const id of MOOD_IDS) {
            assert.isTrue(!!ACADEMY_ICON_MAP.mood[id], `mood 缺 ${id}`);
        }
        assert.equals(MOOD_IDS.length, Object.keys(ACADEMY_ICON_MAP.mood).length);
    });

    suite.test('外出／聽戲／宴會三種活動都有圖示', () => {
        for (const id of OUTING_IDS) {
            assert.isTrue(!!ACADEMY_ICON_MAP.outing[id], `outing 缺 ${id}`);
        }
    });

    suite.test('對照表每個檔名都有對應的 PNG 與 .meta，且 uuid 唯一', () => {
        const files = allMappedFiles();
        const uuids = new Set<string>();
        for (const file of files) {
            const png = path.join(ICON_DIR, `${file}.png`);
            const meta = `${png}.meta`;
            assert.isTrue(fs.existsSync(png), `缺圖檔 ${png}`);
            assert.isTrue(fs.existsSync(meta), `缺 meta ${meta}`);
            const uuid = (JSON.parse(fs.readFileSync(meta, 'utf8')) as { uuid: string }).uuid;
            assert.isFalse(uuids.has(uuid), `uuid 重複 ${uuid}`);
            uuids.add(uuid);
        }
        assert.equals(files.length, uuids.size);
    });

    suite.test('已入庫的圖示檔總數與核准數一致（五維 5＋心情 5＋訓練卡 5＋活動 3＝18）', () => {
        assert.equals(18, allMappedFiles().length);
    });

    suite.test('解析：已知 key 回資源路徑，未知 key 回 null 且候選為空', () => {
        const p = academyIconResourcePath('stat', 'str');
        assert.equals('icons/academy/academy_attribute_strength/spriteFrame', p ?? '');
        assert.isTrue(academyIconResourcePath('mood', 'NOPE') === null);
        assert.isTrue(academyIconResourcePath('training', '') === null);
        assert.lengthEquals(0, academyIconCandidates('outing', 'market'));
    });

    suite.test('解析：對照表可注入假資料（資料驅動，不寫死路徑）', () => {
        const fake = { version: 1, basePath: 'x/', stat: { str: 'a' }, training: {}, mood: {}, outing: {} };
        assert.equals('x/a/spriteFrame', academyIconResourcePath('stat', 'str', fake) ?? '');
    });

    suite.test('載入：缺檔（回 null）或丟例外時退回 null，不拋錯（畫面保留文字）', async () => {
        const missing = await loadAcademyIcon<string>(['none/a'], async () => null);
        assert.isTrue(missing === null);
        const thrown = await loadAcademyIcon<string>(['bad/a'], async () => { throw new Error('missing'); });
        assert.isTrue(thrown === null);
        const empty = await loadAcademyIcon<string>([], async () => 'never');
        assert.isTrue(empty === null);
    });

    suite.test('載入：第一個候選失敗時改試下一個', async () => {
        const hit = await loadAcademyIcon<string>(['bad', 'good'], async (p) => {
            if (p === 'bad') throw new Error('x');
            return p;
        });
        assert.equals('good', hit ?? '');
    });

    suite.test('心情臉譜：成長規則裡每一段心情都有臉譜路徑（不調檔也要有圖）', () => {
        const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'academy-growth-rules.json'), 'utf8')) as {
            mood: { tiers: { id: string }[] };
        };
        for (const tier of rules.mood.tiers) {
            const p = academyIconResourcePath('mood', tier.id);
            assert.isTrue(p !== null, `心情 ${tier.id} 沒有臉譜`);
            assert.isTrue(fs.existsSync(path.join(ROOT, 'assets', 'resources', `${p!.replace(/\/spriteFrame$/, '')}.png`)), `心情 ${tier.id} 臉譜檔缺`);
        }
    });

    suite.test('五維圖示：每個屬性都解析到存在的 PNG（缺圖才回 null）', () => {
        for (const key of ACADEMY_STAT_KEYS) {
            const p = academyIconResourcePath('stat', key);
            assert.isTrue(p !== null, `五維 ${key} 沒有圖示路徑`);
            assert.isTrue(fs.existsSync(path.join(ROOT, 'assets', 'resources', `${p!.replace(/\/spriteFrame$/, '')}.png`)), `五維 ${key} 圖示檔缺`);
        }
        assert.equals(null, academyIconResourcePath('stat', 'not-a-stat'));
    });

    suite.test('群組列表與對照表結構一致', () => {
        const groups: AcademyIconGroup[] = ['stat', 'training', 'mood', 'outing'];
        assert.equals(groups.length, ACADEMY_ICON_GROUPS.length);
        for (const g of groups) {
            assert.isTrue(typeof ACADEMY_ICON_MAP[g] === 'object');
        }
    });

    return suite;
}
