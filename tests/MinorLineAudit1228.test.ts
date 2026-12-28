// @spec-source → 兒童內容稽核 1228：未成年不得碰到酒、賭、曖昧、婚嫁相關文字（學府校園事件、打工小事、短劇、指引與晉升文案）
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { isMarkedLine } from '../assets/scripts/core/systems/AdultGate';

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf-8');
const strings = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
    else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach((x) => strings(x, out));
    return out;
};

export function createMinorLineAudit1228Suite(): TestSuite {
    const suite = new TestSuite('MinorLineAudit1228（兒童內容稽核）');

    suite.test('學府校園事件 academy-campus-events.json 不含酒、賭、曖昧、婚嫁字句', () => {
        const campus = JSON.parse(read('assets/resources/data/academy-campus-events.json'));
        const hit = strings(campus).filter((s) => isMarkedLine(s));
        assert.isTrue(hit.length === 0, `學府校園事件命中標記句：${hit.join(' / ')}`);
    });

    suite.test('指引卡與晉升文案（battle.guide.*、ui.officer.promotion.*、copy.tutorial.guide、晉升相關）不含標記句', () => {
        const zh = JSON.parse(read('assets/resources/i18n/zh-TW.json')) as Record<string, unknown>;
        const pat = /^(battle\.guide\.|ui\.officer\.promotion\.|copy\.tutorial\.guide|ui\.seasonNews\.item\.promotion|battle\.deploy\.how\.promote|ui\.academy\.chronicle\.(kind|desc)\.(luoyang_promote|ly_promote))/;
        const keys = Object.keys(zh).filter((k) => pat.test(k));
        assert.isTrue(keys.length >= 20, `找不到指引／晉升文案鍵（只找到 ${keys.length} 個）`);
        const hit = keys.filter((k) => strings(zh[k]).some((s) => isMarkedLine(s)));
        assert.isTrue(hit.length === 0, `指引／晉升文案命中標記句：${hit.join(', ')}`);
    });

    suite.test('打工小事 general-work-events-81.json：命中標記字的（工名或文字）只能落在成人限定場景的工作', () => {
        const work = JSON.parse(read('assets/resources/data/life-general-work.json'));
        const events = JSON.parse(read('assets/resources/data/general-work-events-81.json')).items as { job: string; title: string; summary: string; id: string }[];
        const adultScenes: string[] = work.adultOnlyScenes;
        const jobIdOf: Record<string, string> = {};
        Object.entries(work.jobNames as Record<string, string>).forEach(([id, zh]) => { jobIdOf[zh] = id; });
        const bad: string[] = [];
        for (const e of events) {
            if (!isMarkedLine(`${e.job}`) && !isMarkedLine(e.title) && !isMarkedLine(e.summary)) continue;
            const jobId = jobIdOf[e.job];
            const scene = jobId ? work.jobs[jobId]?.sceneId : undefined;
            if (!scene || !adultScenes.includes(scene)) bad.push(e.id);
        }
        assert.isTrue(bad.length === 0, `成人限定以外的工作命中標記字：${bad.join(', ')}`);
    });

    suite.test('短劇 life-theater-lines.json 的演員只取成人（theaterFree 以 isAdultId 過濾）', () => {
        const src = read('assets/scripts/ui/life/cocos/LifeStoryHost.ts');
        assert.isTrue(/private theaterFree\([^)]*\)[^{]*\{[^}]*isAdultId\(a\.realId\)/.test(src), 'LifeStoryHost.theaterFree 必須以 isAdultId(a.realId) 過濾演員');
    });

    suite.test('短劇含標記字的句子在 life-theater-lines.json 內確實存在（稽核基準，避免資料悄悄改掉而測試失真）', () => {
        const lines = JSON.parse(read('assets/resources/data/life-theater-lines.json')).lines as Record<string, Record<string, string>>;
        const marked = Object.keys(lines).filter((k) => strings(lines[k]).some((s) => isMarkedLine(s)));
        assert.isTrue(marked.length > 0, '預期有含酒字的短劇句（稽核基準），目前為 0');
    });

    return suite;
}
