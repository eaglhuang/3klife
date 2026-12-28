import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { buildRematchEncounter, parseRematchId, rematchBaseId, rematchIdFor, type RematchBase, type RematchConfig } from '../assets/scripts/core/systems/StageRematch';
import { buildStageChainNodes, stageChapterOf } from '../assets/scripts/core/systems/StageChainNodes';

const load = <T>(name: string): T => JSON.parse(readFileSync(join(__dirname, `../assets/resources/data/${name}.json`), 'utf8')) as T;

export function createStageRematchSuite(): TestSuite {
    const suite = new TestSuite('StageRematch');
    const config = load<RematchConfig>('stage-rematch');
    const encounters = load<{ encounters: RematchBase[] }>('encounters').encounters;
    const six = load<{ stageOrder: string[] }>('stage-season-schedule').stageOrder;
    const generals = load<{ id: string; age?: number }[] | { generals: { id: string; age?: number }[] }>('generals');
    const byId = new Map((Array.isArray(generals) ? generals : generals.generals).map((g) => [g.id, g]));
    const at = (year: number, season: number, cleared: Set<string>, unavailable = new Set<string>()) =>
        rematchIdFor({ config, year, season, totalSeasons: (year - 1) * 4 + season - 1, cleared, unavailable });

    suite.test('敵將池：六關齊、每位在武將表且成年', () => {
        assert.equals(six.join(), config.stages.map((s) => s.stageId).join());
        for (const stage of config.stages) for (const enemy of stage.enemies) {
            assert.isTrue((byId.get(enemy.generalId)?.age ?? 0) >= 18, enemy.generalId);
        }
    });

    suite.test('第 4 年冬起、六關全破才出現；第 5～10 年每季都有、相鄰兩季不同關', () => {
        const cleared = new Set(six);
        assert.equals(null, at(4, 3, cleared));
        assert.isTrue(at(4, 4, cleared) !== null);
        assert.equals(null, at(5, 1, new Set(six.slice(1))));
        let previous = '';
        for (let year = 5; year <= 10; year++) for (let season = 1; season <= 4; season++) {
            const id = at(year, season, cleared)!;
            assert.isTrue(!!id, `${year}-${season}`);
            assert.isTrue(rematchBaseId(id) !== previous, id);
            previous = rematchBaseId(id);
        }
    });

    suite.test('打贏當季不再出現、下一季照出；已入冊或在押的敵將不上場', () => {
        const id = at(5, 1, new Set(six))!;
        const won = new Set([...six, id]);
        assert.equals(null, at(5, 1, won));
        assert.isTrue(at(5, 2, won) !== null);
        const enemy = parseRematchId(id)!.enemyGeneralId;
        const other = at(5, 1, new Set(six), new Set([enemy]))!;
        assert.isTrue(parseRematchId(other)!.enemyGeneralId !== enemy);
    });

    suite.test('同一 id 套出的結果固定，不帶連環破與俘虜，不算章節', () => {
        const id = at(6, 2, new Set(six))!;
        const one = buildRematchEncounter(id, encounters, config)!;
        assert.equals(JSON.stringify(one), JSON.stringify(buildRematchEncounter(id, encounters, config)));
        assert.equals(undefined, one.chainId);
        assert.equals(undefined, one.captiveGeneralIds);
        const base = encounters.find((e) => e.id === rematchBaseId(id))!;
        assert.equals(base.enemyInitialDeployment!.map((d) => d.lane).join(), one.enemyInitialDeployment!.map((d) => d.lane).join());
        assert.equals(stageChapterOf(buildStageChainNodes(encounters as never), 'encounter-001'), stageChapterOf(buildStageChainNodes(encounters as never), rematchBaseId('encounter-001')));
        assert.equals(null, buildRematchEncounter('encounter-001', encounters, config));
        assert.equals('encounter-001', rematchBaseId('encounter-001'));
    });

    suite.test('指定季的覆寫生效；指定敵將已入冊時退回輪替；覆寫敵將都是成年武將', () => {
        for (const o of Object.values(config.overrides ?? {})) if (o.enemy) assert.isTrue((byId.get(o.enemy)?.age ?? 0) >= 18, o.enemy);
        const cleared = new Set(six);
        const at15 = (un: string[] = []) => rematchIdFor({ config, year: 4, season: 4, totalSeasons: 15, cleared, unavailable: new Set(un) })!;
        assert.equals('guan-yu', parseRematchId(at15())!.enemyGeneralId);
        assert.equals('pang-de', parseRematchId(at15(['guan-yu']))!.enemyGeneralId);
        assert.equals('FOG', buildRematchEncounter('rematch~16~theme-night-ruxu~li-dian', encounters, config)!.weather);
        const cavalry = buildRematchEncounter('rematch~29~theme-ambush-bowang~wei-yan', encounters, config)!;
        assert.isTrue(cavalry.enemyInitialDeployment!.every((d) => d.type === 'cavalry'));
    });

    return suite;
}
