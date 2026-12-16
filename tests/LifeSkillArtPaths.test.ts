/**
 * LifeSkillArtPaths.test.ts — 生活技能彈出插圖對應表檢查
 *
 * - 目錄內每個技能代號都能算出路徑
 * - 每個技能：有彈出圖檔，或列在缺圖清單（走文字徽章預設底圖）
 * - 缺圖清單的技能確實沒有圖檔（補圖後要從清單移除）
 * - 不合法代號不產生路徑、不讀檔
 */
import { assert, TestSuite } from './TestRunner';
import {
    SKILL_POPUP_ART_DIR,
    SKILL_POPUP_ART_MISSING,
    hasSkillPopupArt,
    skillPopupArtPath,
} from '../assets/scripts/core/life/LifeSkillArtPaths';
import catalogJson from '../assets/resources/data/life-skill-catalog.json';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const RESOURCES_ROOT = path.join(__dirname, '..', 'assets', 'resources');

function popupFileExists(skillId: string): boolean {
    return fs.existsSync(path.join(RESOURCES_ROOT, SKILL_POPUP_ART_DIR.split('/').join(path.sep), `${skillId}.png`));
}

function catalogSkillIds(): string[] {
    const skills = (catalogJson as unknown as { skills: { id: string }[] }).skills;
    return skills.map(s => s.id);
}

export function createLifeSkillArtPathsSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillArtPaths (生活技能彈出插圖對應)');

    suite.test('目錄內每個技能代號都能算出彈出圖路徑', () => {
        const ids = catalogSkillIds();
        assert.greaterOrEqual(40, ids.length);
        for (const id of ids) {
            assert.equals(`${SKILL_POPUP_ART_DIR}/${id}`, skillPopupArtPath(id) ?? '');
        }
    });

    suite.test('每個技能有彈出圖，或列在缺圖清單（預設底圖）', () => {
        for (const id of catalogSkillIds()) {
            const ok = popupFileExists(id) || SKILL_POPUP_ART_MISSING.includes(id);
            assert.isTrue(ok, `技能 ${id} 既沒有彈出圖，也不在缺圖清單`);
        }
    });

    suite.test('缺圖清單的技能確實沒有圖檔', () => {
        for (const id of SKILL_POPUP_ART_MISSING) {
            assert.isFalse(popupFileExists(id), `技能 ${id} 已有圖檔，請從缺圖清單移除`);
            assert.isFalse(hasSkillPopupArt(id), `缺圖技能 ${id} 不應嘗試讀檔`);
        }
    });

    suite.test('有圖的技能會嘗試讀檔', () => {
        const withArt = catalogSkillIds().filter(id => popupFileExists(id));
        assert.greaterOrEqual(1, withArt.length);
        for (const id of withArt) assert.isTrue(hasSkillPopupArt(id), `技能 ${id} 有圖卻被判定為無圖`);
    });

    suite.test('不合法代號不產生路徑、不嘗試讀檔', () => {
        for (const bad of ['', '  ', '../x', 'Fishing', '1abc', 'a b', 'a/b']) {
            assert.equals('', skillPopupArtPath(bad) ?? '', `代號 "${bad}" 不應有路徑`);
            assert.isFalse(hasSkillPopupArt(bad), `代號 "${bad}" 不應讀檔`);
        }
    });

    return suite;
}
