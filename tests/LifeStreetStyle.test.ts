/** LifeStreetStyle — 大街第二層版面的開關與尺寸 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { bigHeadSize, bigHeadTagPx, cssUnit, STREET_DOOR_H, lifeStreetStyle, LONG_STREET_ROAD, longStreetFeetBand, longStreetFit, longStreetWorldWidth, loadLongStreetArt, longStreetArtPaths } from '../assets/scripts/ui/life/LifeStreetStyle';
import { landscapeHeadBand, landscapeSpreadBounds, spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { spreadLandscapeFigures } from '../assets/scripts/ui/life/LifeStreetSpread';

export function createLifeStreetStyleSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetStyle / 大街第二層版面');

    suite.test('預設新版', () => assert.isTrue(lifeStreetStyle.bigHead));

    suite.test('直 412、橫 892 都鋪滿且看得到整條長街', () => {
        for (const [w, h] of [[412, 892], [892, 412]]) {
            const ww = longStreetWorldWidth(w, h);
            const fit = longStreetFit(ww, h);
            assert.isTrue(ww >= w);
            assert.isTrue(2048 * fit.k >= ww - 0.01);
            assert.isTrue(768 * fit.k >= h - 0.01);
        }
    });

    suite.test('大頭固定為店門高、不隨前後位置變；390×844 與 844×390 名牌 12px、橫拿不壓底部鈕', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            assert.isTrue(Math.abs(bigHeadSize(h) - (h * STREET_DOOR_H) / 768) < 1e-9);
            const band = w > h ? landscapeHeadBand(h) : longStreetFeetBand(longStreetWorldWidth(w, h), h, bigHeadTagPx(w, h), true);
            const spots = spreadPortraitHeads(['a', 'b'], w, h, longStreetWorldWidth(w, h), band);
            assert.isTrue(spots.a.y !== spots.b.y, '兩人不同 y');
            assert.equals(1, cssUnit(w, h));
        }
        const bottom = landscapeHeadBand(390).bottom - bigHeadTagPx(844, 390);
        assert.isTrue(bottom > landscapeSpreadBounds(844, 390).button.y + landscapeSpreadBounds(844, 390).button.h);
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('return this.isBigHeadStreet() ? bigHeadSize(this.h) : streetFigureHeight(') >= 0);
    });

    suite.test('場景接線：舊版走格圖與全身圖只在開關關掉時使用', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('this.isBigHeadStreet() ? null : this.walkSheetOf(a.id)') >= 0);
        assert.isTrue(src.indexOf('return !!this.opts.visit && lifeStreetStyle.bigHead;') >= 0);
    });

    suite.test('腳站帶：在路面裡（名牌留在石板路上），上緣不到下排店門口線之上', () => {
        for (const [w, h] of [[412, 892], [892, 412]]) {
            const ww = longStreetWorldWidth(w, h);
            const fit = longStreetFit(ww, h);
            const tag = bigHeadTagPx(w, h);
            const band = longStreetFeetBand(ww, h, tag);
            const roadBottom = fit.y + LONG_STREET_ROAD.bottom * fit.k;
            const roadTop = fit.y + LONG_STREET_ROAD.top * fit.k;
            assert.isTrue(band.bottom <= band.top);
            assert.isTrue(band.top <= roadTop + 0.01);
            assert.isTrue(band.bottom >= Math.min(roadBottom + tag, roadTop) - 0.01);
            assert.isTrue(band.bottom >= roadBottom - 0.01);
        }
    });

    suite.test('站位：大頭版面的每位腳都落在腳站帶內，不站進下排店面', () => {
        for (const [w, h] of [[892, 412], [412, 892]]) {
            const ww = longStreetWorldWidth(w, h);
            const band = longStreetFeetBand(ww, h, bigHeadTagPx(w, h));
            const spots = spreadLandscapeFigures(['a', 'b', 'c', 'd'], w, h, band);
            const ids = Object.keys(spots);
            assert.isTrue(ids.length === 4);
            for (const id of ids) {
                const sp = spots[id];
                assert.isTrue(sp.y >= band.bottom - 0.01 && sp.y <= band.top + 0.01);
                assert.isTrue(sp.yard.y >= band.bottom - 0.01 && sp.yard.y + sp.yard.h <= band.top + 0.01);
            }
        }
    });

    suite.test('長街底圖各季路徑', () => {
        const art: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/life-market-street.json'), 'utf8')).art;
        assert.equals(art.join(), longStreetArtPaths(art, 'spring').join());
        for (const s of ['summer', 'autumn', 'winter']) {
            assert.equals(`life/mkt/mkt_L1_left_${s},life/mkt/mkt_L1_right_${s}`, longStreetArtPaths(art, s).join());
        }
    });

    suite.test('長街底圖缺圖整組退回春天', () => {
        const spring = ['a_seamfix', 'b_seamfix'];
        const released: string[] = [];
        const run = (season: string, missing: string[]): string => {
            let out = '';
            loadLongStreetArt<string>(spring, season, (p, done) => done(missing.indexOf(p) >= 0 ? null : p), (a) => released.push(a), (r) => { out = r.join(); });
            return out;
        };
        assert.equals('a_autumn,b_autumn', run('autumn', []));
        assert.equals('a_seamfix,b_seamfix', run('winter', ['b_winter']));
        assert.equals('a_winter', released.join());
        assert.equals('a_seamfix,b_seamfix', run('summer', ['a_summer', 'b_summer']));
    });

    return suite;
}
