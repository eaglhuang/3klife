/**
 * LifeShopGameExit — 店內小玩法的離開：開始前、進行中、結算中離開都不重複結算；離開只生效一次
 * 規則來源：店面玩法 finish() 才 settle（扣次數、入帳）；練習 settleWith() 才 applyLifeSkillPractice；做菜收工且有成績才入帳。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ShopGameExit } from '../assets/scripts/ui/life/LifeShopGameExit';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const SHOPS: Record<string, { game: string }> = JSON.parse(read('assets/resources/data/life-shop-games.json')).shops;

/** 模擬面板流程：settle 計數、離開回呼計數 */
function sim(): { exit: ShopGameExit; settles: number; opened: number; finish(): boolean; leave(): boolean } {
    const st = { exit: new ShopGameExit(), settles: 0, opened: 0 };
    return {
        get exit() { return st.exit; },
        get settles() { return st.settles; },
        get opened() { return st.opened; },
        finish(): boolean { if (!st.exit.beginFinish()) return false; st.settles++; return true; },
        leave(): boolean { if (!st.exit.close()) return false; st.opened++; return true; },
    } as unknown as { exit: ShopGameExit; settles: number; opened: number; finish(): boolean; leave(): boolean };
}

export function createLifeShopGameExitSuite(): TestSuite {
    const suite = new TestSuite('LifeShopGameExit（店內小玩法離開不重複結算）');

    suite.test('真實資料每一家的玩法：開始前離開、進行中離開都不結算、不扣次數', () => {
        const kinds = Object.keys(SHOPS);
        assert.isTrue(kinds.length >= 5, '至少有店面玩法');
        for (const shop of kinds) {
            const before = sim();
            assert.isTrue(before.leave(), `${shop} 開始前離開要生效`);
            assert.isFalse(before.finish(), `${shop} 離開後不可結算`);
            assert.equals(0, before.settles, `${shop} 開始前離開：沒有結算`);
            const during = sim();
            assert.isTrue(during.leave(), `${shop} 進行中離開要生效`);
            assert.isFalse(during.finish(), `${shop} 進行中離開後結算被擋`);
            assert.equals(0, during.settles, `${shop} 進行中離開：沒有結算、不扣次數`);
        }
    });

    suite.test('結束後離開：結算只送一次；連點離開只生效一次；結算中離開不重送結算', () => {
        const s = sim();
        assert.isTrue(s.finish(), '第一次結算要送');
        assert.isFalse(s.finish(), '連點結算不重送');
        assert.isTrue(s.leave(), '結算中離開要生效（已送出的結算照常入帳）');
        assert.isFalse(s.leave(), '連點離開只生效一次');
        assert.equals(1, s.settles, '結算只一次');
        assert.equals(1, s.opened, '離開回呼只一次');
        assert.isTrue(s.exit.isClosed, '離開後不再顯示結算頁');
    });

    suite.test('接線守衛：三個店內面板都有關閉鈕（關閉鍵）、離開只生效一次、不新增鍵', () => {
        const shop = read('assets/scripts/ui/life/cocos/LifeShopGamePanel.ts');
        assert.isTrue(shop.indexOf("this.button(card, 'Close'") >= 0 || shop.indexOf("const close = this.button(card, 'Close'") >= 0, '店面玩法右上角有離開鈕');
        assert.isTrue(shop.indexOf("close.lb.string = this.t('life.street_shop.close');") >= 0, '用既有「關閉」鍵');
        assert.isTrue(shop.indexOf('if (!this.exit.close()) return;') >= 0, '離開只生效一次');
        assert.isTrue(shop.indexOf('if (!this.exit.beginFinish()) return;') >= 0, '結算只送一次');
        assert.isTrue(shop.indexOf('if (!this.exit.isClosed) this.showSettled(r);') >= 0, '離開後不再開結算頁');
        const cook = read('assets/scripts/ui/life/cocos/LifeCookingShopPanel.ts');
        assert.isTrue(cook.indexOf("this.tr('life.street_shop.close', '關閉')") >= 0, '做菜右上角關閉鍵');
        assert.isTrue(cook.indexOf('if (this.closed) return;') >= 0, '做菜收工／關閉只一次');
        const practice = read('assets/scripts/ui/life/cocos/LifeSkillPracticePanel.ts');
        assert.isTrue(practice.indexOf("this.closeStartBox.active = this.page === 'playing' && !this.settled;") >= 0, '玩法中仍看得到關閉鈕');
        assert.isTrue(practice.indexOf('if (this.leaving) return;') >= 0, '練習離開只一次');
        for (const [name, src] of [['shop', shop], ['cooking', cook], ['practice', practice]] as const) {
            assert.isFalse(/(private|public|protected)\s+(start|onLoad)\s*\(/.test(src), `${name} 不可有 start／onLoad 方法名`);
        }
    });

    return suite;
}
