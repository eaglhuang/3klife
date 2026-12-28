/**
 * 諸侯來訪飄字寬度：四語言最長的句子在各種畫面都放得進飄字框（不小於小字級、不折行）。
 */
import { assert, TestSuite } from './TestRunner';
import { fitPremiumText } from '../assets/scripts/ui/core/PremiumKitLogic';
import { lordFloats, lordPanelLayout } from '../assets/scripts/ui/core/LordInteractionLayout';
import { UI_KIT } from '../assets/scripts/ui/kit/UiKitLogic';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { UX_TEST_SIZES } from './coreux/uxScreenCheck';

const RELATION = ['與{0}關係', '与{0}关系', '{0} relation', '{0}との関係'];
const ALREADY = ['換季時已生效：{0}', '换季时已生效：{0}', 'Already applied: {0}', '季節替わりに反映済：{0}'];
const name = NATION_DEFS.map((n) => n.name).sort((a, b) => b.length - a.length)[0];
const longest = ALREADY.map((a, i) => a.replace('{0}', `${RELATION[i].replace('{0}', name)} −10`));
const words = { opening: '吾主有事相商，望君三思。', body: '邊境挑釁', options: [{ id: 'a', label: '出兵迎戰' }, { id: 'b', label: '送禮安撫' }, { id: 'c', label: '置之不理' }] };

export function createLordFloatWidthSuite(): TestSuite {
    const suite = new TestSuite('LordFloatWidth（來訪飄字寬度）');
    suite.test('四語言最長句：1～5 行飄字都放得下', () => {
        const bad: string[] = [];
        for (const s of UX_TEST_SIZES) {
            const host = { width: s.w, height: s.h };
            const insets = s.insets ?? { left: 0, right: 0, top: 0, bottom: 0 };
            const box = lordPanelLayout(host, insets, 1, words);
            for (let count = 1; count <= 5; count++) {
                const spots = lordFloats(host, insets, 1, box, count);
                for (const tag of spots.tags) {
                    if (Math.abs(tag.x) + tag.w / 2 > s.w / 2 || Math.abs(tag.y) + tag.h / 2 > s.h / 2) bad.push(`${s.w}x${s.h} n=${count} 出畫面`);
                }
                for (const text of longest) {
                    const fit = fitPremiumText(text, spots.tags[0].w - 20, UI_KIT.bodyFont, UI_KIT.tagFont);
                    if (fit.wrap) bad.push(`${s.w}x${s.h} n=${count} row=${spots.row} w=${Math.round(spots.tags[0].w)} ${text}`);
                }
            }
        }
        assert.equals('', bad.slice(0, 8).join(' | '), `${bad.length} 組放不下`);
    });
    return suite;
}
