import { migratePlayerSaveRaw } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

export function createPlayerSaveLineageMigrationSuite(): TestSuite {
    const suite = new TestSuite('PlayerSaveLineageMigration');

    suite.test('1.0.0 舊存檔遷移至 1.1.0：舊父母改傳承師、舊世家改師門、刪 originalSurname 前先回填', () => {
        const legacySave: Record<string, unknown> = {
            schemaVersion: 1,
            saveVersion: '1.0.0',
            clans: [{ id: 'clan_zhao', name: '趙氏' }],
            children: [
                {
                    id: 'child_001',
                    surname: '張',
                    originalSurname: '趙',
                    fatherId: 'zhao_yun',
                    motherId: 'ma_yunlu',
                    clanId: 'clan_zhao',
                    clanName: '趙氏世家',
                },
                {
                    id: 'child_002',
                    surname: '劉',
                    parentIds: ['liu_bei', 'sun_shangxiang'],
                    nobleHouse: '劉氏宗親',
                },
            ],
        };

        const migrated = migratePlayerSaveRaw(legacySave);

        assert.equals(migrated.saveVersion, SAVE_VERSION_LATEST, 'saveVersion 應升級為最新');
        assert.equals(migrated.clans, undefined, '舊 clans 欄位應已清除');
        assert.isTrue(Array.isArray(migrated.shimens), '應遷移至 shimens');

        const children = migrated.children as Record<string, unknown>[];
        assert.equals(children[0].surname, '趙', 'originalSurname 應先回填至 surname');
        assert.equals(children[0].originalSurname, undefined, 'originalSurname 應被刪除');
        assert.equals(JSON.stringify(children[0].mentorIds), JSON.stringify(['zhao_yun', 'ma_yunlu']), '舊父母應遷移為 mentorIds');
        assert.equals(children[0].shimenId, 'clan_zhao', 'clanId 應遷移為 shimenId');
        assert.equals(children[0].shimenName, '趙氏世家', 'clanName 應遷移為 shimenName');
        assert.equals(children[0].clanId, undefined, '舊 clanId 應刪除');
        assert.equals(children[0].clanName, undefined, '舊 clanName 應刪除');

        assert.equals(children[1].surname, '劉', '無 originalSurname 時保留原 surname');
        assert.equals(JSON.stringify(children[1].mentorIds), JSON.stringify(['liu_bei', 'sun_shangxiang']), 'parentIds 應遷移為 mentorIds');
        assert.equals(children[1].shimenName, '劉氏宗親', 'nobleHouse 應遷移為 shimenName');
        assert.equals(children[1].nobleHouse, undefined, '舊 nobleHouse 應刪除');
    });

    suite.test('已是 1.1.0 的新存檔不重複修改', () => {
        const modernSave: Record<string, unknown> = {
            schemaVersion: 1,
            saveVersion: '1.1.0',
            shimens: [{ id: 'shimen_1', name: '張氏武藝會' }],
            children: [
                {
                    id: 'child_003',
                    surname: '趙',
                    mentorIds: ['zhang_fei'],
                    shimenId: 'shimen_1',
                    shimenName: '張氏武藝會',
                },
            ],
        };

        const migrated = migratePlayerSaveRaw(modernSave);
        assert.equals(migrated.saveVersion, SAVE_VERSION_LATEST, '1.1.0 存檔經 1.2.0 步驟升到最新版，血緣內容不變');
        const children = migrated.children as Record<string, unknown>[];
        assert.equals(children[0].surname, '趙');
        assert.equals(JSON.stringify(children[0].mentorIds), JSON.stringify(['zhang_fei']));
        assert.equals(children[0].shimenName, '張氏武藝會');
    });

    suite.test('1.0.0 舊存檔的 roster（武將名冊）逐筆遷移：舊父母改傳承師、舊世家改師門、刪 originalSurname 前先回填', () => {
        const legacySave: Record<string, unknown> = {
            schemaVersion: 1,
            saveVersion: '1.0.0',
            roster: [
                { id: 'child_010', surname: '張', originalSurname: '趙', fatherId: 'zhao_yun', motherId: 'ma_yunlu', clanId: 'clan_zhao', clanName: '趙氏世家' },
                { id: 'gen_020', surname: '關', parentIds: ['guan_yu', 'liu_bei'], nobleHouse: '關氏宗親' },
                { id: 'gen_030', surname: '劉', mentorIds: ['liu_bei'] },
            ],
        };

        const migrated = migratePlayerSaveRaw(legacySave);
        assert.equals(migrated.saveVersion, SAVE_VERSION_LATEST, 'saveVersion 應升級為最新');

        const roster = migrated.roster as Record<string, unknown>[];
        assert.equals(roster[0].surname, '趙', 'roster originalSurname 應先回填至 surname');
        assert.equals(roster[0].originalSurname, undefined, 'roster originalSurname 應被刪除');
        assert.equals(JSON.stringify(roster[0].mentorIds), JSON.stringify(['zhao_yun', 'ma_yunlu']), 'roster fatherId/motherId 應遷移為 mentorIds');
        assert.equals(roster[0].shimenId, 'clan_zhao', 'roster clanId 應遷移為 shimenId');
        assert.equals(roster[0].shimenName, '趙氏世家', 'roster clanName 應遷移為 shimenName');
        assert.equals(roster[0].clanId, undefined, 'roster 舊 clanId 應刪除');

        assert.equals(JSON.stringify(roster[1].mentorIds), JSON.stringify(['guan_yu', 'liu_bei']), 'roster parentIds 應遷移為 mentorIds');
        assert.equals(roster[1].shimenName, '關氏宗親', 'roster nobleHouse 應遷移為 shimenName');
        assert.equals(roster[1].nobleHouse, undefined, 'roster 舊 nobleHouse 應刪除');

        assert.equals(JSON.stringify(roster[2].mentorIds), JSON.stringify(['liu_bei']), '已有 mentorIds 的武將保持不變');
    });

    suite.test('1.0.0 舊存檔的 nurture（培育會話）內舊血緣欄位要遷移', () => {
        const legacySave: Record<string, unknown> = {
            schemaVersion: 1,
            saveVersion: '1.0.0',
            roster: [],
            nurture: {
                sessions: [
                    { sessionId: 's1', childId: 'child_010', fatherId: 'zhao_yun', motherId: 'ma_yunlu', clanId: 'clan_zhao', clanName: '趙氏世家', round: 3 },
                ],
                admission: { season: -1, used: 0 },
                graduationRecords: [{ childId: 'child_010', fatherId: 'zhao_yun', clanName: '趙氏世家' }],
            },
        };

        const migrated = migratePlayerSaveRaw(legacySave);
        const nurture = migrated.nurture as Record<string, unknown>;
        const sessions = nurture.sessions as Record<string, unknown>[];
        assert.equals(sessions[0].round, 3, '非血緣欄位保留');
        assert.equals(JSON.stringify(sessions[0].mentorIds), JSON.stringify(['zhao_yun', 'ma_yunlu']), 'nurture session 父母應遷移為 mentorIds');
        assert.equals(sessions[0].shimenName, '趙氏世家', 'nurture session clanName 應遷移為 shimenName');
        assert.equals(sessions[0].clanId, undefined, 'nurture session 舊 clanId 應刪除');

        const records = nurture.graduationRecords as Record<string, unknown>[];
        assert.equals(records[0].shimenName, '趙氏世家', 'graduationRecords clanName 應遷移為 shimenName');
        assert.equals(records[0].clanName, undefined, 'graduationRecords 舊 clanName 應刪除');
    });

    suite.test('1.1.0 但仍含舊血緣欄位（#2898 漏轉）的存檔：版號不觸發遷移，仍要掃舊欄位，且重跑冪等', () => {
        const dir = path.resolve(__dirname, 'fixtures/save-migrations/1.1.0-stale-legacy');
        const before = JSON.parse(fs.readFileSync(path.join(dir, 'before.json'), 'utf8')) as Record<string, unknown>;
        const after = JSON.parse(fs.readFileSync(path.join(dir, 'after.json'), 'utf8')) as Record<string, unknown>;
        const migrated = migratePlayerSaveRaw(before);
        assert.equals(JSON.stringify(migrated), JSON.stringify(after), '結果應與 after.json 相同');
        assert.equals(JSON.stringify(migratePlayerSaveRaw(migrated)), JSON.stringify(migrated), '重跑應冪等');
        const roster = migrated.roster as Record<string, unknown>[];
        assert.equals(roster[0].surname, '趙', 'originalSurname 應回填');
        assert.equals(roster[0].originalSurname, undefined);
        assert.equals(roster[0].clanName, undefined, '舊 clanName 應刪除');
        assert.equals(roster[0].shimenName, '趙氏世家');
        const sessions = (migrated.nurture as { sessions: Record<string, unknown>[] }).sessions;
        assert.equals(sessions[0].clanId, undefined, 'nurture 舊 clanId 應刪除');
        assert.equals(sessions[0].shimenId, 'clan_zhao');
    });

    return suite;
}
