// @spec-source → 武將台詞系統（PROG-2-9964）；好感段台詞（PROG-2-11236）
/**
 * AffinityLineService.test.ts — 好感段台詞：資料完整性（每武將每段句數、四語系一致、任務台詞）、
 * 段門檻對應（友誼值 → 段）、懶載入／語系退回／連點避開上一句／釋放。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    AFFINITY_LINE_LOCALES,
    AFFINITY_MISSION_KINDS,
    AFFINITY_STAGED_KINDS,
    AFFINITY_STAGES,
    AffinityLineService,
    affinityLinePath,
    affinityStageOf,
    type AffinityMissionFile,
    type AffinityStagedFile,
    type AffinityStageTable,
} from '../assets/scripts/core/dialogue/AffinityLineService';
import type { LobbyLineLoader } from '../assets/scripts/core/dialogue/LobbyLineService';
import { TestSuite, assert } from './TestRunner';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const ROOT = path.join(DATA, 'affinity-lines');
const STAGE_TABLE: AffinityStageTable = (JSON.parse(fs.readFileSync(path.join(DATA, 'affinity-line-stages.json'), 'utf8')) as { stages: AffinityStageTable }).stages;

function readStaged(locale: string, kind: string): AffinityStagedFile {
    return JSON.parse(fs.readFileSync(path.join(ROOT, locale, `${kind}.json`), 'utf8')) as AffinityStagedFile;
}
function readMission(locale: string, kind: string): AffinityMissionFile {
    return JSON.parse(fs.readFileSync(path.join(ROOT, locale, `${kind}.json`), 'utf8')) as AffinityMissionFile;
}

/** 每段句數的基準（與底稿一致）：greet 3、request 2、thanks 2；任務完成 3、失敗 2 */
const STAGED_COUNT: Record<string, number> = { greet: 3, request: 2, thanks: 2 };
const MISSION_COUNT: Record<string, number> = { mission_done: 3, mission_fail: 2 };

class FakeLoader implements LobbyLineLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, unknown>) {}
    async load(p: string): Promise<unknown | null> {
        const data = this._files[p];
        if (!data) return null;
        this.loaded.push(p);
        return data;
    }
    release(p: string): void { this.released.push(p); }
}

function seqRandom(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

export function createAffinityLineServiceSuite(): TestSuite {
    const suite = new TestSuite('AffinityLineService (好感段台詞 PROG-2-11236)');

    suite.test('資料：每位武將每段句數正確（greet 3／request 2／thanks 2）', () => {
        for (const kind of AFFINITY_STAGED_KINDS) {
            const file = readStaged('zh-TW', kind);
            const ids = Object.keys(file);
            assert.isTrue(ids.length >= 235, `武將數 ${ids.length}`);
            for (const gid of ids) {
                for (const stage of AFFINITY_STAGES) {
                    const lines = file[gid][stage];
                    assert.isTrue(Array.isArray(lines), `${gid}/${kind}/${stage} 應為陣列`);
                    assert.equals(STAGED_COUNT[kind], lines!.length, `${gid}/${kind}/${stage} 句數錯誤`);
                    for (const line of lines!) assert.isTrue(typeof line === 'string' && line.trim().length > 0, `${gid}/${kind}/${stage} 有空句`);
                }
            }
        }
    });

    suite.test('資料：任務完成／失敗句數正確（3／2）', () => {
        for (const kind of AFFINITY_MISSION_KINDS) {
            const file = readMission('zh-TW', kind);
            const ids = Object.keys(file);
            assert.isTrue(ids.length >= 235, `武將數 ${ids.length}`);
            for (const gid of ids) {
                assert.equals(MISSION_COUNT[kind], file[gid].length, `${gid}/${kind} 句數錯誤`);
            }
        }
    });

    suite.test('資料：四語系武將集合與每段句數一致', () => {
        for (const kind of AFFINITY_STAGED_KINDS) {
            const base = readStaged('zh-TW', kind);
            const baseIds = Object.keys(base).sort();
            for (const locale of AFFINITY_LINE_LOCALES) {
                const file = readStaged(locale, kind);
                assert.equals(baseIds.join(','), Object.keys(file).sort().join(','), `${locale}/${kind} 武將集合不同`);
                for (const gid of baseIds) {
                    for (const stage of AFFINITY_STAGES) {
                        assert.equals(base[gid][stage]!.length, file[gid][stage]!.length, `${locale}/${kind}/${gid}/${stage} 句數不同`);
                    }
                }
            }
        }
        for (const kind of AFFINITY_MISSION_KINDS) {
            const base = readMission('zh-TW', kind);
            for (const locale of AFFINITY_LINE_LOCALES) {
                const file = readMission(locale, kind);
                assert.equals(Object.keys(base).length, Object.keys(file).length, `${locale}/${kind} 武將數不同`);
                for (const gid of Object.keys(base)) {
                    assert.equals(base[gid].length, file[gid].length, `${locale}/${kind}/${gid} 句數不同`);
                }
            }
        }
    });

    suite.test('門檻：友誼值對應段（−100 陌生、20 熟識、60 好友、80 摯友至交；邊界含下限）', () => {
        assert.equals('stranger', affinityStageOf(-100, STAGE_TABLE));
        assert.equals('stranger', affinityStageOf(19, STAGE_TABLE));
        assert.equals('acquaint', affinityStageOf(20, STAGE_TABLE));
        assert.equals('acquaint', affinityStageOf(59, STAGE_TABLE));
        assert.equals('friend', affinityStageOf(60, STAGE_TABLE));
        assert.equals('friend', affinityStageOf(79, STAGE_TABLE));
        assert.equals('close', affinityStageOf(80, STAGE_TABLE));
        assert.equals('close', affinityStageOf(100, STAGE_TABLE));
    });

    suite.test('門檻表亂序或空表仍正確（取不超過友誼值的最高段）', () => {
        const shuffled: AffinityStageTable = [
            { id: 'close', minFriendship: 80 },
            { id: 'stranger', minFriendship: -100 },
            { id: 'friend', minFriendship: 60 },
            { id: 'acquaint', minFriendship: 20 },
        ];
        assert.equals('friend', affinityStageOf(70, shuffled));
        assert.equals('stranger', affinityStageOf(70, []));
    });

    suite.test('路徑：好感檔位於 data/affinity-lines/<語系>/<kind>', () => {
        assert.equals('data/affinity-lines/en/greet', affinityLinePath('en', 'greet'));
        assert.equals('data/affinity-lines/zh-TW/mission_fail', affinityLinePath('zh-TW', 'mission_fail'));
    });

    suite.test('pick 依友誼段取句；未載入或武將無句時回 null', async () => {
        const loader = new FakeLoader({
            'data/affinity-lines/en/greet': { 'da-qiao': { stranger: ['陌生'], acquaint: ['熟'], friend: ['好友'], close: ['摯友'] } },
        });
        const svc = new AffinityLineService({ loader, locale: () => 'en', stages: STAGE_TABLE, random: () => 0 });
        assert.equals(null, svc.pick('da-qiao', 'greet', 50));
        assert.isTrue(await svc.ensure('greet'));
        assert.equals('陌生', svc.pick('da-qiao', 'greet', 0)?.text ?? '');
        assert.equals('熟', svc.pick('da-qiao', 'greet', 20)?.text ?? '');
        assert.equals('好友', svc.pick('da-qiao', 'greet', 60)?.text ?? '');
        assert.equals('摯友', svc.pick('da-qiao', 'greet', 90)?.text ?? '');
        assert.equals(null, svc.pick('nobody', 'greet', 90));
    });

    suite.test('任務完成／失敗用武將句表，不看友誼段', async () => {
        const loader = new FakeLoader({ 'data/affinity-lines/zh-TW/mission_done': { 'lu-bu': ['辦成了'] } });
        const svc = new AffinityLineService({ loader, locale: () => 'zh-TW', stages: STAGE_TABLE, random: () => 0 });
        await svc.ensure('mission_done');
        assert.equals('辦成了', svc.pick('lu-bu', 'mission_done', -100)?.text ?? '');
        assert.equals('辦成了', svc.pick('lu-bu', 'mission_done', 100)?.text ?? '');
    });

    suite.test('語系缺檔退回 zh-TW；同檔不重複載入', async () => {
        const loader = new FakeLoader({ 'data/affinity-lines/zh-TW/thanks': { 'da-qiao': { stranger: ['謝'], acquaint: ['謝'], friend: ['謝'], close: ['謝'] } } });
        const svc = new AffinityLineService({ loader, locale: () => 'ja', stages: STAGE_TABLE });
        assert.isTrue(await svc.ensure('thanks'));
        await svc.ensure('thanks');
        assert.equals(1, loader.loaded.length);
        assert.equals('謝', svc.pick('da-qiao', 'thanks', 0)?.text ?? '');
    });

    suite.test('連點避開上一句（有第二句可選時）', async () => {
        const loader = new FakeLoader({ 'data/affinity-lines/en/greet': { 'da-qiao': { stranger: ['a', 'b', 'c'], acquaint: [], friend: [], close: [] } } });
        const svc = new AffinityLineService({ loader, locale: () => 'en', stages: STAGE_TABLE, random: seqRandom([0, 0]) });
        await svc.ensure('greet');
        const first = svc.pick('da-qiao', 'greet', 0, null);
        const second = svc.pick('da-qiao', 'greet', 0, first?.lineId ?? null);
        assert.isTrue(first?.lineId !== second?.lineId);
    });

    suite.test('releaseAll 釋放已載入檔，之後 pick 回 null', async () => {
        const loader = new FakeLoader({ 'data/affinity-lines/en/request': { 'da-qiao': { stranger: ['請'], acquaint: [], friend: [], close: [] } } });
        const svc = new AffinityLineService({ loader, locale: () => 'en', stages: STAGE_TABLE });
        await svc.ensure('request');
        svc.releaseAll();
        assert.equals(1, loader.released.length);
        assert.equals(null, svc.pick('da-qiao', 'request', 0));
    });

    return suite;
}
