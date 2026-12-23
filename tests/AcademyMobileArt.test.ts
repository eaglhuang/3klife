/**
 * AcademyMobileArt 單元測試：學府手機版圖片路徑表（純函式）。
 * 1. 五種能力（str/int/lea/pol/cha）的場景與課程圖示，第一順位檔案實際存在
 * 2. 學員大立繪、Q 頭、未知頭像備援的候選中至少一個存在
 * 3. 學員路徑不含 allure（性感立繪路徑不得混入學員）
 * 4. Q 版全身清單與 sprites/generals/chibi 目錄一一對應；沒有檔的武將回空陣列
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    AcademyMobileStat,
    CHIBI_GENERAL_IDS,
    chibiOf,
    courseIconOf,
    headOf,
    sceneOf,
    studentHeroOf,
} from '../assets/scripts/ui/coreux/AcademyMobileArt';

const RESOURCES_DIR = path.resolve(__dirname, '..', 'assets', 'resources');
const STATS: AcademyMobileStat[] = ['str', 'int', 'lea', 'pol', 'cha'];
const SAMPLE_IDS = ['cao-cao', 'da-qiao', 'zhang-fei', 'child_1', 'unknown-person'];

/** resources 相對路徑 → 磁碟上的 png 路徑（去掉 /spriteFrame、/texture 後綴） */
function diskFileOf(resPath: string): string {
    const stem = resPath.replace(/\/(spriteFrame|texture)$/, '');
    return path.join(RESOURCES_DIR, `${stem}.png`);
}

function existsRes(resPath: string): boolean {
    return fs.existsSync(diskFileOf(resPath));
}

export function createAcademyMobileArtSuite(): TestSuite {
    const suite = new TestSuite('AcademyMobileArt');

    suite.test('五種能力的場景第一順位存在，且有學府本館備援', () => {
        for (const stat of STATS) {
            const list = sceneOf(stat);
            assert.isTrue(list.length >= 2, `${stat} 場景候選應至少 2 個`);
            assert.isTrue(existsRes(list[0]), `${stat} 場景檔不存在：${list[0]}`);
            assert.equals('life/scenes/edu_academy/spriteFrame', list[list.length - 1], `${stat} 最後備援應為學府本館`);
        }
    });

    suite.test('五種能力的課程圖示至少一個存在（優先學府既有訓練圖示）', () => {
        for (const stat of STATS) {
            const list = courseIconOf(stat);
            assert.isTrue(list.length >= 1, `${stat} 沒有圖示候選`);
            assert.isTrue(list.some(existsRes), `${stat} 圖示候選都不存在`);
            assert.contains(list[0], 'academy_training_', `${stat} 第一順位應為學府訓練圖示`);
        }
    });

    suite.test('學員大立繪候選：每個樣本至少一張存在，且不含 allure', () => {
        for (const id of SAMPLE_IDS) {
            const list = studentHeroOf(id);
            assert.isTrue(list.length >= 1, `${id} 沒有立繪候選`);
            for (const p of list) {
                assert.notContains(p, 'allure', `${id} 學員路徑含 allure：${p}`);
            }
        }
        const real = studentHeroOf('cao-cao');
        assert.isTrue(real.some(existsRes), '曹操立繪候選都不存在');
    });

    suite.test('Q 頭候選：樣本武將至少一張存在；未知頭像備援依性別檔案存在', () => {
        assert.isTrue(headOf('cao-cao').some(existsRes), '曹操 Q 頭候選都不存在');
        assert.isTrue(headOf('unknown-person', '女').some(existsRes), '未知女頭像備援不存在');
        assert.isTrue(headOf('unknown-person', null).some(existsRes), '未知男頭像備援不存在');
        assert.contains(headOf('unknown-person', '女').join('|'), 'unknown_avatar_f', '女性備援應用 f 版');
    });

    suite.test('Q 版全身清單與 chibi 目錄一一對應', () => {
        const dir = path.join(RESOURCES_DIR, 'sprites', 'generals', 'chibi');
        const onDisk = fs.readdirSync(dir)
            .filter((f) => f.endsWith('_chibi.png'))
            .map((f) => f.replace(/_chibi\.png$/, ''))
            .filter((stem) => stem !== 'generic')
            .sort();
        const listed = CHIBI_GENERAL_IDS.map((id) => id.replace(/-/g, '_')).sort();
        assert.equals(onDisk.length, listed.length, `清單數量與目錄不符（目錄 ${onDisk.length} / 清單 ${listed.length}）`);
        assert.equals(onDisk.join(','), listed.join(','), 'Q 版清單與目錄內容不一致');
        for (const id of CHIBI_GENERAL_IDS) {
            const list = chibiOf(id);
            assert.equals(1, list.length, `${id} 應有 1 個 Q 版候選`);
            assert.isTrue(existsRes(list[0]), `${id} Q 版檔不存在：${list[0]}`);
        }
    });

    suite.test('沒有 Q 版的人與非武將 id 回空陣列', () => {
        assert.equals(0, chibiOf('generic').length, 'generic 不應有 Q 版路徑');
        assert.equals(0, chibiOf('unknown-person').length, '未知 id 應回空陣列');
        assert.equals(0, chibiOf('child_1').length, '子嗣沒有 Q 版應回空陣列');
    });

    return suite;
}
