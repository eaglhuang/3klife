/**
 * StreetTalkLayout.test.ts — 聊天頁與送禮小窗版面：不重疊、立繪不被蓋、字與點擊區下限、停用與選中
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { pickGiftPracticeSkill } from '../assets/scripts/ui/life/StreetGiftPractice';
import { countUpText } from '../assets/scripts/ui/components/PremiumResultPopupSkin';
import { streetGiftScreen, streetTalkScreen, talkPlateOf, type StreetGiftView, type StreetTalkView } from '../assets/scripts/ui/coreux/StreetTalkLayout';
import type { UxButton, UxFrame, UxImage, UxItem, UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const SCREENS: ReadonlyArray<[number, number]> = [[375, 812], [390, 844], [360, 800], [844, 390]];

const hit = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

function check(frame: UxFrame, items: UxItem[], extra: UxRect[], where: string): void {
    const buttons = items.filter((i): i is UxButton => i.k === 'button');
    const all: UxRect[] = [...buttons, ...extra];
    for (let i = 0; i < all.length; i++) {
        const r = all[i];
        assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.w <= frame.w + 0.5 && r.y + r.h <= frame.h + 0.5, `${where} 出畫面 ${i}`);
        assert.isTrue(r.w * frame.scale >= 44 && r.h * frame.scale >= 44, `${where} 點擊區 ${i}`);
        for (let j = i + 1; j < all.length; j++) assert.isTrue(!hit(r, all[j]), `${where} 重疊 ${i}-${j}`);
    }
    for (const t of items) {
        if (t.k === 'text' || (t.k === 'button' && t.label)) assert.isTrue((t.size ?? 0) * frame.scale >= 16, `${where} 字太小 ${t.k === 'text' ? t.text : t.label}`);
    }
}

export function createStreetTalkLayoutSuite(): TestSuite {
    const suite = new TestSuite('StreetTalkLayout（聊天頁與送禮窗）');
    const people = ['甲', '乙', '丙', '丁', '戊', '己'].map((name, i) => ({ id: `p${i}`, headId: `p${i}`, name }));
    const talk: StreetTalkView = { bg: 'bg', place: '街', people, speakerId: 'p0', line: '句'.repeat(40), actions: ['a', 'b', 'c', 'd'], backLabel: '返', note: '注 0' };

    suite.test('聊天頁 3 顆回話鈕：按鈕與找人格不重疊，立繪不被對話框與按鈕蓋住', () => {
        for (const [w, h] of SCREENS) {
            const { frame, items, find } = streetTalkScreen(w, h, talk);
            check(frame, items, [find], `${w}x${h}`);
            const art = items.find((i): i is UxImage => i.k === 'image' && !!i.portrait)!.portrait!;
            const dialog = items.find((i) => i.k === 'box' && i.style === 'panel')!;
            assert.isTrue(art.h * frame.scale >= (h > w ? 200 : 180), `${w}x${h} 立繪高 ${art.h * frame.scale}`);
            assert.isTrue(!hit(art, dialog), `${w}x${h} 對話框蓋立繪`);
            for (const b of items) if (b.k === 'button') assert.isTrue(!hit(art, b) && !hit(dialog, b), `${w}x${h} ${b.name}`);
            const back = items.find((i): i is UxButton => i.k === 'button' && i.action === 'leave')!;
            const main = items.find((i): i is UxButton => i.k === 'button' && i.action === 'action:0')!;
            assert.isTrue(back.x < frame.w / 4 && main.x + main.w > frame.w * 0.9 && back.y === main.y, `${w}x${h} 返回左下、閒聊右下`);
        }
    });

    suite.test('送禮窗：不重疊；沒選時送出停用但可按；選中有外框與勾；空狀態給主鈕', () => {
        const base: StreetGiftView = { toLabel: '給', name: '甲', headId: 'p0', works: Array.from({ length: 30 }, (_, i) => ({ uid: `u${i}`, label: `w${i}` })), selected: null, page: 0, reason: '因', listLabel: '作', emptyLabel: '無', makeLabel: '做', sendLabel: '送', backLabel: '返' };
        for (const [w, h] of SCREENS) {
            for (const view of [base, { ...base, selected: 'u0' }, { ...base, works: [] }]) {
                const { frame, items } = streetGiftScreen(w, h, view);
                check(frame, items, [], `${w}x${h}`);
                const names = items.map((i) => (i.k === 'button' ? i.name : ''));
                if (!view.works.length) assert.isTrue(names.indexOf('BtnGiftMake') >= 0, '空狀態主鈕');
                else assert.isTrue(names.indexOf(view.selected ? 'BtnGiftSend' : 'BtnGiftSendOff') >= 0, '送出');
                assert.equals(items.filter((i) => i.k === 'shape').length, view.works.length && view.selected ? 1 : 0, '勾');
            }
        }
        assert.isTrue(talkPlateOf('BtnGiftSendOff').disabled && talkPlateOf('BtnStoryAction0').kind === 'main' && talkPlateOf('BtnStoryAction1').kind === 'sub', '白瓷種類');
    });

    suite.test('去做一件挑對方喜歡的技能：喜好先於愛好、厭惡不挑、沒有對應回 null', () => {
        const taste = (likes: string[], dislikes: string[], hobby: string) => (_: string, s: readonly string[]) => ({ likes, dislikes, hobby: s.includes(hobby) });
        const skills = ['fishing', 'smithing', 'herbal'];
        assert.equals(pickGiftPracticeSkill('x', skills, taste(['tag_weapon'], [], 'herbal')), 'smithing');
        assert.equals(pickGiftPracticeSkill('x', skills, taste([], ['tag_meat'], 'herbal')), 'herbal');
        assert.equals(pickGiftPracticeSkill('x', skills, taste([], ['tag_meat'], 'fishing')), null);
    });

    suite.test('交情數字從舊值跳到新值；去做一件不關聊天頁', () => {
        assert.equals(countUpText('交 20 差 80', 0, 8), '交 8 差 80');
        assert.equals(countUpText('交 20 差 80', 0.5, 8), '交 14 差 80');
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');
        const body = src.slice(src.indexOf('private openGiftPractice('), src.indexOf('private closeStreetGift('));
        assert.isTrue(body.length > 0 && body.indexOf('closeTalk') < 0);
    });

    return suite;
}
