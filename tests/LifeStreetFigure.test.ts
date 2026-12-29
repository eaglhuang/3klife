/** LifeStreetFigure — 大街全身小人的大小、散開站位、點選與頭像欄分頁（PROG-2-12761） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { bodiesCrowded, fillStreetIds, pickFigureAt, progressChipLayout, spreadStreetPeople, STREET_PASSERBY_READY, streetBodyWidth, streetFigureHeight } from '../assets/scripts/ui/life/LifeStreetFigure';
import { layoutStreet, type Rect, type StreetConfig, type StreetLayout } from '../assets/scripts/ui/life/LifeStreetModel';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, portraitStreetWidth, squeezeToWalkBand } from '../assets/scripts/ui/life/LifeStreetPortrait';
import { layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { layoutMailEnvelope, encounterBarRect } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';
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
            const spots = spreadStreetPeople(people, L, h);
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

    suite.test('路人已開放（大頭 npc_qheads）；每張全身圖都有 meta 且高度不超過 512、代號不重複', () => {
        assert.equals(true, STREET_PASSERBY_READY);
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

    const streetOf = (w: number, h: number): StreetLayout => {
        const portrait = h > w;
        const base = layoutStreet(portrait ? portraitStreetWidth(w, h) : w, h, cfg);
        return portrait ? squeezeToWalkBand(base, h) : squeezeToWalkBand(base, h, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
    };
    const peopleOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, sceneId: cfg.venues[i % cfg.venues.length] }));

    suite.test('6～7 人橫式：站位與走動範圍內任何角落，兩人身體水平重疊都不超過較窄者的 15%', () => {
        for (const n of [6, 7]) {
            for (const [w, h] of [[1688, 780], [2053, 1080]]) {
                const L = streetOf(w, h);
                const spots = spreadStreetPeople(peopleOf(n), L, h);
                const ys = Object.keys(spots).map((k) => spots[k]);
                assert.equals(n, ys.length);
                for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) {
                    for (const xa of [ys[i].yard.x, ys[i].yard.x + ys[i].yard.w]) for (const xb of [ys[j].yard.x, ys[j].yard.x + ys[j].yard.w])
                        for (const fa of [0, 1]) for (const fb of [0, 1]) {
                            const ya = ys[i].yard.y + ys[i].yard.h * fa;
                            const yb = ys[j].yard.y + ys[j].yard.h * fb;
                            const a = { x: xa, y: ya, h: streetFigureHeight(h, false, ya), w: streetBodyWidth(h, false, ya) };
                            const b = { x: xb, y: yb, h: streetFigureHeight(h, false, yb), w: streetBodyWidth(h, false, yb) };
                            assert.isTrue(!bodiesCrowded(a, b));
                        }
                }
            }
        }
    });

    suite.test('直式 5 人：走動範圍內兩人身體水平重疊不超過較窄者 15%；橫式近處（畫面下方）至少 2 人', () => {
        for (const [w, h] of [[1080, 2337], [1080, 1920]]) {
            const L = streetOf(w, h);
            const spots = spreadStreetPeople(peopleOf(5), L, h);
            const ys = Object.keys(spots).map((k) => spots[k]);
            for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) {
                for (const xa of [ys[i].yard.x, ys[i].yard.x + ys[i].yard.w]) for (const xb of [ys[j].yard.x, ys[j].yard.x + ys[j].yard.w]) {
                    const ya = ys[i].yard.y;
                    const yb = ys[j].yard.y;
                    assert.isTrue(!bodiesCrowded(
                        { x: xa, y: ya, h: streetFigureHeight(h, true, ya), w: streetBodyWidth(h, true, ya) },
                        { x: xb, y: yb, h: streetFigureHeight(h, true, yb), w: streetBodyWidth(h, true, yb) },
                    ));
                }
            }
        }
        for (const n of [6, 7]) {
            const L = streetOf(1688, 780);
            const near = Object.keys(spreadStreetPeople(peopleOf(n), L, 780)).map((k) => spreadStreetPeople(peopleOf(n), L, 780)[k])
                .filter((s) => (s.y - L.ground.y) / L.ground.h < 0.45).length;
            assert.isTrue(near >= 2);
        }
    });


    suite.test('大街補位：街上不到 5 人時從有全身圖的候選補到 5 人（不超過 max），沒圖的不補', () => {
        const cands = [{ id: 'a', hasFigure: false }, { id: 'b', hasFigure: true }, { id: 'c', hasFigure: true }, { id: 'd', hasFigure: true }, { id: 'e', hasFigure: true }, { id: 'f', hasFigure: true }];
        assert.equals('b,c,d', fillStreetIds(['x', 'y'], cands, 5, 7).join(','));
        assert.equals('', fillStreetIds(['x', 'y', 'z', 'q', 'r'], cands, 5, 7).join(','));
        assert.equals('b', fillStreetIds(['x', 'y', 'z', 'q'], cands, 5, 7).join(','));
        assert.equals('b,c', fillStreetIds(['x', 'y', 'z'], cands.slice(0, 3), 5, 7).join(','));
        assert.equals('b', fillStreetIds(['x', 'y', 'z', 'q'], cands.slice(0, 2), 5, 5).join(','));
    });

    suite.test('大街補位：已在街上的人不重複補入', () => {
        assert.equals('c,d', fillStreetIds(['b'], [{ id: 'b', hasFigure: true }, { id: 'c', hasFigure: true }, { id: 'd', hasFigure: true }], 3, 7).join(','));
    });

    suite.test('首訪進度小標：橫式 1688×780 一行、字級與頂欄副標同公式、下緣在畫面高 21% 內', () => {
        const L = progressChipLayout('已找到 0/3　要找：張飛之少主、大喬、費詩', 1688, 780);
        assert.equals(1, L.lineCount);
        assert.equals(Math.round(780 * 0.031), L.fontSize);
        assert.isTrue(L.fontSize >= 24 && L.fits);
    });

    suite.test('首訪進度小標：字多超過寬度就換成兩行，仍在 21% 內；直式也成立', () => {
        const long = '已找到 0/3　要找：張飛之少主、大喬、費詩、趙雲、貂蟬、諸葛亮、關羽、劉備、曹操、呂布、孫尚香';
        // 完整名單放不下時不再硬塞（會被 Cocos SHRINK 縮字）：字寬一律不超過內寬
        const land = progressChipLayout(long, 1688, 780);
        assert.isTrue(land.maxLineW <= land.chipW - 2 * land.padX, '橫式不超寬');
        const port = progressChipLayout(long, 1080, 2337);
        assert.isTrue(port.maxLineW <= port.chipW - 2 * port.padX, '直式不超寬');
        assert.isTrue(port.fontSize >= 33);
    });

    suite.test('直式人多（6～12 位）＋開場鏡位的浮層（找人、信封、事件橫條、往右滑）：身體彼此不擠、不進浮層', () => {
        for (const [W, H] of [[1080, 2337], [390, 844]]) {
            const ww = portraitStreetWidth(W, H);
            const base = layoutStreet(ww, H, cfg);
            const L = squeezeToWalkBand(base, H);
            // 螢幕座標（中心為原點）的浮層；開場鏡位在最左邊，世界 x＝螢幕 x − panOpen
            const find = layoutFindButton(W, H, []);
            const bar = encounterBarRect(W, H, uiUnitH(W, H), true);
            const mail = layoutMailEnvelope(W, H, find, [bar]);
            const swipe: Rect = { x: W / 2 - 0.6 * W - 0.02 * W, y: -H / 2 + 0.1 * H, w: 0.6 * W, h: 0.07 * H };
            const screenRects: Rect[] = [{ x: find.x, y: find.y, w: find.w, h: find.h }, bar, swipe];
            if (mail.fits) screenRects.push({ x: mail.x, y: mail.y, w: mail.w, h: mail.h });
            const panOpen = (ww - W) / 2;
            const avoid = screenRects.map((r) => ({ ...r, x: r.x - panOpen }));
            for (let n = 6; n <= 12; n++) {
                const people = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, sceneId: cfg.venues[i % cfg.venues.length] }));
                const spots = spreadStreetPeople(people, L, H, avoid);
                const list = Object.values(spots);
                assert.equals(n, list.length, `${W}x${H} n=${n} 人數變了`);
                const bodies = list.map((s) => ({ x: s.x, y: s.y, w: streetBodyWidth(H, true, s.y), h: streetFigureHeight(H, true, s.y) }));
                for (let i = 0; i < bodies.length; i++) {
                    for (const r of avoid) {
                        const hit = bodies[i].x + bodies[i].w / 2 > r.x && bodies[i].x - bodies[i].w / 2 < r.x + r.w
                            && bodies[i].y < r.y + r.h && r.y < bodies[i].y + bodies[i].h;
                        assert.isFalse(hit, `${W}x${H} n=${n} 站位蓋到浮層`);
                    }
                    for (let j = i + 1; j < bodies.length; j++) assert.isFalse(bodiesCrowded(bodies[i], bodies[j]), `${W}x${H} n=${n} 頭像互疊`);
                }
            }
        }
    });

    return suite;
}
