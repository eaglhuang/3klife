/**
 * 玩家拿得到的戰法／奧義／特質都要有名稱：四語主檔有鍵，而且畫面取名那條路回的是名稱、不是代號。
 * 取名路徑照目前畫面呼叫的真實函式；畫面改成共用函式時，這裡要跟著改呼叫那支。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { NURTURE_SKILL_DEFS } from '../assets/scripts/shared/skill/NurtureSkillDefs';
import { INSPIRED_TACTIC_MAP, inspiredTacticName } from '../assets/scripts/core/systems/InspiredTacticMap';
import { skillNameOf } from '../assets/scripts/core/systems/skill/SkillCatalog';
import { buildDs3TacticRows } from '../assets/scripts/ui/components/character-ds3/CharacterDs3TacticsChild';
import { academyGraduationTexts } from '../assets/scripts/ui/core/AcademyGraduationView';
import { academyTraitDisplayName } from '../assets/scripts/ui/core/AcademyChronicleText';

const root = path.join(__dirname, '..', 'assets/resources');
const load = (p: string): any => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const TRAITS = ['TRT_YINGSHUI_QINGLIU', 'TRT_JIANGDONG_NONGCHAO', 'TRT_QIAOJIANG_TIANGONG', 'TRT_GUANMIAN_SHIZU', 'TRT_SAIWAI_BAIZHAN'];

function library(): Map<string, string> {
    return new Map((load('data/master/tactic-library.json').data as { id: string; displayName: string }[]).map((t) => [t.id, t.displayName]));
}
/** 學府戰法＋教官靈感戰法＋戰法庫 */
function tacticIds(): string[] {
    return [...new Set([...NURTURE_SKILL_DEFS.map((d) => d.id), ...Object.keys(INSPIRED_TACTIC_MAP), ...library().keys()])];
}
function missingKeys(keys: string[]): string[] {
    return LANGS.map((lang) => {
        const table = load(`i18n/${lang}.json`);
        const miss = keys.filter((k) => !table[k]);
        return miss.length ? `${lang} 缺 ${miss.length}（${miss.slice(0, 3).join(' ')}…）` : '';
    }).filter(Boolean);
}
function raw(ids: string[], nameOf: (id: string) => string | undefined): string {
    const miss = ids.filter((id) => { const n = nameOf(id); return !n || n === id || n === '無名戰法'; });
    return miss.length ? `露代號 ${miss.length}：${miss.join(' ')}` : '';
}

export function createPlayerSkillNamesSuite(): TestSuite {
    const suite = new TestSuite('PlayerSkillNames（戰法／奧義／特質名稱齊全）');
    suite.test('戰法名稱鍵四語齊全', () => {
        assert.equals('', missingKeys(tacticIds().map((id) => `tactic.name.${id.replace(/-/g, '_')}`)).join('；'));
    });
    suite.test('特質名稱鍵四語齊全', () => {
        assert.equals('', missingKeys(TRAITS.map((id) => `ui.academy.trait.${id}.name`)).join('；'));
    });
    suite.test('奧義名稱鍵四語齊全', () => {
        const u = load('data/master/ultimate-definitions.json');
        const list = (u.data ?? u) as { id: string }[];
        assert.equals('', missingKeys(list.map((x) => `ultimate.name.${x.id.replace(/-/g, '_')}`)).join('；'));
    });
    suite.test('換戰法視窗：每個戰法取得到名稱', () => {
        const lib = library();
        assert.equals('', raw(tacticIds(), (id) => skillNameOf(id) ?? lib.get(id) ?? inspiredTacticName(id)));
    });
    suite.test('培育結業與敵情：每個戰法取得到名稱', () => {
        const lib = library();
        assert.equals('', raw(tacticIds(), (id) => lib.get(id) ?? inspiredTacticName(id)));
    });
    suite.test('武將技頁：已習得戰法顯示名稱（有槽位、沒槽位都一樣）', () => {
        const lib = library();
        const bad = tacticIds().filter((id) => {
            const slot = buildDs3TacticRows({ tacticSlots: [{ tacticId: id }] } as never, (t) => lib.get(t)).learned[0]?.name;
            const plain = buildDs3TacticRows({ learnedTactics: [id] }, (t) => lib.get(t)).learned[0]?.name;
            return [slot, plain].some((n) => n === id || n === '無名戰法');
        });
        assert.equals('', bad.length ? `露代號 ${bad.length}：${bad.join(' ')}` : '');
    });
    suite.test('學府結業彈窗：特質不顯示代號', () => {
        const texts = academyGraduationTexts({ grade: 'A', statTotal: 0, newTactics: [], traits: TRAITS } as never, { traitName: (id) => academyTraitDisplayName(id, (k) => k) });
        assert.isFalse(texts.academyGradTraits.indexOf('TRT_') >= 0, texts.academyGradTraits);
    });
    return suite;
}
