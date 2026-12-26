/** 小互動 100 演出：手勢腳本、姿勢、認識判定、兩顆按鈕版面、繁中備援 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { duo100Facts, duo100FigureRect, duo100PoseAt, duo100Script, layoutDuo100Choice } from '../assets/scripts/ui/life/LifeDuo100Stage';
import { compileActs, type ActData } from '../assets/scripts/ui/life/LifeStreetAct';
import { LIFE_DUO100_ZH } from '../assets/scripts/ui/life/cocos/LifeDuo100Zh';

const read = <T>(p: string): T => JSON.parse(fs.readFileSync(p, 'utf8')) as T;

export function createLifeDuo100StageSuite(): TestSuite {
    const suite = new TestSuite('LifeDuo100Stage (小互動 100 演出)');
    const acts = compileActs(read<ActData>('assets/resources/data/street-acts.json'));

    suite.test('資料裡每一組手勢都合得出腳本', () => {
        const items = read<{ items: { id: string; gestureA: string; gestureB: string }[] }>('assets/resources/data/life-duo100.json').items;
        items.forEach((i) => {
            const s = duo100Script(i.gestureA, i.gestureB, acts);
            assert.isTrue(!!s && s.steps.length > 0, i.id);
            assert.isTrue(!!duo100Script(i.gestureB, i.gestureA, acts), `${i.id} 左右對調`);
        });
        assert.isTrue(duo100Script('nope', 'nod', acts) === null);
    });

    suite.test('轉身迴避：哪一側演都是背對對方', () => {
        const s = duo100Script('cold_avoid', 'cold_avoid', acts)!;
        assert.isTrue(duo100PoseAt(s, 'A', 2).pose.away);
        assert.isTrue(duo100PoseAt(s, 'B', 2).pose.away);
        assert.isTrue(duo100PoseAt(s, 'A', 2).pose.dx < 0, 'A 往外走');
        assert.isTrue(duo100PoseAt(s, 'B', 2).pose.dx < 0, 'B 往外走');
    });

    suite.test('認識與關係：紀錄、羈絆推得', () => {
        assert.equals('stranger', duo100Facts(null, null, false).base);
        assert.isFalse(duo100Facts(null, null, false).interacted);
        assert.equals('rival', duo100Facts(null, -20, false).base);
        assert.equals('friend', duo100Facts(null, 30, false).base);
        assert.equals('family', duo100Facts('family', -50, false).base);
        assert.equals('sworn', duo100Facts('oath', null, false).base);
        assert.isTrue(duo100Facts('mentor', null, false).interacted);
    });

    suite.test('兩顆按鈕：直橫都在畫面內、不重疊、至少 44、避開擋住的區塊', () => {
        const sizes = [[720, 1560], [1560, 720], [1280, 720], [390, 844]];
        sizes.forEach(([w, h]) => {
            const lay = layoutDuo100Choice(w, h, 14);
            assert.isTrue(lay.fits, `${w}x${h}`);
            const [p, q] = lay.buttons;
            [p, q, lay.caption].forEach((r) => assert.isTrue(r.y + r.h <= h / 2 && r.x >= -w / 2, `${w}x${h} 旁白出界`));
            assert.isTrue(lay.caption.y >= Math.max(p.y + p.h, q.y + q.h), '旁白在按鈕上方');
            lay.buttons.forEach((r) => {
                assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2 && r.y >= -h / 2 && r.y + r.h <= h / 2, `${w}x${h} 出界`);
                assert.isTrue(r.h >= 44 && r.w >= 44);
                assert.isTrue(lay.font * 14 <= r.w, '字放得下');
            });
            assert.isTrue(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y >= q.y + q.h || q.y >= p.y + p.h, '重疊');
            const block = { x: -w / 2, y: p.y, w, h: 20 };
            layoutDuo100Choice(w, h, 14, [block]).buttons.forEach((r) => assert.isFalse(r.y < block.y + block.h && block.y < r.y + r.h));
        });
    });

    suite.test('橫拿有左半立繪框且不壓旁白與按鈕；直拿沒有', () => {
        const lay = layoutDuo100Choice(844, 390, 14);
        const r = duo100FigureRect(844, 390, lay.caption)!;
        assert.isTrue(r.x >= -422 && r.x + r.w <= 0 && r.y >= lay.caption.y + lay.caption.h && r.y + r.h <= 195);
        assert.isTrue(duo100FigureRect(390, 844, layoutDuo100Choice(390, 844, 14).caption) === null);
    });

    suite.test('繁中備援與翻譯請求一致', () => {
        const reqs = read<{ requests: { key: string; zhTW: string }[] }>('i18n-requests/life-duo100-1226.json').requests;
        assert.equals(reqs.length, Object.keys(LIFE_DUO100_ZH).length);
        reqs.forEach((r) => assert.equals(r.zhTW, LIFE_DUO100_ZH[r.key], r.key));
    });

    return suite;
}
