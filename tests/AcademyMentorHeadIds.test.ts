/**
 * AcademyMentorHeadIds.test.ts — 陪練頭像清單與磁碟一致：有 Q 頭或頭像檔才列入；清單不漏、不多。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { MENTOR_HEAD_FILE_STEMS } from '../assets/scripts/ui/core/AcademyMentorHeadIds';

const GENERALS = path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals');

function stemsOnDisk(): Set<string> {
    const out = new Set<string>();
    for (const f of fs.readdirSync(path.join(GENERALS, 'avatars'))) {
        if (f.endsWith('_avatar.png')) out.add(f.replace(/_avatar\.png$/, ''));
    }
    for (const f of fs.readdirSync(path.join(GENERALS, 'qhead'))) {
        out.add(f.replace(/\.[^.]+$/, '').replace(/_qhead$/, ''));
    }
    // 街坊頭像（npc_ 開頭）不是武將，不列入陪練清單，檢查時略過
    return new Set([...out].filter((s) => !s.startsWith('npc_')));
}

export function createAcademyMentorHeadIdsSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorHeadIds (陪練頭像清單)');

    suite.test('清單與 resources 的頭像／Q 頭檔名一致（不漏、不多）', () => {
        const disk = stemsOnDisk();
        // npc_ 開頭是街坊，不是武將，不會當陪練
        const missing = [...disk].filter((s) => !s.startsWith('npc_') && !MENTOR_HEAD_FILE_STEMS.has(s));
        const extra = [...MENTOR_HEAD_FILE_STEMS].filter((s) => !disk.has(s));
        assert.equals(0, missing.length, '清單漏列：' + missing.slice(0, 5).join(','));
        assert.equals(0, extra.length, '清單多列：' + extra.slice(0, 5).join(','));
    });

    suite.test('沒有頭像檔的武將不在清單內（第 5 位陪練的情況）', () => {
        for (const id of ['pang-degong', 'zheng-xuan', 'sun-wu']) {
            assert.isTrue(!MENTOR_HEAD_FILE_STEMS.has(id.replace(/-/g, '_')), id + ' 應無頭像');
        }
    });

    return suite;
}
