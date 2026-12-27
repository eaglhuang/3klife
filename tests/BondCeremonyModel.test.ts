/** BondCeremonyModel — 儀式演出資料、QA 旗標、直橫版面 */
import { TestSuite, assert } from './TestRunner';
import { ceremonyLayout, ceremonyQaCast, ceremonyQaOptions, ceremonyShots, SWORN5_CEREMONY } from '../assets/scripts/ui/life/BondCeremonyModel';
import type { CeremonyRect } from '../assets/scripts/ui/life/BondCeremonyModel';
import { BOND_CEREMONY_ZH } from '../assets/scripts/ui/life/cocos/BondCeremonyZh';
import requestJson from '../i18n-requests/life-bond-ceremony-1226.json';

const hit = (a: CeremonyRect, b: CeremonyRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createBondCeremonyModelSuite(): TestSuite {
    const suite = new TestSuite('BondCeremonyModel');

    suite.test('第 5 階 15 秒內，每個鍵都有中文與申請', () => {
        assert.isTrue(SWORN5_CEREMONY.shots.reduce((n, s) => n + s.sec, 0) <= 15);
        const keys = (requestJson as { requests: { key: string; zhTW: string }[] }).requests;
        for (const r of keys) assert.equals(BOND_CEREMONY_ZH[r.key], r.zhTW);
        for (const s of SWORN5_CEREMONY.shots) assert.isTrue(!!BOND_CEREMONY_ZH[s.captionKey]);
        assert.isTrue(!!BOND_CEREMONY_ZH[SWORN5_CEREMONY.keepsakeKey]);
    });

    suite.test('只有帶旗標才預覽', () => {
        assert.equals(ceremonyQaCast(''), null);
        assert.equals(ceremonyQaCast('?bondCeremonyQa=0'), null);
        assert.equals(ceremonyQaCast('?a=1&bondCeremonyQa=1')!.length, 3);
        assert.equals(ceremonyQaCast('?bondCeremonyQa=2')!.length, 2);
    });

    suite.test('結義重播仍完整版，其他看過只演最後一鏡；QA 可停指定鏡', () => {
        assert.equals(SWORN5_CEREMONY.shots.length, ceremonyShots(SWORN5_CEREMONY, false).length);
        assert.equals(SWORN5_CEREMONY.shots.length, ceremonyShots(SWORN5_CEREMONY, true).length);
        const short = ceremonyShots({ ...SWORN5_CEREMONY, replayFull: false }, true);
        assert.equals(1, short.length);
        assert.equals('cast', short[0].focus.kind);
        assert.isTrue(short[0].sec < 5);
        assert.equals(null, ceremonyQaOptions('?bondCeremonyQa=1').holdShot);
        assert.isFalse(ceremonyQaOptions('?bondCeremonyQa=1').seen);
        assert.equals(4, ceremonyQaOptions('?bondCeremonyQa=1&bondCeremonyShot=4').holdShot);
        assert.isTrue(ceremonyQaOptions('?bondCeremonySeen=1&x=2').seen);
    });

    suite.test('直橫版面：略過右下不小於 44、字不小於 16、區塊不重疊不出框', () => {
        for (const [w, h] of [[720, 1280], [1280, 720], [390, 844], [844, 390], [1024, 768]]) {
            const u = Math.min(w, h) / 390;
            const L = ceremonyLayout(w, h);
            assert.isTrue(L.skip.w >= 44 * u && L.skip.h >= 44 * u && L.fontPx >= 16 * u);
            assert.isTrue(L.skip.x + L.skip.w / 2 > w / 2 && L.skip.y < h / 4);
            for (const r of [L.focus, L.caption, L.skip]) assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${w}x${h} 出框`);
            assert.isTrue(!hit(L.focus, L.caption) && !hit(L.caption, L.skip) && !hit(L.focus, L.skip), `${w}x${h} 重疊`);
        }
    });

    return suite;
}
