/**
 * LifeVenueSpotPopup.test.ts — 店內「這裡能做什麼」彈窗（源碼掃描）
 * 鎖住：彈窗有右上關閉鈕（走既有 close）；三顆項目鈕的字放大到可讀字級（不靠 kit 預設 14）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const SCENE = path.resolve(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts');

function openSpotListBody(): string {
    const src = fs.readFileSync(SCENE, 'utf8');
    const start = src.indexOf('private openSpotList(): void {');
    const end = src.indexOf('private hideSpotList(): void {', start);
    assert.isTrue(start >= 0 && end > start);
    return src.slice(start, end);
}

export function createLifeVenueSpotPopupSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSpotPopup (這裡能做什麼彈窗)');

    suite.test('彈窗有右上關閉鈕，走既有 close', () => {
        const body = openSpotListBody();
        assert.isTrue(body.includes("id: 'life.venue_spot.close'"));
        assert.isTrue(body.includes("zhTW: '關閉'") || body.includes("key: 'ui.close'"));
    });

    suite.test('項目鈕字放大：Caption 字級不靠 kit 預設', () => {
        const body = openSpotListBody();
        assert.isTrue(body.includes("getChildByName('Caption')"));
        assert.isTrue(body.includes('currentScreenCssScale()'));
    });

    suite.test('信箱鈕字放大：place 與 update 後都重套字級', () => {
        const src = fs.readFileSync(SCENE, 'utf8');
        const m = src.indexOf('private syncMailEntry(): void {');
        const r = src.indexOf('private refreshMailEntry(): void {');
        assert.isTrue(m >= 0 && r >= 0);
        assert.isTrue(src.slice(m, src.indexOf('private ', m + 10)).includes('this.readableButtonCaption(this.mailUi)'));
        assert.isTrue(src.slice(r, src.indexOf('private mailView', r)).includes('this.readableButtonCaption(this.mailUi)'));
    });

    return suite;
}
