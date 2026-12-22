/** LifeStreetFigure — 大街全身小人的大小、散開站位、點選與頭像欄分頁（PROG-2-12761） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { pickFigureAt, spreadStreetPeople, STREET_PASSERBY_READY, streetFigureHeight } from '../assets/scripts/ui/life/LifeStreetFigure';
import { layoutStreet, type StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, portraitStreetWidth, squeezeToWalkBand } from '../assets/scripts/ui/life/LifeStreetPortrait';
import { pickPortraitPath } from '../assets/scripts/ui/life/LifeActorHead';
import { buildStreetRoster } from '../assets/scripts/ui/life/StreetEntry';
import streetJson from '../assets/resources/data/life-proto-street.json';

const cfg = streetJson as unknown as StreetConfig;
const CHIBI = path.join(__dirname, '..', 'assets/resources/sprites/generals/chibi');

export function createLifeStreetFigureSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetFigure (大街全身小人 PROG-2-12761)');

    suite.test('近大遠小：越靠近畫面下緣越高，直橫式都成立且超出範圍會夾住', () => {
        for (const portrait of [false, true]) {
            const H = portrait ? 2337 : 1080;
            const near = streetFigureHeight(H, portrait, -H / 2 + H * 0.16);
            const mid = streetFigureHeight(H, portrait, -H / 2 + H * 0.3);
            const far = streetFigureHeight(H, portrait, -H / 2 + H * 0.48);
            assert.isTrue(near > mid && mid > far);
            assert.equals(far, streetFigureHeight(H, portrait, H));
        }
    });

    suite.test('站位不排成一列：相鄰兩人前後錯開、左右不同格，且都在走動帶內', () => {
        for (const [w, h] of [[2053, 1080], [1080, 2337]]) {
            const ww = portraitStreetWidth(w, h);
            const base = layoutStreet(ww, h, cfg);
            const L = h > w ? squeezeToWalkBand(base, h) : squeezeToWalkBand(base, h, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
            const people = Array.from({ length: 10 }, (_, i) => ({ id: `g${i}`, sceneId: cfg.venues[i % cfg.venues.length] }));
            const spots = spreadStreetPeople(people, L);
            const list = Object.keys(spots).map((k) => spots[k]).sort((a, b) => a.x - b.x);
            assert.equals(10, list.length);
            list.forEach((s, i) => {
                assert.isTrue(s.y >= L.ground.y && s.y <= L.ground.y + L.ground.h);
                assert.isTrue(s.yard.h > 0 && s.yard.y >= L.ground.y - 1e-6);
                if (i > 0) assert.isTrue(Math.abs(s.y - list[i - 1].y) > L.ground.h * 0.2 && s.x > list[i - 1].x);
            });
        }
    });

    suite.test('點選：重疊時選最靠近鏡頭的人；點空地沒有人', () => {
        const back = { x: 0, y: 100, h: 200, id: 'back' };
        const front = { x: 20, y: 0, h: 260, id: 'front' };
        assert.equals('front', pickFigureAt(10, 150, [back, front])?.id);
        assert.equals('back', pickFigureAt(0, 290, [back, front])?.id);
        assert.equals(null, pickFigureAt(500, 100, [back, front]));
    });

    suite.test('大街遠近落差：橫直式最遠處身高不到最近處的 40%', () => {
        for (const portrait of [false, true]) {
            const H = portrait ? 2337 : 1080;
            const near = streetFigureHeight(H, portrait, -H * 2);
            const far = streetFigureHeight(H, portrait, H * 2);
            assert.isTrue(far < near * 0.4);
        }
    });

    suite.test('點選寬限：遠處小人傳 minHalfW 才放寬左右範圍，不傳行為不變', () => {
        const tiny = { x: 0, y: 0, h: 20, id: 'tiny' };
        assert.equals(null, pickFigureAt(10, 10, [tiny]));
        assert.equals(null, pickFigureAt(10, 10, [tiny], 0));
        assert.equals('tiny', pickFigureAt(10, 10, [tiny], 12)?.id);
        assert.equals('tiny', pickFigureAt(5, 10, [tiny])?.id);
    });

    suite.test('頭像欄用方形立繪頭像優先', () => {
        assert.isTrue((pickPortraitPath('zhao-yun', () => true) ?? '').includes('avatars/zhao_yun_avatar'));
        assert.equals(null, pickPortraitPath('zhao-yun', () => false));
    });

    suite.test('訪客優先挑有全身圖的人', () => {
        const r = buildStreetRoster({
            retainers: [], visitors: [{ id: 'a-a', name: 'A' }, { id: 'b-b', name: 'B' }],
            intimacyOf: (id) => (id === 'a-a' ? 50 : 0), maxActors: 1, maxVisitors: 1, hasFigure: (id) => id === 'b-b',
        });
        assert.equals('b_b', r.candidates.map((c) => c.id).join(','));
    });

    suite.test('路人沒有全身圖就不上街；每張全身圖都有 meta 且高度不超過 512、代號不重複', () => {
        assert.equals(false, STREET_PASSERBY_READY);
        const pngs = fs.readdirSync(CHIBI).filter((f) => f.endsWith('_chibi.png'));
        assert.isTrue(pngs.length >= 35);
        const uuids = new Set<string>();
        for (const f of pngs) {
            uuids.add(JSON.parse(fs.readFileSync(path.join(CHIBI, `${f}.meta`), 'utf8')).uuid);
        }
        assert.equals(pngs.length, uuids.size);
        for (const f of ['cao_cao_chibi.png', 'tang_ji_chibi.png', 'cai_yan_chibi.png', 'zhao_furen_wu_chibi.png']) {
            assert.isTrue(fs.readFileSync(path.join(CHIBI, f)).readUInt32BE(20) <= 512, f);
        }
    });

    return suite;
}
