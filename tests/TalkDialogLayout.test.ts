import { TestSuite, assert } from './TestRunner';
import { TALK_FONT_CSS, talkDialogLayout, talkSeconds } from '../assets/scripts/shared/TalkDialogLayout';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts', p), 'utf8');
/** 可見畫布寬與 1 css px 的設計單位：直拿寬固定 1080，橫拿高固定 1080 */
const VIEWS = [[390, 844], [375, 812], [812, 375], [844, 390]].map(([w, h]) => {
    const px = w < h ? 1080 / w : 1080 / h;
    return { name: `${w}x${h}`, width: w * px, height: h * px, px };
});
const LONG = '主公，前線糧草只夠撐三季，若不早作打算，恐怕軍心動搖，末將願親自押運，請主公定奪。';

export function createTalkDialogLayoutSuite(): TestSuite {
    const suite = new TestSuite('TalkDialogLayout');

    suite.test('字至少 18 css px；框在畫面內；頭像在左、名在上詞在下、彼此不重疊', () => {
        for (const v of VIEWS) for (const choices of [false, true]) {
            const b = talkDialogLayout(v.width, v.px, LONG, choices);
            assert.isTrue(TALK_FONT_CSS >= 18 && b.font >= 18 * v.px, v.name);
            assert.isTrue(b.w <= v.width && b.h < v.height * 0.6, `${v.name} ${b.w}x${b.h}`);
            assert.isTrue(b.name.h >= b.lineHeight && b.text.h % 1 === 0 && b.text.h > b.lineHeight, `${v.name} 行高放得下`);
            assert.isTrue(b.face.x + b.face.w / 2 <= b.text.x - b.text.w / 2, v.name);
            assert.isTrue(b.name.y - b.name.h / 2 >= b.text.y + b.text.h / 2 - 0.01, v.name);
            for (const r of [b.face, b.name, b.text, ...(b.choices ? [b.choices] : [])]) {
                assert.isTrue(Math.abs(r.x) + r.w / 2 <= b.w / 2 + 0.01 && Math.abs(r.y) + r.h / 2 <= b.h / 2 + 0.01, v.name);
            }
            if (b.choices) assert.isTrue(b.choices.h >= 44 * v.px && b.choices.y + b.choices.h / 2 <= Math.min(b.text.y - b.text.h / 2, b.face.y - b.face.h / 2) + 0.01, v.name);
        }
    });

    suite.test('顯示時間隨字數加長，至少 3 秒', () => {
        assert.equals(3, talkSeconds('好'));
        assert.isTrue(talkSeconds(LONG) > talkSeconds(LONG.slice(0, 20)));
    });

    suite.test('R12 對白框底色不透明：填底用的顏色 alpha＝255，且沒有整框調透明', () => {
        const kit = read('ui/kit/UiTalkDialog.ts');
        const alpha = /const PAPER = new Color\(\d+, \d+, \d+, (\d+)\)/.exec(kit);
        assert.equals('255', alpha?.[1] ?? '');
        assert.isTrue(/g\.fillColor = PAPER;[\s\S]*?g\.fill\(\)/.test(kit));
        assert.equals(1, kit.split('.fillColor').length - 1);
        assert.isFalse(/UIOpacity|\.opacity\b/.test(kit));
    });

    suite.test('大廳接線：點武將穿新版面、帶頭像、放在全場頭頂之上', () => {
        const binder = read('ui/core/LobbyHallScreenBinder.ts');
        assert.isTrue(binder.includes('dressTalkDialog(bubble, nameLabel, textLabel'));
        assert.isTrue(binder.includes('() => borrowGeneralAvatar(generalId)'));
        assert.isTrue(binder.includes('talkSeconds(content.text)'));
        assert.isTrue(binder.includes('this._crowd?.topHeadY?.()'));
    });

    return suite;
}
