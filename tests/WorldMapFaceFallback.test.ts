/**
 * WorldMapFaceFallback.test.ts — 臉還沒載好時永遠不出現彩色方塊（PROG-2-12380）
 * 鎖住：載入中掛「旗色圓＋姓氏」徽章、載好後換成真臉；載失敗也只留徽章；連播多場 army／duel 方塊（setup）0 次。
 */
import { SpriteFrame, Texture2D } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { WorldMapFaces, LORD_FACE_IDS, surnameFor } from '../assets/scripts/ui/world/anim/WorldMapQFaces';
// 用 require 載入：這兩個畫面檔不納入測試型別檢查（cc 替身沒有 Graphics／LabelOutline 等）
const { ArmyPlayback, DuelPlayback, dressHead, retryDress } = require('../assets/scripts/ui/world/anim/WorldMapAnimPlayback');
/* eslint-disable @typescript-eslint/no-explicit-any */
type AnimCtx = any;
type PendingDress = any;
const { SHOW_FACE_WAIT_MS } = require('../assets/scripts/ui/world/SeasonShowLayer');

/** 可控載入：_loadImage 先排隊，flush() 才回呼（模擬網路慢）；failAll＝全部載失敗。 */
class SlowFaces extends WorldMapFaces {
    public queue: (() => void)[] = [];
    public failAll = false;
    protected _loadImage(id: string, cb: (err: unknown, img: any) => void): void {
        this.queue.push(() => (this.failAll ? cb(new Error('missing'), null) : cb(null, { id })));
    }
    protected _releaseImage(_id: string): void { /* test */ }
    flush(): void { const q = this.queue.splice(0); q.forEach((f) => f()); }
}

interface Calls { setup: number; badge: { text: string }[]; avatar: number }

function fakeView(calls: Calls): any {
    const node = () => ({ layer: 0, children: [] as unknown[], active: false, setPosition() {}, setScale() {}, angle: 0, addChild() {} });
    return {
        root: node(), head: node(), shadow: node(), lift: 0, headH: 60, seed: 0,
        setup() { calls.setup++; },
        setBadge(_c: unknown, _h: number, text: string) { calls.badge.push({ text }); },
        setAvatar() { calls.avatar++; },
        clearFaceFrames() {},
    };
}

function makeCtx(faces: WorldMapFaces, calls: Calls): AnimCtx {
    const pool = (mk: () => any) => ({ acquire: () => mk(), release() {} });
    const item = () => ({ node: { active: false, setPosition() {}, setScale() {} }, gfx: { clear() {}, moveTo() {}, lineTo() {}, stroke() {}, rect() {}, fill() {}, circle() {} }, opacity: { opacity: 255 } });
    return {
        host: { layer: 0, addChild() {} } as any,
        mapW: 1280, mapH: 960, lowEnd: false,
        flags: pool(item) as any, dots: pool(item) as any, heads: pool(() => fakeView(calls)) as any,
        faces,
        seal: { node: { active: false, setPosition() {}, setScale() {} } as any, label: { string: '', color: null } as any },
    };
}

export function createWorldMapFaceFallbackSuite(): TestSuite {
    const suite = new TestSuite('WorldMapFaceFallback (載入中不出現彩色方塊)');
    // 測試 stub 的 SpriteFrame／Texture2D 沒有 destroy：淘汰時會呼叫，補空函式
    (SpriteFrame as any).prototype.destroy = function () { /* stub */ };
    (Texture2D as any).prototype.destroy = function () { /* stub */ };

    suite.test('姓氏表：勢力 id、君主 id 都查得到；查不到回空字串', () => {
        assert.equals('曹', surnameFor('wei'));
        assert.equals('曹', surnameFor('cao_cao'));
        assert.equals('孫', surnameFor('wu'));
        assert.equals('', surnameFor('#c0392b'));
    });

    suite.test('dressHead：載入中掛徽章（不是方塊），載好後 retryDress 換成真臉並移出待換清單', () => {
        const calls: Calls = { setup: 0, badge: [], avatar: 0 };
        const faces = new SlowFaces();
        const ctx = makeCtx(faces, calls);
        const view = fakeView(calls);
        const ok = dressHead(view, ctx, 'wei', { r: 1 } as any, 60);
        assert.equals(false, ok);
        assert.equals(1, calls.badge.length);
        assert.equals('曹', calls.badge[0].text);
        assert.equals(0, calls.setup);
        const pending: PendingDress[] = [{ view, faceKey: 'wei', color: {} as any, headH: 60, flip: false }];
        retryDress(pending, ctx);
        assert.equals(1, pending.length, '還沒載好：仍在待換清單');
        faces.flush();
        retryDress(pending, ctx);
        assert.equals(0, pending.length, '載好後移出清單');
        assert.equals(1, calls.avatar, '換上真臉');
        assert.equals(0, calls.setup);
    });

    suite.test('載入失敗：只留徽章，永遠不用方塊（setup）', () => {
        const calls: Calls = { setup: 0, badge: [], avatar: 0 };
        const faces = new SlowFaces();
        faces.failAll = true;
        const ctx = makeCtx(faces, calls);
        const pending: PendingDress[] = [];
        const view = fakeView(calls);
        if (!dressHead(view, ctx, 'shu', {} as any, 60)) pending.push({ view, faceKey: 'shu', color: {} as any, headH: 60, flip: false });
        faces.flush();
        retryDress(pending, ctx);
        assert.equals(0, calls.setup);
        assert.equals(true, calls.badge.length >= 1);
    });

    suite.test('連播一季（14 位君主 × army＋duel，含載入中與載失敗兩種）：方塊 0 次，載好後全換真臉', () => {
        for (const fail of [false, true]) {
            const calls: Calls = { setup: 0, badge: [], avatar: 0 };
            const faces = new SlowFaces();
            faces.failAll = fail;
            const ctx = makeCtx(faces, calls);
            const ids = ['cao_cao', 'liu_bei', ...LORD_FACE_IDS];
            const plays: { update(e: number): boolean }[] = [];
            for (const id of ids) {
                plays.push(new ArmyPlayback({ id: `a-${id}`, kind: 'army', durationSec: 2, path: [{ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }], colorHex: '#c0392b', rulerId: id } as any, ctx));
                plays.push(new DuelPlayback({ id: `d-${id}`, kind: 'duel', durationSec: 2, path: [{ x: 0.5, y: 0.5 }], colorHex: '#2980b9', fromColorHex: '#c0392b', rulerA: id, rulerB: 'cao_cao' } as any, ctx));
            }
            for (let t = 0; t <= 2.2; t += 0.1) {
                if (t > 1 && !fail) faces.flush();
                plays.forEach((p) => p.update(t));
            }
            assert.equals(0, calls.setup, `方塊（setup）應為 0（失敗模式=${fail}）`);
            assert.equals(true, calls.badge.length > 0, '載入中有掛徽章');
            if (!fail) assert.equals(true, calls.avatar > 0, '載好後換上真臉');
        }
    });

    suite.test('settled：載入中 false，載好或載失敗後 true；演出前最多等 1 秒', () => {
        const faces = new SlowFaces();
        assert.equals(false, faces.settled('wei'));
        faces.flush();
        assert.equals(true, faces.settled('wei'));
        const f2 = new SlowFaces();
        f2.failAll = true;
        f2.settled('wu');
        f2.flush();
        assert.equals(true, f2.settled('wu'));
        assert.equals(1000, SHOW_FACE_WAIT_MS);
    });

    return suite;
}
