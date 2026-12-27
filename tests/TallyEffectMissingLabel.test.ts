/**
 * 「效果待補」只標整張都沒效果的虎符卡；被動有效的卡（含卡面仍標待補的殼卡）不標。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { isTallyCardEffectMissing, TALLY_ACTIVE_CASTABLE } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { spiritTallyDetailOfTally } from '../assets/scripts/ui/core/SpiritTallyDetailView';
import { tallyDetailSections } from '../assets/scripts/ui/core/TallyDetailPortraitModel';
const { buildUnitInfoBody } = require('../assets/scripts/ui/components/UnitInfoComposite');

const MARK = '效果待補';
/** A 報告丁類：卡面標待補、被動有效 */
const PASSIVE_WORKS = ['dan-yang', 'changshan-nu', 'jie-fan', 'wu-guo', 'jin-fan', 'bai-er', 'yuan-rong', 'hu-chi-fu', 'e-lai-fu',
    'xian-deng', 'teng-jia', 'nan-man', 'da-qiao', 'tie-qi', 'long-dan', 'feng-xiao-fu', 'lang-gu-fu'].map((id) => `tiger-tally-${id}`);
/** 整張沒效果的手寫卡 */
const NOTHING = ['tiger-tally-cavalry-shock', 'tiger-tally-shield-line', 'tiger-tally-archer-volley'];
const HEADINGS = { traits: 't', abilities: 'a', summary: 's' } as never;

export function createTallyEffectMissingLabelSuite(): TestSuite {
    const suite = new TestSuite('TallyEffectMissingLabel（效果待補標示）');
    const cards = [...buildTallyCardCatalog().values()];
    const byId = (id: string) => cards.find((c) => c.tacticId === id)!;
    const marked = (c: (typeof cards)[number]): boolean[] => [
        buildUnitInfoBody(c).includes(MARK),
        (spiritTallyDetailOfTally(c).texts.SummaryText ?? '').includes(MARK),
        tallyDetailSections(c, HEADINGS).some((s) => s.lines.includes(MARK)),
    ];

    suite.test('被動有效的 17 張：三個畫面都不標', () => {
        assert.equals(17, PASSIVE_WORKS.length);
        for (const id of PASSIVE_WORKS) {
            assert.isTrue(!!byId(id), `${id} 在目錄`);
            assert.isFalse(marked(byId(id)).some(Boolean), id);
        }
    });
    suite.test('整張沒效果的卡：三個畫面都標', () => {
        for (const id of NOTHING) assert.isTrue(marked(byId(id)).every(Boolean), id);
    });
    suite.test('靠韌性特性或裁定數值有效的卡不標', () => {
        for (const id of ['tiger-tally-infantry-wall', 'tiger-tally-nan-man-yong-shi', 'tiger-tally-nan-man-bao-qi']) {
            const card = cards.find((c) => c.tacticId === id);
            if (card) assert.isFalse(isTallyCardEffectMissing(card), id);
        }
    });
    suite.test('主動招接上後：有實作主動招的卡自動不標，沒實作的照標', () => {
        assert.isFalse(isTallyCardEffectMissing(byId('tiger-tally-zhong-yi-fu'), true), '忠義');
        for (const id of NOTHING) assert.isTrue(isTallyCardEffectMissing(byId(id), true), id);
    });
    suite.test('開關跟程式一致：有沒有人呼叫 triggerTigerTallySkill', () => {
        const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
            e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []);
        const callers = walk(path.join(__dirname, '../assets/scripts'))
            .filter((file) => /\.triggerTigerTallySkill\(/.test(fs.readFileSync(file, 'utf8')));
        assert.equals(TALLY_ACTIVE_CASTABLE, callers.length > 0, `請同步改 TALLY_ACTIVE_CASTABLE：${callers.join(', ')}`);
    });
    return suite;
}
