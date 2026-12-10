// @spec-source → 武將台詞系統（PROG-2-9964）；大廳武將小人情境台詞（PROG-2-11230）
/**
 * LobbyLineService.test.ts — 大廳情境台詞：資料完整性（每武將每情境 ≥3 句、四語系句數一致）、
 * 載入退回（缺語系退 zh-TW）、同步取句避開上一句、釋放。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    LOBBY_LINE_LOCALES,
    LOBBY_LINE_SITUATIONS,
    LobbyLineService,
    lobbyLinePath,
    type LobbyLineFile,
    type LobbyLineLoader,
} from '../assets/scripts/core/dialogue/LobbyLineService';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets', 'resources', 'data', 'lobby-lines');

function readSituationFile(locale: string, situation: string): LobbyLineFile {
    return JSON.parse(fs.readFileSync(path.join(ROOT, locale, `${situation}.json`), 'utf8')) as LobbyLineFile;
}

class FakeLoader implements LobbyLineLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, LobbyLineFile>) {}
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

export function createLobbyLineServiceSuite(): TestSuite {
    const suite = new TestSuite('LobbyLineService (大廳情境台詞 PROG-2-11230)');

    suite.test('資料：每位武將、每個情境都有至少 3 句（zh-TW 為基準）', () => {
        const base = LOBBY_LINE_SITUATIONS.map((s) => readSituationFile('zh-TW', s));
        LOBBY_LINE_SITUATIONS.forEach((sit, idx) => {
            const file = base[idx];
            const ids = Object.keys(file);
            assert.greaterOrEqual(235, ids.length);
            for (const gid of ids) {
                const lines = file[gid];
                assert.isTrue(Array.isArray(lines), `${gid}/${sit} 應為陣列`);
                assert.greaterOrEqual(3, lines.length);
                for (const line of lines) assert.isTrue(typeof line === 'string' && line.trim().length > 0, `${gid}/${sit} 有空句`);
            }
        });
    });

    suite.test('資料：四語系武將集合與每情境句數一致', () => {
        for (const sit of LOBBY_LINE_SITUATIONS) {
            const base = readSituationFile('zh-TW', sit);
            const baseIds = Object.keys(base).sort();
            for (const locale of LOBBY_LINE_LOCALES) {
                const file = readSituationFile(locale, sit);
                assert.equals(baseIds.join(','), Object.keys(file).sort().join(','), `${locale}/${sit} 武將集合不同`);
                for (const gid of baseIds) {
                    assert.equals(base[gid].length, file[gid].length, `${locale}/${sit}/${gid} 句數不同`);
                    for (const line of file[gid]) assert.isTrue(line.trim().length > 0, `${locale}/${sit}/${gid} 有空句`);
                }
            }
        }
    });

    suite.test('路徑：情境檔位於 data/lobby-lines/<語系>/<情境>', () => {
        assert.equals('data/lobby-lines/en/greet', lobbyLinePath('en', 'greet'));
    });

    suite.test('ensure 後同步取句；未載入時 pick 回 null', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/en/greet': { 'da-qiao': ['a', 'b', 'c'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'en', random: () => 0 });
        assert.equals(null, svc.pick('da-qiao', 'greet'));
        assert.isTrue(await svc.ensure('greet'));
        const pick = svc.pick('da-qiao', 'greet');
        assert.equals('a', pick?.text ?? '');
        assert.equals('lobby:greet:0', pick?.lineId ?? '');
    });

    suite.test('同語系不重複載入；武將無句時回 null', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/en/tired': { 'lu-bu': ['x', 'y', 'z'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'en' });
        await svc.ensure('tired');
        await svc.ensure('tired');
        assert.equals(1, loader.loaded.length);
        assert.equals(null, svc.pick('nobody', 'tired'));
    });

    suite.test('語系缺檔時退回 zh-TW 同情境檔', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/zh-TW/happy': { 'da-qiao': ['開心一'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'ja' });
        assert.isTrue(await svc.ensure('happy'));
        assert.equals('開心一', svc.pick('da-qiao', 'happy')?.text ?? '');
    });

    suite.test('不認得的語系當 zh-TW', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/zh-TW/idle': { 'da-qiao': ['閒晃'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'fr' });
        assert.isTrue(await svc.ensure('idle'));
    });

    suite.test('連點避開上一句（有第二句可選時）', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/en/greet': { 'da-qiao': ['a', 'b', 'c'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'en', random: seqRandom([0, 0]) });
        await svc.ensure('greet');
        const first = svc.pick('da-qiao', 'greet', null);
        const second = svc.pick('da-qiao', 'greet', first?.lineId ?? null);
        assert.isTrue(first?.lineId !== second?.lineId);
    });

    suite.test('releaseAll 釋放已載入檔，之後 pick 回 null', async () => {
        const loader = new FakeLoader({ 'data/lobby-lines/en/gift_thanks': { 'da-qiao': ['謝謝'] } });
        const svc = new LobbyLineService({ loader, locale: () => 'en' });
        await svc.ensure('gift_thanks');
        svc.releaseAll();
        assert.equals(1, loader.released.length);
        assert.equals(null, svc.pick('da-qiao', 'gift_thanks'));
    });

    return suite;
}
