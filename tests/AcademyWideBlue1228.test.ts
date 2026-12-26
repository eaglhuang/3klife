// 學府橫拿藍白版（入學、結業結算）：字不小於 18、按鈕不出畫面、動作接得回去
import { TestSuite, assert } from './TestRunner';
import { academyEnrollWideScreen } from '../assets/scripts/ui/coreux/AcademyEnrollWideLayout';
import { academyGradWideScreen } from '../assets/scripts/ui/coreux/AcademyGradWideLayout';
import type { UxFrame, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const SIZES = [[844, 390], [667, 375]] as const;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'];

export function createAcademyWideBlue1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyWideBlue1228');
    const check = (s: { frame: UxFrame; items: UxItem[] }, tag: string): string[] => {
        for (const i of s.items) {
            if (i.k === 'text') assert.isTrue(i.size >= 18, `${tag} ${i.text} ${i.size}`);
            if (i.k === 'button') {
                assert.isTrue(!i.label || (i.size ?? 0) >= 18, `${tag} ${i.name}`);
                assert.isTrue(i.x >= 0 && i.y >= 0 && i.x + i.w <= s.frame.w + 0.5 && i.y + i.h <= s.frame.h + 0.5, `${tag} ${i.name} 出畫面`);
            }
        }
        return s.items.flatMap((i) => (i.k === 'button' ? [i.action] : []));
    };

    suite.test('入學：返回、五院、教官、控制模式、入學鈕都在', () => {
        const texts: Record<string, string> = { acEnrollTitle: '學府入學', acEnrollConfirmLabel: '入學' };
        const actives = { btnAcMentor0: true, btnAcMentor1: true, btnAcMentor2: true, btnAcMentor3: true };
        const data = { view: { texts, actives, enabled: {} }, student: { artId: 'x' }, mentorArt: [], vm: { child: { stats: { str: 1, lea: 2, int: 3, pol: 4, cha: 5 } }, childCount: 1, mentors: [] } } as never;
        for (const [w, h] of SIZES) {
            const acts = check(academyEnrollWideScreen(w, h, data, (k) => k), `${w}`);
            for (const a of ['btnAcEnrollBack', 'btnAcAcademy4', 'btnAcMentor3', 'btnAcEnrollMode', 'btnAcEnrollConfirm', 'help']) assert.isTrue(acts.indexOf(a) >= 0, a);
        }
    });

    suite.test('結業：回顧、買戰法、收下與子頁都接得回去', () => {
        const view = {
            title: '畢業成績', subtitle: '', heroName: '甲', heroId: 'x', grade: 'B', scoreLabel: '596', closeLabel: '收下',
            stats: STATS.map((key) => ({ label: key, value: 50, pct: 50, key })),
            result: { lines: ['一', '二', '三', '四', '五', '六', '七', '八'], recapLabel: '回顧', recap: ['內容'], shop: { label: '買戰法', balance: '120', rows: ['甲', '乙', '丙'], empty: '' } },
        } as never;
        for (const [w, h] of SIZES) {
            const acts = check(academyGradWideScreen(w, h, view), `${w}`);
            for (const a of ['close', 'open:recap', 'open:shop', 'open:detail']) assert.isTrue(acts.indexOf(a) >= 0, a);
            const shop = check(academyGradWideScreen(w, h, { ...(view as object), result: { ...(view as never as { result: object }).result, panel: 'shop' } } as never), `${w} shop`);
            for (const a of ['buy:0', 'buy:2', 'panel:close']) assert.isTrue(shop.indexOf(a) >= 0, a);
        }
    });

    return suite;
}
