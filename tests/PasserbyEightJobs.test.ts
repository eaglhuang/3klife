/**
 * PasserbyEightJobs.test.ts — 路人 8 種大頭全部上街：有圖、有台詞（繁中 1217 池）、點了回一句、泡泡最多兩行
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import cfgJson from '../assets/resources/data/street-passerby-talk.json';
import { PASSERBY_QHEAD_BY_OCCUPATION, passerbyQHeadPath } from '../assets/scripts/ui/civilian/PasserbyQHead';
import { PasserbyLineService } from '../assets/scripts/core/dialogue/PasserbyLineService';
import { bubbleSize, tapLineKind } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import type { PasserbyTalkConfig } from '../assets/scripts/ui/civilian/PasserbyTalkModel';

const CFG = cfgJson as PasserbyTalkConfig;
const ROOT = path.join(__dirname, '..', 'assets', 'resources');
const NPC_DIR = path.join(ROOT, 'life', 'street', 'npc_qheads');
const POOL_DIR = path.join(ROOT, 'data', 'dialogue', 'npc-pool-1217');

/** 8 種大頭對應的職業（與 PasserbyQHead 對照表一致） */
const EIGHT = [
    'street_vendor', 'teahouse_keeper', 'blacksmith', 'student',
    'herb_shop', 'patrol_soldier', 'drunkard', 'songstress',
];

/** 讀 assets/resources 下的 JSON，照 Cocos resources 的相對路徑 */
const loader = {
    async load(p: string): Promise<unknown | null> {
        const abs = path.join(ROOT, `${p}.json`);
        return fs.existsSync(abs) ? JSON.parse(fs.readFileSync(abs, 'utf8')) : null;
    },
    release(_p: string): void { /* noop */ },
};

export function createPasserbyEightJobsSuite(): TestSuite {
    const suite = new TestSuite('PasserbyEightJobs（路人 8 種全部上街）');

    suite.test('8 種職業都有 Q 頭素材，且路徑可讀', () => {
        assert.equals(Object.keys(PASSERBY_QHEAD_BY_OCCUPATION).length, 8);
        for (const occ of EIGHT) {
            const p = passerbyQHeadPath(occ);
            assert.isTrue(p !== null, `${occ} 沒有對應素材`);
            assert.isTrue(fs.existsSync(path.join(NPC_DIR, `${PASSERBY_QHEAD_BY_OCCUPATION[occ]}.png`)), `${occ} 缺圖`);
        }
    });

    suite.test('8 種職業都在街上（segments 有列，圓牌字一字）', () => {
        const onStreet = new Set<string>();
        for (const s of CFG.segments) for (const o of s.occupations) onStreet.add(o);
        for (const occ of EIGHT) {
            assert.isTrue(onStreet.has(occ), `${occ} 不在 segments`);
            assert.equals(1, Array.from(CFG.glyph[occ] ?? '').length, `${occ} 圓牌字`);
        }
    });

    suite.test('8 種職業都有繁中台詞：招呼、閒話、告別都有句', async () => {
        const svc = new PasserbyLineService({ loader, locale: () => 'zh-TW', random: () => 0, recentLimit: 0 });
        svc.open();
        for (const occ of EIGHT) {
            for (const kind of ['greet', 'idle', 'farewell'] as const) {
                const line = await svc.line({ id: `t-${occ}`, occupation: occ, seed: 0 }, kind, 'normal');
                assert.isTrue(line !== null && line.length > 0, `${occ} ${kind} 沒有台詞`);
            }
        }
        svc.close();
    });

    suite.test('點了回一句：連點四下（招呼、閒話、閒話、告別）每次都有句', async () => {
        const svc = new PasserbyLineService({ loader, locale: () => 'zh-TW', random: () => 0.5, recentLimit: 3 });
        svc.open();
        for (const occ of EIGHT) {
            for (let tap = 0; tap < 4; tap++) {
                const line = await svc.line({ id: `tap-${occ}`, occupation: occ, seed: 1 }, tapLineKind(tap), 'happy');
                assert.isTrue(line !== null && line.length > 0, `${occ} 第 ${tap + 1} 下沒回話`);
            }
        }
        svc.close();
    });

    suite.test('路人泡泡最多兩行：8 種職業的台詞，橫屏與直屏都排成 2 行以內', () => {
        const cases: { w: number; font: number }[] = [
            { w: 1280, font: CFG.fontPx.landscape },
            { w: 720, font: CFG.fontPx.portrait },
        ];
        for (const occ of EIGHT) {
            const file = JSON.parse(fs.readFileSync(path.join(POOL_DIR, `${occ}.json`), 'utf8')) as { lines: Record<string, Record<string, Record<string, string[]>>> };
            for (const pers of Object.keys(file.lines)) {
                for (const mood of Object.keys(file.lines[pers])) {
                    for (const kind of Object.keys(file.lines[pers][mood])) {
                        for (const text of file.lines[pers][mood][kind]) {
                            for (const c of cases) {
                                const size = bubbleSize(text, c.font, c.w);
                                const rows = Math.round((size.h - size.pad * 2) / size.lineHeight);
                                assert.isTrue(rows <= 2, `${occ} 一句排成 ${rows} 行：${text}`);
                            }
                        }
                    }
                }
            }
        }
    });

    return suite;
}
