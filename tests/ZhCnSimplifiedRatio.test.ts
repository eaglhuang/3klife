/**
 * ZhCnSimplifiedRatio.test.ts — 簡體語系不得整段照抄繁體（headless）
 *
 * 鎖住：zh-CN 與 zh-TW 值完全相同、且含繁體專用字的條目比例必須低於門檻。
 * 純數字、符號、英文與無繁體字的專名不計入（它們本來就與繁體相同）。
 * 主檔與 i18n/parts 分檔都檢查。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

/** 只列「繁體專用」字形（簡體有對應不同字形）；與 LifeI18nConsistency 同源 */
const TRAD_ONLY = '們這個說會國對後時經還點與開關東車學員響應處發實體當總態變來為書機場門體頭專業過畫話語麼裡長題銀將軍寶貝財錢買賣賞慶藝號攤鋪賬飛戲舊歲傳條錄釋寫聽幾氣簡聲隊陣離雙種線嗎罰辦嚴認臺幹聯項寬務劍讓鬥衛豐獲壓養幫亂讀邊鄉錯鍋錦鎮鐵陰際隨雜難靈顯驚龍劉趙備關張';
const CJK = /[一-鿿]/;
/** 門檻：相同且含繁體字的條目占全部中文條目的比例 */
const THRESHOLD = 0.01;

function readJson(file: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function collectPairs(twFile: string, cnFile: string): { cjk: number; leaked: string[] } {
    const tw = readJson(twFile);
    const cn = readJson(cnFile);
    let cjk = 0;
    const leaked: string[] = [];
    for (const key of Object.keys(tw)) {
        if (key.startsWith('_comment')) continue;
        const value = tw[key];
        if (typeof value !== 'string' || !CJK.test(value)) continue;
        cjk++;
        if (cn[key] === value && [...value].some((ch) => TRAD_ONLY.includes(ch))) {
            leaked.push(`${key}=${value}`);
        }
    }
    return { cjk, leaked };
}

export function createZhCnSimplifiedRatioSuite(): TestSuite {
    const suite = new TestSuite('ZhCnSimplifiedRatio (簡體語系不照抄繁體)');
    const i18n = path.join(process.cwd(), 'assets/resources/i18n');

    suite.test('zh-CN 主檔：與繁體相同且含繁體字的比例低於門檻', () => {
        const { cjk, leaked } = collectPairs(path.join(i18n, 'zh-TW.json'), path.join(i18n, 'zh-CN.json'));
        assert.isTrue(cjk > 0, '應有中文條目');
        const ratio = leaked.length / cjk;
        assert.isTrue(ratio < THRESHOLD, `繁體照抄比例 ${(ratio * 100).toFixed(2)}% 超過門檻：${leaked.slice(0, 5).join(', ')}`);
    });

    suite.test('zh-CN 分檔 parts：與繁體相同且含繁體字的比例低於門檻', () => {
        const parts = path.join(i18n, 'parts');
        let cjk = 0;
        const leaked: string[] = [];
        for (const file of fs.readdirSync(parts).filter((f) => f.endsWith('.zh-CN.json'))) {
            const result = collectPairs(
                path.join(parts, file.replace('.zh-CN.json', '.zh-TW.json')),
                path.join(parts, file),
            );
            cjk += result.cjk;
            leaked.push(...result.leaked.map((line) => `${file}:${line}`));
        }
        if (cjk === 0) return;
        const ratio = leaked.length / cjk;
        assert.isTrue(ratio < THRESHOLD, `分檔繁體照抄比例 ${(ratio * 100).toFixed(2)}% 超過門檻：${leaked.slice(0, 5).join(', ')}`);
    });

    return suite;
}
