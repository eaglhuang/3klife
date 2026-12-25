/** 學府結業頁的門閥特質要顯示名稱，不露 TRT_ 代號也不露翻譯鍵 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { academyTraitDisplayName } from '../assets/scripts/ui/core/AcademyChronicleText';
import { academyGraduationTexts } from '../assets/scripts/ui/core/AcademyGraduationView';

const scripts = path.join(__dirname, '..', 'assets/scripts');

/** 學府規則裡出現的全部特質代號 */
function grantedTraits(): string[] {
    const dir = path.join(scripts, 'core/systems/nurture');
    const all = fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))
        .flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').match(/'TRT_[A-Z_]+'/g) ?? []);
    return [...new Set(all.map((s) => s.slice(1, -1)).filter((id) => id !== 'TRT_'))];
}

export function createAcademyTraitNameSuite(): TestSuite {
    const suite = new TestSuite('AcademyTraitName（結業頁特質名稱）');
    suite.test('翻譯鍵還沒進主表：顯示中文名', () => {
        const lookup = (key: string) => key;
        const traits = grantedTraits();
        assert.equals(5, traits.length, traits.join());
        for (const id of traits) {
            const name = academyTraitDisplayName(id, lookup);
            assert.isTrue(!!name && !/TRT_|trait\./.test(name), `${id} → ${name}`);
        }
        assert.equals('潁水清流', academyTraitDisplayName('TRT_YINGSHUI_QINGLIU', lookup));
    });
    suite.test('有翻譯就用翻譯', () => {
        const lookup = (key: string) => (key === 'ui.academy.trait.TRT_YINGSHUI_QINGLIU.name' ? 'Pure Stream' : key);
        const texts = academyGraduationTexts({ grade: 'A', statTotal: 0, newTactics: [], traits: ['TRT_YINGSHUI_QINGLIU'] } as never,
            { traitName: (id) => academyTraitDisplayName(id, lookup) });
        assert.isTrue(texts.academyGradTraits.indexOf('TRT_') < 0, texts.academyGradTraits);
        assert.isTrue(texts.academyGradTraits.indexOf('Pure Stream') >= 0, texts.academyGradTraits);
    });
    suite.test('大廳給結業頁的資料帶 traitName', () => {
        const lobby = fs.readFileSync(path.join(scripts, 'ui/scenes/LobbyScene.ts'), 'utf8');
        const start = lobby.indexOf('new AcademyGraduationController<');
        const block = lobby.slice(start, lobby.indexOf('shop: {', start));
        assert.isTrue(start >= 0 && block.indexOf('traitName: (id) => academyTraitDisplayName(id,') >= 0, '結業頁 view 沒帶 traitName');
    });
    return suite;
}
