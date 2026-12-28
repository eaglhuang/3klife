import { Node, UITransform } from 'cc';
import { LifeFigureStoryPage } from '../assets/scripts/ui/life/cocos/LifeFigureStoryPage';
import { figureStoryPageEnabled } from '../assets/scripts/ui/life/LifeFigureStoryFlag';
import type { FigureStoryModel } from '../assets/scripts/ui/life/LifeFigureStoryView';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';

export function createLifeFigureStoryPageSuite(): TestSuite {
    const suite = new TestSuite('LifeFigureStoryPage 劇情模式畫面走一段');

    suite.test('開場→換人→搭話→右上返回：每顆鈕都回報到呼叫端', () => withNodes(() => {
        // 共用替身沒有白底貼圖要用的 PixelFormat／reset／uploadData；只在這裡補，跑完還原
        const cc = require('cc') as { Texture2D: { PixelFormat?: unknown; prototype: Record<string, unknown> } };
        const had = { fmt: cc.Texture2D.PixelFormat, reset: cc.Texture2D.prototype.reset, up: cc.Texture2D.prototype.uploadData };
        cc.Texture2D.PixelFormat = { RGBA8888: 0 };
        cc.Texture2D.prototype.reset = () => undefined;
        cc.Texture2D.prototype.uploadData = () => undefined;
        const proto = (require('cc') as { Node: { prototype: Record<string, unknown> } }).Node.prototype;
        const hadRemove = proto.removeFromParent;
        proto.removeFromParent = function (this: { parent: { children: unknown[] } | null }) {
            const list = this.parent?.children;
            if (list) list.splice(list.indexOf(this), 1);
        };
        const parent = new Node('Host');
        parent.addComponent(UITransform).setContentSize(844, 390);
        const page = new LifeFigureStoryPage(parent, '返回');
        const got: string[] = [];
        const model: FigureStoryModel = {
            bgPath: 'life/scenes/mkt_teahouse', placeName: '茶館', speakerId: 'a', speakerName: '武將甲', line: '（台詞佔位）',
            cast: [{ id: 'a', name: '武將甲', avatarPath: '' }, { id: 'b', name: '武將乙', avatarPath: '' }],
            actions: [{ id: 'talk', label: '搭話' }, { id: 'leave', label: '離開' }],
        };
        page.show(model, { action: (id) => got.push(id), pick: (id) => got.push(`pick:${id}`) }, { w: 844, h: 390 });
        const root = parent.children.find((c) => c.name === 'FigureStory')!;
        const content = root.children.find((c) => c.name === 'Content')!;
        const tap = (name: string): void => {
            const node = content.children.find((c) => c.name === name);
            if (!node) throw new Error(`沒有 ${name}：${content.children.map((c) => c.name).join('/')}`);
            node.emit(Node.EventType.TOUCH_START);
            node.emit(Node.EventType.TOUCH_END);
        };
        tap('Cast_b');
        tap('UiButton:life.figure.talk');
        tap('UiButton:life.figure.back');
        page.resize({ w: 390, h: 844 });
        tap('UiButton:life.figure.leave');
        assert.equals('pick:b,talk,leave,leave', got.join(','));
        page.destroy();
        proto.removeFromParent = hadRemove;
        Object.assign(cc.Texture2D, { PixelFormat: had.fmt });
        Object.assign(cc.Texture2D.prototype, { reset: had.reset, uploadData: had.up });
    }));

    suite.test('開關預設關；公開版忽略網址', () => {
        assert.equals(false, figureStoryPageEnabled(true, ''));
        assert.equals(true, figureStoryPageEnabled(true, '?figureStory=1'));
        assert.equals(false, figureStoryPageEnabled(false, '?figureStory=1'));
    });

    return suite;
}
