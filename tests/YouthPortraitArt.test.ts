/**
 * YouthPortraitArt.test.ts — 開場「六位少年」頁不可用成年立繪（issue 5478，方案甲）headless 測試
 *
 * 鎖住：六位各自的圖路徑鏈都不含成年立繪（_portrait／_avatar／bust／battle／cropped）；
 * 載入全部失敗時仍落在非成年的暫代像或 null，絕不回成年圖；選到的 Q 版檔真的存在；
 * 框比例以 contain 計算，寬高比不變、不超框、置中；蔡琰 Q 版全身裁臉。
 */
import { existsSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { generalArtCandidates } from '../assets/scripts/core/systems/GeneralArtPaths';
import {
    YOUTH_PORTRAIT_IDS,
    isAdultArtPath,
    isYouthId,
    resolveYouthPortraitPath,
    youthPortraitChain,
    youthFaceCrop,
    fitContainToFrame,
    borrowYouthArt,
    youthStandInFontPx,
    youthNameFrom,
    type YouthArtSource,
} from '../assets/scripts/core/systems/YouthPortraitArt';

const RESOURCES = join(__dirname, '..', 'assets', 'resources');
const onDisk = (path: string): boolean => existsSync(join(RESOURCES, `${path}.png`));
const noneLoads = (): boolean => false;
const mustPath = (path: string | null, id: string): string => {
    if (path === null) throw new Error(`${id} 沒有圖路徑鏈`);
    return path;
};

const STAND_IN_M = 'sprites/ui_avatars/unknown_avatar_m';
const youthChainsAll = (): string[] => YOUTH_PORTRAIT_IDS.flatMap((id) => [...youthPortraitChain(id)]);

/** 假的資源管理器：只有 loadable 裡的路徑載得到；frame 就是 `frame:路徑` 字串 */
function fakeSource(loadable: readonly string[], released: string[] = []): YouthArtSource<string> {
    return {
        load: async (id, kind) => {
            const path = generalArtCandidates(id, kind)[0];
            return loadable.includes(path) ? { frame: `frame:${path}`, path } : null;
        },
        release: (loaded) => { released.push(loaded.path); },
        face: (frame, path) => `face:${path}:${frame}`,
    };
}
const ADULT_SAMPLES = [
    'sprites/generals/zhao_yun_portrait', 'sprites/generals/avatars/zhao_yun_avatar',
    'sprites/ui_avatars/cropped/zhao_yun_avatar', 'sprites/generals/bust/zhao_yun_bust',
    'sprites/generals/zhao_yun_battle',
];

export function createYouthPortraitArtSuite(): TestSuite {
    const suite = new TestSuite('YouthPortraitArt (六位少年 Q 版頭像 issue 5478)');

    suite.test('六位少年都在名單內，順序與 first-year-flow youthIds 相同', () => {
        assert.equals(6, YOUTH_PORTRAIT_IDS.length);
        assert.equals('zhao-yun', YOUTH_PORTRAIT_IDS[0]);
        assert.equals('sun-shang-xiang', YOUTH_PORTRAIT_IDS[5]);
    });

    suite.test('isYouthId：六位為真，成年武將為假', () => {
        for (const id of YOUTH_PORTRAIT_IDS) assert.isTrue(isYouthId(id), id);
        assert.isFalse(isYouthId('cao-cao'));
        assert.isFalse(isYouthId(''));
    });

    suite.test('每位的圖路徑鏈都不含成年立繪（含退路）', () => {
        for (const id of YOUTH_PORTRAIT_IDS) {
            for (const path of youthPortraitChain(id)) {
                assert.isFalse(isAdultArtPath(path), `${id} 的路徑鏈含成年圖：${path}`);
            }
        }
    });

    suite.test('六位逐一：有圖時取到的是 Q 版（非成年），全部載入失敗時取到非成年暫代像', () => {
        for (const id of YOUTH_PORTRAIT_IDS) {
            const loaded = resolveYouthPortraitPath(id, onDisk);
            if (loaded === null) { assert.equals(0, youthPortraitChain(id).length, `${id} 有鏈卻回 null`); continue; }
            assert.isFalse(isAdultArtPath(loaded), `${id} 正常載入取到成年圖：${loaded}`);
            assert.equals(null, resolveYouthPortraitPath(id, noneLoads), `${id} 全部載不到應回 null（改畫寫名字的暫代像）`);
        }
    });

    suite.test('暫代像不再用 unknown_avatar 剪影：六位的路徑鏈都不含 unknown_avatar', () => {
        for (const id of YOUTH_PORTRAIT_IDS) {
            for (const path of youthPortraitChain(id)) {
                assert.isFalse(path.includes('unknown_avatar'), `${id} 仍用剪影：${path}`);
            }
        }
    });

    suite.test('郭嘉、魯肅、孫尚香沒有可用 Q 版：路徑鏈為空，直接畫寫名字的暫代像', () => {
        for (const id of ['guo-jia', 'lu-su', 'sun-shang-xiang']) {
            assert.equals(0, youthPortraitChain(id).length, id);
            assert.equals(null, resolveYouthPortraitPath(id, onDisk), id);
        }
    });

    suite.test('寫名字暫代像的字級：長名字在小頭框裡縮得下，短名字不縮', () => {
        const long = youthStandInFontPx('一二三四五六七八九十一二三四五六七八', 44, 20);
        assert.isTrue(long < 20, `長名字應縮字：${long}`);
        assert.isTrue(long >= 1, `字級不可為 0：${long}`);
        assert.equals(20, youthStandInFontPx('孫尚香', 280, 20));
    });

    suite.test('選到的 Q 版或暫代檔案都實際存在於 resources', () => {
        for (const id of YOUTH_PORTRAIT_IDS) {
            const path = resolveYouthPortraitPath(id, onDisk);
            if (path === null) continue;
            assert.isTrue(onDisk(path), `${id} 的圖檔不存在：${path}`);
        }
    });

    suite.test('路徑判定：成年立繪／頭像／半身像都要擋下，Q 版與暫代像放行', () => {
        assert.isTrue(isAdultArtPath('sprites/generals/zhao_yun_portrait'));
        assert.isTrue(isAdultArtPath('sprites/generals/avatars/guo_jia_avatar'));
        assert.isTrue(isAdultArtPath('sprites/ui_avatars/cropped/guo_jia_avatar'));
        assert.isTrue(isAdultArtPath('sprites/generals/bust/guo_jia_bust'));
        assert.isFalse(isAdultArtPath('sprites/generals/qhead/zhao_yun_qhead'));
        assert.isFalse(isAdultArtPath('sprites/generals/chibi/cai_yan_chibi'));
    });

    suite.test('魯肅的 Q 版（鬍鬚、年長相）不用，改寫名字的暫代像', () => {
        const chain = youthPortraitChain('lu-su');
        assert.isFalse(chain.includes('sprites/generals/qhead/lu_su_qhead'));
        assert.equals(null, resolveYouthPortraitPath('lu-su', onDisk));
    });

    suite.test('框比例（直屏 280×380）：Q 版 512×512 等比縮放，寬高比不變、不超框、置中（中心原點 0,0）', () => {
        const p = fitContainToFrame(512, 512, 280, 380);
        assert.equals(280, p.width);
        assert.equals(280, p.height);
        assert.equals(0, p.x);
        assert.equals(0, p.y);
    });

    suite.test('框比例（直屏 280×380）：cai-yan 全身 Q 版 283×512 等比縮放，寬高比不變、不超框', () => {
        const p = fitContainToFrame(283, 512, 280, 380);
        assert.equals(380, Math.round(p.height));
        assert.inRange(Math.abs(p.width / p.height - 283 / 512), 0, 0.001);
        assert.isTrue(p.width <= 280 + 1e-9);
    });

    suite.test('蔡琰全身 Q 版裁臉：正方形、置頂、水平置中，不超出原圖', () => {
        const crop = youthFaceCrop('sprites/generals/chibi/cai_yan_chibi', 283, 512);
        assert.isTrue(crop !== null);
        if (!crop) return;
        assert.equals(crop.size, Math.min(283, Math.round(512 * 0.48)));
        assert.equals(0, crop.y);
        assert.isTrue(crop.x >= 0 && crop.x + crop.size <= 283);
        assert.isTrue(youthFaceCrop('sprites/generals/qhead/zhao_yun_qhead', 512, 512) === null);
    });

    suite.test('borrowYouthArt：趙雲 qhead 載得到就用 qhead，釋放時還同一路徑', async () => {
        const released: string[] = [];
        const art = await borrowYouthArt('zhao-yun', fakeSource(['sprites/generals/qhead/zhao_yun_qhead'], released));
        assert.isTrue(art !== null);
        if (!art) return;
        assert.equals('frame:sprites/generals/qhead/zhao_yun_qhead', art.frame);
        art.release();
        assert.equals('sprites/generals/qhead/zhao_yun_qhead', released[0]);
    });

    suite.test('borrowYouthArt：蔡琰 chibi 載得到就裁臉（不回整張全身）', async () => {
        const art = await borrowYouthArt('cai-yan', fakeSource(['sprites/generals/chibi/cai_yan_chibi']));
        assert.isTrue(art !== null);
        if (!art) return;
        assert.equals('face:sprites/generals/chibi/cai_yan_chibi:frame:sprites/generals/chibi/cai_yan_chibi', art.frame);
    });

    suite.test('borrowYouthArt：Q 版載不到 → null（呼叫端畫名字暫代像，絕不取成年圖）', async () => {
        const none = await borrowYouthArt('zhao-yun', fakeSource([]));
        assert.isTrue(none === null);
        const adultOnly = await borrowYouthArt('zhao-yun', fakeSource([...ADULT_SAMPLES]));
        assert.isTrue(adultOnly === null);
        const unknownId = await borrowYouthArt('cao-cao', fakeSource(['sprites/generals/qhead/zhao_yun_qhead']));
        assert.isTrue(unknownId === null);
    });

    suite.test('borrowYouthArt：就算成年圖全部載得到，六位也絕不取到成年圖', async () => {
        const everything = [...ADULT_SAMPLES, ...ADULT_SAMPLES.map((p) => p.replace('zhao_yun', 'guo_jia')), ...youthChainsAll()];
        for (const id of YOUTH_PORTRAIT_IDS) {
            const art = await borrowYouthArt(id, fakeSource(everything));
            if (youthPortraitChain(id).length === 0) { assert.isTrue(art === null, id); continue; }
            assert.isTrue(art !== null, `${id} 應取到圖`);
            if (art) assert.isFalse(isAdultArtPath(art.path), `${id} 取到成年圖：${art.path}`);
        }
    });

    suite.test('borrowYouthArt：魯肅 qhead 就算載得到也不用，回 null 改畫名字暫代像', async () => {
        const art = await borrowYouthArt('lu-su', fakeSource(['sprites/generals/qhead/lu_su_qhead']));
        assert.isTrue(art === null);
    });

    suite.test('名字來源：roster 沒有該人（開場六位常態）→ 退到名將資料；都沒有 → 空字串，絕不回 id', () => {
        const data = [{ id: 'lu-su', name: '魯肅' }];
        assert.equals('魯肅', youthNameFrom('lu-su', [], data), 'roster 空時用名將資料');
        assert.equals('魯肅', youthNameFrom('lu-su', [{ id: 'other', name: '他' }], data), 'roster 沒有該人時用名將資料');
        assert.equals('', youthNameFrom('lu-su', [], []), '都沒有就空字串');
        assert.equals('', youthNameFrom('lu-su'), '沒有來源也不回 id');
        assert.isTrue(youthNameFrom('sun-shang-xiang') !== 'sun-shang-xiang', '不可把內部 id 當名字');
        assert.equals('趙雲', youthNameFrom('zhao-yun', [{ id: 'zhao-yun', name: '趙雲' }], [{ id: 'zhao-yun', name: '別名' }]), 'roster 優先');
    });

    return suite;
}
