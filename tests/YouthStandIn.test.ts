/**
 * YouthStandIn.test.ts — 少年寫名字的暫代像（issue 5478）守門
 *
 * 鎖住：亮相框與冒泡小頭共用 ui/core/YouthStandIn.ts；名字走武將名單（不寫死、不新增翻譯鍵）；
 * 每次掛上前先清掉舊節點（不重複）；提供釋放（destroy）；暫代像路徑不走成年立繪。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..', 'assets', 'scripts');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

export function createYouthStandInSuite(): TestSuite {
    const suite = new TestSuite('YouthStandIn (少年寫名字暫代像 issue 5478)');

    suite.test('模組存在且匯出掛載／清除／亮相框三個入口', () => {
        const src = read('ui/core/YouthStandIn.ts');
        assert.isTrue(src.includes('export function mountYouthStandIn'), 'mountYouthStandIn');
        assert.isTrue(src.includes('export function clearYouthStandIn'), 'clearYouthStandIn');
        assert.isTrue(src.includes('export async function mountYouthShowcaseArt'), 'mountYouthShowcaseArt');
    });

    suite.test('名字走既有武將名單，不寫死六位名字、不新增翻譯鍵', () => {
        const src = read('ui/core/YouthStandIn.ts');
        assert.isTrue(src.includes('services().session.roster'), '應走 roster 名字');
        assert.isTrue(src.includes("'data/generals'"), 'roster 沒有時退到名將資料（開場六位常態）');
        assert.isFalse(/\?\?\s*id\b/.test(src), '不可把內部 id 當名字退回（?? id）');
        for (const name of ['趙雲', '黃月英', '郭嘉', '蔡琰', '魯肅', '孫尚香']) {
            assert.isFalse(src.includes(name), `模組不可寫死名字：${name}`);
        }
        assert.isFalse(src.includes('i18n.t('), '不新增翻譯鍵呼叫');
    });

    suite.test('亮相框與小頭都接受呼叫端給的名字（轉交用 entry.name）', () => {
        const src = read('ui/core/YouthStandIn.ts');
        assert.isTrue(src.includes('mountYouthShowcaseArt(holder: Node, id: string, name: string)'), '亮相框要收呼叫端名字');
    });

    suite.test('絕不退回成年立繪：模組不呼叫成年取圖', () => {
        const src = read('ui/core/YouthStandIn.ts');
        for (const banned of ['borrowGeneralPortrait', 'borrowGeneralBust', 'borrowGeneralAvatar', 'borrowAvatarTalkHead']) {
            assert.isFalse(src.includes(banned), `禁用：${banned}`);
        }
    });

    suite.test('不再用 unknown_avatar 剪影（模組與少年取圖模組都不含）', () => {
        assert.isFalse(read('ui/core/YouthStandIn.ts').includes('unknown_avatar'));
        assert.isFalse(read('ui/core/YouthPortraitLoader.ts').includes('unknown_avatar'));
        assert.isFalse(read('core/systems/YouthPortraitArt.ts').includes('unknown_avatar'));
    });

    suite.test('少年取圖的歸還走 GeneralArt.release（借：loadExactArt），不直接呼叫資源層釋放', () => {
        const src = read('ui/core/YouthPortraitLoader.ts');
        assert.isTrue(src.includes('release: (loaded) => GeneralArt.release('), '借出的圖要經 GeneralArt.release 還');
        assert.isTrue(src.includes('loadExactArt(id, kind)'), '借圖只走 loadExactArt');
        assert.isFalse(/\.\s*releaseAsset\s*\??\.?\s*\(/.test(src), '不可直接呼叫 releaseAsset');
    });

    suite.test('不重複：掛上前先移除同名舊節點；釋放時 destroy', () => {
        const src = read('ui/core/YouthStandIn.ts');
        assert.isTrue(src.includes('getChildByName(YOUTH_STANDIN_NODE)'), '掛上前要找舊節點');
        assert.isTrue(src.includes('.destroy()'), '釋放要 destroy');
        assert.isTrue(src.includes('removeChild') || src.includes('.parent = null') || src.includes('.destroy()'), '節點要從父層拿掉');
    });

    suite.test('冒泡頭：帶 youth 旗標、取不到圖時改掛寫名字暫代像；泡泡不留全域判定', () => {
        const src = read('ui/core/AvatarTalkBubble.ts');
        assert.isTrue(src.includes('mountYouthStandIn'), '泡泡小頭要掛暫代像');
        assert.isTrue(src.includes('resolveYouthName'), '泡泡暫代像要用武將名');
        assert.isFalse(src.includes('isFirstYearReworkOn') || src.includes('isOpeningYouth'), '不可全域判定');
    });

    return suite;
}
