/**
 * LifeSkillPlayAll52.test.ts — 52 項生活技能專屬玩法整合驗收（PROG-2-12013）
 * 驗收：技能目錄 52 項全部有登錄玩法；每個玩法至少用到一個非方塊的圖形（圓、橢圓、多邊形、線、弧之一）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { findSkillPlay, listSkillPlays } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';

const ROOT = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-skill-catalog.json'), 'utf8')) as { skills: { id: string }[] };

/** 從圖形繪製原始碼取出各圖形的函式本體（key → 本體文字） */
function shapeBodies(): Map<string, string> {
    const dir = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos');
    const out = new Map<string, string>();
    for (const f of ['SkillPlayShapes.ts', 'SkillPlayShapesGroup5.ts']) {
        const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
        let key = '';
        for (const l of lines) {
            const m = l.match(/^ {4}(\w+): /);
            if (m) { key = m[1]; out.set(key, ''); }
            if (key) out.set(key, (out.get(key) ?? '') + l + '\n');
        }
    }
    return out;
}

export function createLifeSkillPlayAll52Suite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayAll52 52 項專屬玩法整合 (PROG-2-12013)');

    suite.test('52 個 skillId 全都有登錄玩法，登錄表沒有多餘項目', () => {
        assert.equals(52, catalog.skills.length, '目錄 52 項');
        for (const s of catalog.skills) assert.isTrue(findSkillPlay(s.id) !== null, `${s.id} 已登錄玩法`);
        assert.equals(52, listSkillPlays().length, '登錄 52 套');
        assert.equals(52, new Set(listSkillPlays().map((e) => e.def.skillId)).size, 'skillId 不重複');
    });

    suite.test('每個玩法至少用到一個非方塊的形狀', () => {
        const bodies = shapeBodies();
        const NON_BLOCK = /fillCircle|fillEllipse|fillPoly|\bline\(|\.arc\(|\bdisc\(|\boval\(|\bpoly\(|\bseg\(/;
        for (const e of listSkillPlays()) {
            const ok = e.def.art.some((a) => a.shape !== 'button' && NON_BLOCK.test(bodies.get(a.shape) ?? ''));
            assert.isTrue(ok, `${e.def.skillId} 用到非方塊形狀`);
        }
    });

    return suite;
}
