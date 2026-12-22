/**
 * LifeFigureStoryView — 生活圈劇情模式的排版
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { figureStoryLayout, storyAvatarPath, storyCastStart, storyCastVisible, type FigureStoryAction, type StoryRect } from '../assets/scripts/ui/life/LifeFigureStoryView';

const SIZES = [[1920, 1080], [2337, 1080], [1440, 1080], [1080, 1920], [1080, 2337], [1080, 1440]] as const;
const ACTIONS: FigureStoryAction[] = [{ id: 'do', label: '做事' }, { id: 'talk', label: '搭話' }, { id: 'leave', label: '離開' }];
const castOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `人${i}`, avatarPath: '' }));
const apart = (a: StoryRect, b: StoryRect): boolean =>
    a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
const inside = (a: StoryRect, b: StoryRect): boolean =>
    a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;

export function createLifeFigureStoryViewSuite(): TestSuite {
    const suite = new TestSuite('LifeFigureStoryView (生活圈劇情模式)');

    suite.test('橫式直式、1～8 人、任何人說話：不出畫面、不重疊，對話與按鈕在框內', () => {
        for (const [w, h] of SIZES) for (let n = 1; n <= 8; n++) for (let s = 0; s < n; s++) {
            const lay = figureStoryLayout({ cast: castOf(n), speakerId: `g${s}`, actions: ACTIONS }, w, h, storyCastStart(n, s));
            const tag = `${w}x${h} ${n} 人第 ${s} 位說話`;
            const outer = [lay.title, lay.dialog, lay.prev, lay.next, ...lay.cast.flatMap((c) => [c.face, c.name])].filter((r): r is StoryRect => r !== null);
            for (const r of outer) assert.isTrue(inside(r, { x: -w / 2, y: -h / 2, w, h }), `${tag} 出畫面`);
            outer.forEach((a, i) => outer.slice(i + 1).forEach((b) => assert.isTrue(apart(a, b), `${tag} 重疊`)));
            for (const c of lay.cast) assert.isTrue(apart(c.face, lay.nameTag) && apart(c.name, lay.nameTag), `${tag} 名牌蓋到人`);
            const body = [lay.line, ...lay.buttons];
            for (const r of body) assert.isTrue(inside(r, lay.dialog), `${tag} 超出對話框`);
            body.forEach((a, i) => body.slice(i + 1).forEach((b) => assert.isTrue(apart(a, b), `${tag} 對話框內重疊`)));
            assert.isTrue(apart(lay.line, lay.nameTag), `${tag} 名牌蓋到字`);
            assert.isTrue(lay.line.h >= lay.lineFont * 1.2 * 2, `${tag} 至少放得下兩行`);
            assert.equals(1, lay.cast.filter((c) => c.speaker).length, `${tag} 說話的人要看得到`);
        }
    });

    suite.test('說話的人比較大；照片都是方形；人多才有箭頭', () => {
        for (const [w, h] of SIZES) {
            const lay = figureStoryLayout({ cast: castOf(4), speakerId: 'g2', actions: ACTIONS }, w, h);
            assert.equals(4, lay.cast.length);
            for (const c of lay.cast) {
                assert.equals(c.face.w, c.face.h);
                assert.equals(c.speaker, c.face.w > lay.cast[0].face.w);
            }
            assert.equals(null, lay.prev);
            assert.isTrue(figureStoryLayout({ cast: castOf(5), speakerId: 'g0', actions: ACTIONS }, w, h).next !== null);
        }
        assert.equals(3, storyCastVisible(9));
        assert.equals(6, storyCastStart(9, 8));
    });

    suite.test('手機上按鈕與照片都至少 44 css px；直式對話框占下半', () => {
        for (const [w, h] of [[2337, 1080], [1080, 2337]]) {
            const lay = figureStoryLayout({ cast: castOf(4), speakerId: 'g0', actions: ACTIONS }, w, h);
            const css = 390 / 1080;
            for (const r of [...lay.buttons, ...lay.cast.map((c) => c.face)]) assert.isTrue(Math.min(r.w, r.h) * css >= 44, `${w}x${h}`);
            if (h > w) assert.isTrue(Math.abs(lay.dialog.y + lay.dialog.h) < 1);
        }
    });

    suite.test('沒有大頭照或只有問號剪影：不用圖，改用占位', () => {
        assert.equals(null, storyAvatarPath(''));
        assert.equals(null, storyAvatarPath(undefined));
        assert.equals(null, storyAvatarPath('sprites/ui_avatars/unknown_avatar_f/texture'));
        assert.equals('sprites/ui_avatars/zhang_fei', storyAvatarPath('sprites/ui_avatars/zhang_fei/texture'));
    });

    return suite;
}
