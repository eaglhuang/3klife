/** 送伺服器前的頂層欄位過濾（v64 伺服器白名單）：未支援欄位不送、本機照存；新增存檔欄位忘了登記就紅 */
import * as fs from 'fs';
import * as path from 'path';
import { SERVER_SAVE_ROOTS, SEND_UNKNOWN_ROOTS_TO_SERVER, unknownServerRoots } from '../assets/scripts/core/systems/SyncServerRoots';
import { assert, TestSuite } from './TestRunner';

const source = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts', rel), 'utf8');

/** 存檔快照介面的頂層欄位名（讀原始碼，不載入 cc） */
function snapshotRoots(): string[] {
    const lines = source('core/services/PlayerSaveService.ts').split('\n');
    const start = lines.findIndex((l) => l.startsWith('export interface PlayerSaveSnapshot'));
    const out: string[] = [];
    for (let i = start + 1; i < lines.length && !lines[i].startsWith('}'); i++) {
        const m = /^ {4}(\w+)\??:/.exec(lines[i]);
        if (m) out.push(m[1]);
    }
    return out;
}

/** 客戶端有、但 v64 伺服器不認得的欄位（送出前要拿掉）。新增欄位時請在這裡登記或補進伺服器名單。 */
const NOT_SENT_TO_V64 = [
    'lastBattleClaimId', 'firstYearRework', 'worldCities', 'worldCityOwners', 'worldWars', 'worldPacts',
    'worldLordPlans', 'worldOfficers', 'worldRulers', 'pendingAcademyYearSeasons', 'lifeStreetDay', 'friendshipSeason',
    'intelBought', 'falseIntel',
    'progressSeq', 'pristine', 'heirCards', 'unificationSeen',
    'cityDev',
    'cityExtra', 'livingInstructors', 'mounts', 'prisonerFameClaimed',
];

export function createSyncServerRootsSuite(): TestSuite {
    const suite = new TestSuite('SyncServerRoots');

    suite.test('開關寫死為不送（伺服器未升級）', () => {
        assert.isFalse(SEND_UNKNOWN_ROOTS_TO_SERVER);
    });

    suite.test('存檔每個頂層欄位都有登記：白名單內或明確列在不送清單', () => {
        const known = new Set(SERVER_SAVE_ROOTS);
        const unlisted = snapshotRoots().filter((k) => !known.has(k) && !NOT_SENT_TO_V64.includes(k));
        assert.equals('', unlisted.join(), '新欄位未登記：請加進 SERVER_SAVE_ROOTS（伺服器已認得）或 NOT_SENT_TO_V64');
    });

    suite.test('不送清單都確實不在伺服器白名單內', () => {
        const known = new Set(SERVER_SAVE_ROOTS);
        assert.equals('', NOT_SENT_TO_V64.filter((k) => known.has(k)).join());
    });

    suite.test('送出前濾掉 worldCityOwners、firstYearRework 等，保留白名單欄位', () => {
        const save = { schemaVersion: 1, savedAt: 'x', worldCityOwners: 'W1:abc', worldCities: {}, firstYearRework: { v: 1 }, roster: [] };
        const dropped = unknownServerRoots(save);
        assert.isTrue(dropped.includes('worldCityOwners'));
        assert.isTrue(dropped.includes('worldCities'));
        assert.isTrue(dropped.includes('firstYearRework'));
        assert.isFalse(dropped.includes('roster'));
        assert.isFalse(dropped.includes('schemaVersion'));
    });

    suite.test('同步管理器送出前走過濾（完整上傳與逐項更新兩條路）', () => {
        const src = source('core/systems/SyncManager.ts');
        assert.isTrue(src.includes('unknownServerRoots(save)'));
        assert.isTrue(src.includes('this.withoutHeldBack(saveData, this.heldBackRoots())'));
        assert.isTrue(src.includes('this.withoutHeldBack(baseSave, held)') && src.includes('this.withoutHeldBack(currentSave, held)'));
    });

    suite.test('讀回伺服器存檔時，本機不被送出的欄位補回（不蓋掉城主）', () => {
        const src = source('core/managers/CloudSaveSync.ts');
        assert.isTrue(src.includes('for (const root of unknownServerRoots(this.lastLocal ?? {}))'));
    });

    return suite;
}
