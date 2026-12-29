/**
 * LifeShopInnSettled — 客棧排房：配對成功的綠格內多一行「已安頓」（只有 match 玩法）
 * 來源：LifeShopGamePanel.tapMatch；新鍵 life.shop_game.inn.settled，走 i18n-requests 申請檔（主翻譯檔不動），程式備援字「已安頓」。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const PANEL = 'assets/scripts/ui/life/cocos/LifeShopGamePanel.ts';
const KEY = 'life.shop_game.inn.settled';
const REQ = 'i18n-requests/1229-inn-settled.json';
const TR = 'i18n-requests/1229-inn-settled.translations.json';
const ALLOWED = ['key', 'zhTW', 'screen', 'maxWidth', 'note'];

/** 取出 class 內某個 private 方法的本體（到下一個 private 方法為止） */
function methodBody(src: string, name: string, nextName: string): string {
    const a = src.indexOf(`private ${name}(`);
    const b = src.indexOf(`private ${nextName}(`, a + 1);
    assert.isTrue(a >= 0 && b > a, `找不到 ${name} 本體`);
    return src.slice(a, b);
}

export function createLifeShopInnSettledSuite(): TestSuite {
    const suite = new TestSuite('LifeShopInnSettled（客棧排房配對成功多一行「已安頓」）');

    suite.test('面板：新鍵只在 tapMatch 配對成功分支用，且用 tf 帶繁中備用字', () => {
        const src = read(PANEL);
        const body = methodBody(src, 'tapMatch', 'tapReorder');
        assert.isTrue(body.indexOf(`this.tf('${KEY}', '已安頓')`) >= 0, 'tapMatch 應以 tf(KEY, "已安頓") 取字');
        assert.equals(1, src.split(KEY).length - 1, '新鍵只能出現一次（配對成功處）');
        assert.isTrue(body.indexOf('C_TILE_DONE') >= 0, '配對成功仍把格子變綠');
    });

    suite.test('面板：配對成功的格子是三行（房名／特徵／已安頓），未配對的格子不變', () => {
        const body = methodBody(read(PANEL), 'tapMatch', 'tapReorder');
        const ok = body.slice(body.indexOf('if (innHas(room, need))'), body.indexOf('this.matchWrong++'));
        assert.isTrue(ok.indexOf('this.tileLbs[i].string') >= 0, '配對成功要改寫該格文字');
        assert.isTrue(/room\.name[\s\S]*\n[\s\S]*tf\(/.test(ok) || ok.indexOf(`\${this.tf('${KEY}'`) >= 0, '三行內容含已安頓');
    });

    suite.test('申請檔：只用 key,zhTW,screen,maxWidth,note；zhTW 為已安頓；screen 為 life', () => {
        const j = JSON.parse(read(REQ)) as { requests: Array<Record<string, unknown>> };
        assert.equals(1, j.requests.length, '只有一筆新鍵');
        const r = j.requests[0];
        assert.equals(KEY, r.key, 'key');
        assert.equals('已安頓', r.zhTW, 'zhTW');
        assert.equals('life', r.screen, 'screen');
        assert.isTrue(typeof r.maxWidth === 'number' && (r.maxWidth as number) >= 3, 'maxWidth');
        for (const f of Object.keys(r)) assert.isTrue(ALLOWED.indexOf(f) >= 0, `欄位 ${f} 不准出現`);
    });

    suite.test('譯檔：zh-CN／en／ja 各一句非空譯文，且不是中文原文', () => {
        const t = JSON.parse(read(TR)) as { translations: Record<string, Record<string, string>> };
        for (const lang of ['zh-CN', 'en', 'ja']) {
            const s = t.translations[lang]?.[KEY];
            assert.isTrue(typeof s === 'string' && s.length > 0, `${lang} 要有譯文`);
            assert.isTrue(s !== '已安頓', `${lang} 不可是中文原文`);
        }
        assert.equals(undefined, t.translations['zh-TW'], 'zh-TW 走申請檔 zhTW，不在譯檔');
    });

    suite.test('版面：客棧 6 格（3 欄 2 列）在 1920×1080 設計解析度下，三行 34px 不出格、字級不縮', () => {
        // 面板：卡片 0.6×0.8 → 區域 0.88 寬、0.46 高；格子 fw=1/3-0.03、fh=1/2-0.03
        const cardW = 0.6 * 1920, cardH = 0.8 * 1080;
        const areaW = 0.88 * cardW, areaH = 0.46 * cardH;
        const tileW = (1 / 3 - 0.03) * areaW, tileH = (1 / 2 - 0.03) * areaH;
        const fs = 34; // PHONE_MIN_FONT
        const lh = Math.round(fs * 1.2);
        assert.isTrue(3 * lh <= tileH, `三行高 ${3 * lh} 應 ≤ 格高 ${tileH.toFixed(1)}`);
        const rooms = (JSON.parse(read('assets/resources/data/life-shop-games.json')) as { shops: Record<string, { rooms?: Array<{ tags: string[] }> }> }).shops.mkt_inn.rooms ?? [];
        const maxTags = Math.max(...rooms.map((r) => r.tags.length));
        // 最長行：特徵串（每個字約一個 fs，「・」也算一字）；四語「Settled」約 0.6 fs × 7
        const tagLine = maxTags * 2 * fs + (maxTags - 1) * fs;
        assert.isTrue(tagLine <= tileW, `最多 ${maxTags} 個特徵的一行 ${tagLine} 應 ≤ 格寬 ${tileW.toFixed(1)}`);
        assert.isTrue(0.6 * 7 * fs <= tileW, '英文「Settled」一行應塞得進格寬');
    });

    return suite;
}
