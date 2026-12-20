/**
 * LifeUxPageShow — 生活圈場景裡每個 UxPage 建立後都要 show()（UxPage 預設 active=false，只 render 不會出現）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const SRC = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts');

function count(text: string, needle: string): number {
    return text.split(needle).length - 1;
}

export function createLifeUxPageShowSuite(): TestSuite {
    const suite = new TestSuite('LifeUxPageShow（店面與小窗必須 show）');

    suite.test('每個 new UxPage 都有對應的 page.show()', () => {
        const text = fs.readFileSync(SRC, 'utf8');
        const pages = count(text, 'new UxPage(');
        const shows = count(text, 'page.show();');
        assert.isTrue(pages > 0);
        assert.isTrue(shows >= pages, `UxPage ${pages} 個，但 page.show() 只有 ${shows} 處`);
    });

    suite.test('StreetChat 與 WeddingGuest 在 render 前 show', () => {
        const text = fs.readFileSync(SRC, 'utf8');
        assert.isTrue(text.includes('this.streetChat = page;\n        page.show();\n        page.render();'));
        assert.isTrue(text.includes('this.weddingGuest = page;\n        page.show();\n        page.render();'));
    });

    return suite;
}
