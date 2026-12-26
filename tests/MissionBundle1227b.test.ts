/**
 * 任務合併檔（1227-b）：內容和小檔一致；載入器只讀合併檔，缺筆或沒有合併檔時照舊逐檔讀。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { loadMissionDataBundle } from '../assets/scripts/core/mission/MissionLoader';

const root = path.resolve(__dirname, '../assets/resources');
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(root, `${p}.json`), 'utf8'));

async function load(edit: (p: string, data: any) => unknown = (_p, d) => d) {
    const asked: string[] = [];
    const loaded = await loadMissionDataBundle(async (p) => { asked.push(p); return edit(p, read(p)); });
    return { asked, loaded };
}

export function createMissionBundle1227bSuite(): TestSuite {
    const suite = new TestSuite('MissionBundle 任務定義合併檔（1227-b）');

    suite.test('合併檔和 mission-index 列的小檔完全一致（過期就重跑 build-mission-bundle.js）', () => {
        const bundle = read('data/mission-defs-bundle');
        const entries: Array<{ path: string }> = read('data/mission-index').defs;
        assert.equals(entries.length, Object.keys(bundle.defs).length);
        for (const e of entries) {
            assert.equals(JSON.stringify(read(`data/${e.path.replace(/\.json$/, '')}`)), JSON.stringify(bundle.defs[e.path]), e.path);
        }
    });

    suite.test('有合併檔：不讀任何小檔，結果和逐檔讀一樣', async () => {
        const a = await load();
        const b = await load((p, d) => { if (p === 'data/mission-defs-bundle') throw new Error('none'); return d; });
        assert.isTrue(a.loaded.ok && b.loaded.ok);
        assert.isFalse(a.asked.some((p) => p.startsWith('data/missions/')));
        assert.isTrue(b.asked.some((p) => p.startsWith('data/missions/')));
        assert.equals(JSON.stringify(b.loaded), JSON.stringify(a.loaded));
    });

    suite.test('合併檔缺一筆：只補讀那一筆', async () => {
        const first: string = read('data/mission-index').defs[0].path;
        const r = await load((p, d) => { if (p === 'data/mission-defs-bundle') delete d.defs[first]; return d; });
        assert.equals(`data/${first.replace(/\.json$/, '')}`, r.asked.filter((p) => p.startsWith('data/missions/')).join(','));
        assert.isTrue(r.loaded.ok);
    });

    return suite;
}
