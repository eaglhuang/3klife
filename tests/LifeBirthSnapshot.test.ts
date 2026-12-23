import * as fs from 'fs';
import * as path from 'path';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PLAYER_SAVE_KEY, PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { encodeNewbornSnapshot, formulaNewbornSource, NEWBORN_SNAPSHOT_LENGTH, restoreNewborn } from '../assets/scripts/shared/LifeNewborn';
import {
    ENCOUNTER_LOG_LIMIT, LIFE_BYTES_LIMIT, LIFE_BYTES_START, NEWBORN_SNAPSHOT_LIMIT, isVitalRelation, putNewbornSnapshot, readLifeEncounters, readLifeProfile, readNewbornSnapshot,
    recordLifeEncounters, updateLifeProfile, type LifeProfileState,
} from '../assets/scripts/shared/LifeProfileStore';
import { TestSuite, assert } from './TestRunner';

const parents = (power: number) => [
    { id: 'guan-yu', templateId: 'guan-yu', name: '關羽', faction: 'player', age: 30, status: 'Active', str: power, int: power, pol: power, cha: power, gender: '男' },
    { id: 'diao-chan', templateId: 'diao-chan', name: '貂蟬', faction: 'player', age: 25, status: 'Active', str: power, int: power, pol: power, cha: power, gender: '女' },
];

type Priv = {
    _roster: { replaceAll(list: unknown[]): void };
    _noteLifeBirths(b: Array<{ parentA: string; parentB: string; childId: string }>): void;
};

function start(seed: number, adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession(seed);
    session.setSaveService(new PlayerSaveService(adapter));
    return session;
}

export function createLifeBirthSnapshotSuite(): TestSuite {
    const suite = new TestSuite('LifeBirthSnapshot');
    const birth = [{ parentA: 'guan-yu', parentB: 'diao-chan', childId: 'child-a' }];

    suite.test('快照 11 字元，還原和出生時一樣', () => {
        for (let i = 0; i < 100; i++) {
            const id = `child-${i}`;
            const bio = formulaNewbornSource.plan({ childId: id, seed: id, father: { str: 40 + (i % 60), cha: 90 }, mother: { int: 95 } });
            const code = encodeNewbornSnapshot(bio);
            assert.equals(NEWBORN_SNAPSHOT_LENGTH, code.length, id);
            assert.equals(JSON.stringify(bio), JSON.stringify(restoreNewborn(id, code)), id);
        }
        assert.equals(null, restoreNewborn('x', 'bad'), '壞資料');
    });

    suite.test('出生和快照同一次存檔寫入；父母之後變強，孩子天生個性不變', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = start(81, adapter);
        session.startNewGame(81);
        await session.save();
        const priv = session as unknown as Priv;
        priv._roster.replaceAll(parents(60));
        const stored = async () => (await adapter.get<{ lifeProfile?: { n?: string; p?: unknown } }>(PLAYER_SAVE_KEY))?.lifeProfile;
        priv._noteLifeBirths(birth);
        assert.equals(undefined, (await stored())?.n, '出生本身不另外存');
        await session.save();
        const after = await stored();
        assert.isTrue(!!after?.n && !!after.p, '快照和父母的生子大事一起寫入');
        const born = JSON.stringify(session.newbornBioOf('child-a'));
        const again = start(82, adapter);
        assert.isTrue(await again.load(), '讀得回');
        (again as unknown as Priv)._roster.replaceAll(parents(100));
        assert.equals(born, JSON.stringify(again.newbornBioOf('child-a')), '不變');
    });

    suite.test('舊存檔沒快照：即時照父母算，不回填', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = start(83, adapter);
        session.startNewGame(83);
        const child = { id: 'child-old', templateId: 'child-old', name: '舊', faction: 'player', age: 3, status: 'Active', fatherId: 'guan-yu', motherId: 'diao-chan' };
        const priv = session as unknown as Priv;
        priv._roster.replaceAll([...parents(60), child]);
        const weak = JSON.stringify(session.newbornBioOf('child-old')!.innate);
        priv._roster.replaceAll([...parents(100), child]);
        assert.isTrue(weak !== JSON.stringify(session.newbornBioOf('child-old')!.innate), '照現在的父母');
        await session.save();
        assert.equals(undefined, (await adapter.get<{ lifeProfile?: { n?: string } }>(PLAYER_SAVE_KEY))?.lifeProfile?.n, '不回填');
        assert.equals(null, session.newbornBioOf('nobody'), '不是誰的孩子');
    });

    suite.test('300 位＋32 位快照＋撞上紀錄不超過 36 KB，重要關係都在；超過 32 位丟最舊', () => {
        const ids = (JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/generals.json'), 'utf8')) as Array<{ id: string }>).map((g) => g.id);
        const all = ids.concat(Array.from({ length: 300 - ids.length }, (_, i) => `life-child-${i}`));
        const traits = ['work', 'martial', 'study', 'social', 'fun', 'family', 'adventure', 'rest'] as const;
        const s: LifeProfileState = {};
        const vital: Array<[string, string]> = [];
        // 壓縮前寫進去的重要關係（結義、結親、血緣深仇）；之後必須一筆不少、內容一樣
        const vitalIn: string[][] = [];
        all.forEach((id, i) => {
            updateLifeProfile(s, id, 'fine', (p) => {
                traits.forEach((t, k) => { p.traits[t] = ((i + k) % 40) - 20 || 5; });
                p.job = 'warrior';
                p.skills = ['cooking', 'fishing', 'calligraphy'];
                for (let k = 0; k < 12; k++) p.relations.push({ target: ids[(i * 7 + k * 13 + 1) % ids.length], kind: k === 0 ? 'sworn' : k === 1 ? 'married' : k === 2 ? 'grudge' : 'companion', strength: k === 2 ? -100 : 55, cause: k === 2 ? 'B' : 'N', season: 12 });
                for (let k = 0; k < 16; k++) p.events.push({ type: 'defeat', season: k, target: ids[(i + k * 3 + 2) % ids.length] });
            });
            for (const k of [0, 1, 2]) vital.push([id, ids[(i * 7 + k * 13 + 1) % ids.length]]);
            vitalIn.push([0, 1, 2].map((k) => `${ids[(i * 7 + k * 13 + 1) % ids.length]}|${k === 0 ? 'sworn' : k === 1 ? 'married' : 'grudge'}|${k === 2 ? -100 : 55}|${k === 2 ? 'B' : 'N'}`));
        });
        recordLifeEncounters(s, Array.from({ length: ENCOUNTER_LOG_LIMIT }, (_, i) => ({ selfId: all[299 - i], enemyId: all[i], day: 9000 + i, period: 'night' as const, season: 40 })), 40, 9100);
        const kids = Array.from({ length: NEWBORN_SNAPSHOT_LIMIT + 3 }, (_, i) => `child-zhang-fei-xiahou-shi-${i}`);
        for (const id of kids) putNewbornSnapshot(s, id, 'abcdefgh0zz');
        const size = JSON.stringify(s.lifeProfile).length + s.lordDict!.length;
        console.log(`[life-capacity] 300 位＋${NEWBORN_SNAPSHOT_LIMIT} 位快照 ${size}`);
        assert.isTrue(size <= 35364 && LIFE_BYTES_START === 35364 && LIFE_BYTES_LIMIT === 36864, `${size}`);
        assert.isTrue(kids.slice(3).every((id) => readNewbornSnapshot(s, id) === 'abcdefgh0zz'), '最新 32 位都在');
        assert.equals(null, readNewbornSnapshot(s, kids[0]), '最舊的丟掉');
        assert.isTrue(vital.every(([id, target]) => readLifeProfile(s, id)!.relations.some((r) => r.target === target && !r.brief)), '深仇、血緣、結義、結親都在');
        const vitalOut = all.map((id) => readLifeProfile(s, id)!.relations.filter(isVitalRelation).map((r) => `${r.target}|${r.kind}|${r.strength}|${r.cause}`));
        assert.equals(JSON.stringify(vitalIn), JSON.stringify(vitalOut), '重要關係筆數與壓縮前完全相同');
        assert.equals(ENCOUNTER_LOG_LIMIT, readLifeEncounters(s).length, '撞上紀錄不丟');
        updateLifeProfile(s, all[0], 'fine', (p) => { p.job = 'x'; });
        assert.equals('abcdefgh0zz', readNewbornSnapshot(s, kids[5]), '寫檔案不丟快照');
    });

    return suite;
}
