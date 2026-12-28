/**
 * SaveExtraFields v3 — v66 選填存檔欄位底座測試（城記錄合併格式、36 進位成長、壞字串只丟該項、上限、大小、重開天下、送伺服器登記）。
 * 不升 SAVE_VERSION；沒有資料時不寫任何鍵；舊檔缺欄位讀回預設值。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    CITY_GROWTH_ITEMS,
    CITY_SAVE_EXTRA_KEYS,
    OFFICER_POST_ORDER,
    SAVE_EXTRA_KEYS,
    SAVE_EXTRA_LIMITS,
    cityExtraOf,
    cityExtraWrite,
    decodeGrowth,
    encodeGrowth,
    normalizeFameClaimed,
    resetSaveExtraForNewWorld,
    saveExtraFieldsOf,
    saveExtraWriteFields,
    type CityExtra,
    type SaveExtraFields,
} from '../assets/scripts/core/storage/SaveExtraFields';
import { SERVER_SAVE_ROOTS } from '../assets/scripts/core/systems/SyncServerRoots';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const source = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts', rel), 'utf8');
const json = (v: unknown): string => JSON.stringify(v);
const bytes = (v: unknown): number => Buffer.byteLength(json(v), 'utf8');

/** 造真實規模的資料：cities 城、people 人（一人一職，依序排進城與官職）、mounts 匹（前 min(mounts, people) 匹各配一位武將）；前 own 城有金糧（玩家自有城）；withAllStock 時全城有金糧；名聲已領＝全部人員 */
function world(cities: number, people: number, mounts: number, own: number, withAllStock = false): SaveExtraFields {
    const ids = Array.from({ length: cities }, (_, i) => `town${String(i + 1).padStart(2, '0')}`);
    const extra: CityExtra = {};
    ids.forEach((id, i) => {
        extra[id] = { growth: CITY_GROWTH_ITEMS.map((_, j) => (i * 37 + j * 11) % 301) };
        if (i < own || withAllStock) extra[id].stock = [900000 + i * 1234, 400000 + i * 777];
        if (i % 4 === 0) extra[id].scouts = 1 + (i % 9);
    });
    for (let k = 0; k < people; k++) {
        const rec = extra[ids[k % cities]];
        const post = OFFICER_POST_ORDER[Math.floor(k / cities) % OFFICER_POST_ORDER.length];
        rec.appointments = { ...(rec.appointments ?? {}), [post]: `gen${String(k).padStart(3, '0')}-ab` };
    }
    const people_ids = Array.from({ length: people }, (_, k) => `gen${String(k).padStart(3, '0')}-ab`);
    const mo = Array.from({ length: mounts }, (_, i) => ({ id: `horse${String(i).padStart(2, '0')}x`, y: 180 + (i % 30), ...(i < people ? { h: people_ids[i] } : {}) }));
    return { cityExtra: extra, livingInstructors: ['zhuge', 'pangtong'], mounts: mo, prisonerFameClaimed: people_ids };
}

export function createSaveExtraFieldsSuite(): TestSuite {
    const suite = new TestSuite('SaveExtraFields');

    suite.test('沒有資料：不寫任何鍵（存檔位元組不變）', () => {
        assert.equals('{}', json(saveExtraWriteFields({})));
        assert.equals('{}', json(saveExtraFieldsOf({})));
    });

    suite.test('舊檔缺欄位：讀回空物件，不丟其他欄位', () => {
        assert.equals('{}', json(saveExtraFieldsOf({ gold: 5, cityDev: 'x' })));
    });

    suite.test('官職短碼順序釘死（16 個）：只能往後加，不可插入或改序', () => {
        assert.equals('taishou,junchen,gongcao,hucao,cangcao,jincao,tieguan,shuiguan,tiancao,shiyuan,wenxueyuan,dushu,bingcao,zeicao,duyou,weicao', OFFICER_POST_ORDER.join());
    });

    suite.test('坐騎 h：騎乘武將寫在 h；沒配給人不寫 h；來回不變', () => {
        const w = saveExtraWriteFields({ mounts: [{ id: 'red-hare', y: 190, h: 'lu-bu' }, { id: 'wild', y: 200 }] });
        assert.equals('[{"id":"red-hare","y":190,"h":"lu-bu"},{"id":"wild","y":200}]', json(w.mounts));
        assert.equals(json(w), json(saveExtraWriteFields(saveExtraFieldsOf(JSON.parse(json(w))))));
    });

    suite.test('坐騎去重：同一匹 id 只留第一筆；同一武將只騎一匹（後來者只丟 h，坐騎保留）；壞 h 只丟 h', () => {
        const got = saveExtraFieldsOf({ mounts: [
            { id: 'a', y: 1, h: 'g1' },
            { id: 'a', y: 2, h: 'g2' },
            { id: 'b', y: 3, h: 'g1' },
            { id: 'c', y: 4, h: '' },
            { id: 'd', y: 5, h: 'g4' },
        ] });
        assert.equals('a:1:g1,b:3,c:4,d:5:g4', (got.mounts ?? []).map((m) => `${m.id}:${m.y}${m.h ? `:${m.h}` : ''}`).join());
    });

    suite.test('名聲已領：武將 id 清單、去重、上限 200；舊值 true 不相容（丟掉）', () => {
        const got = saveExtraFieldsOf({ prisonerFameClaimed: ['a', 'b', 'a', ''] });
        assert.equals('a,b', (got.prisonerFameClaimed ?? []).join());
        assert.isTrue(!('prisonerFameClaimed' in saveExtraFieldsOf({ prisonerFameClaimed: true })));
        const many = Array.from({ length: 300 }, (_, i) => `g${i}`);
        const w = saveExtraWriteFields({ prisonerFameClaimed: many });
        assert.equals(SAVE_EXTRA_LIMITS.fameClaimedMax, (w.prisonerFameClaimed ?? []).length);
        assert.equals('g0', (w.prisonerFameClaimed ?? [])[0]);
    });

    suite.test('城記錄合併：城 id 只寫一次；o 用官職短碼（位置 0 = taishou，15 = weicao 寫 f）；g 為 20 字；p、s 原樣', () => {
        const out = cityExtraWrite({
            luoyang: {
                appointments: { taishou: 'cao-cao', weicao: 'xun-yu' },
                growth: [1, 0, 0, 0, 0, 0, 0, 0, 0, 10],
                stock: [1234, 5678],
                scouts: 3,
            },
        });
        const g = '01' + '00'.repeat(8) + '0a';
        assert.equals(`{"luoyang":{"o":{"0":"cao-cao","f":"xun-yu"},"g":"${g}","p":[1234,5678],"s":3}}`, json(out));
        assert.equals(1, json(out).split('"luoyang"').length - 1);
    });

    suite.test('成長：固定順序、每項兩碼 36 進位；全 0 不寫；十分之一點', () => {
        assert.equals('0a' + '00'.repeat(9), encodeGrowth([10, 0, 0, 0, 0, 0, 0, 0, 0, 0]) ?? '');
        assert.isTrue(encodeGrowth([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) === undefined);
        assert.equals(20, (encodeGrowth([300, 1, 2, 3, 4, 5, 6, 7, 8, 9]) ?? '').length);
        assert.equals('8c', (encodeGrowth([300]) ?? '').slice(0, 2)); // 300 = 8×36 + 12
        assert.equals('300,1,2,3,4,5,6,7,8,9', (decodeGrowth(encodeGrowth([300, 1, 2, 3, 4, 5, 6, 7, 8, 9]) ?? '') ?? []).join(','));
    });

    suite.test('壞成長字串：只丟壞的那一項，其餘保留', () => {
        // 第 0 項 "0a"=10 好；第 1 項 "??" 壞；第 2 項 "zz"=1295 超過 300 也丟；其餘 "00"
        assert.equals('10,0,0,0,0,0,0,0,0,0', (decodeGrowth('0a??zz' + '00'.repeat(7)) ?? []).join(','));
        // 大寫不是合法 36 進位碼：該項丟掉，其餘保留
        assert.equals('0,1,0,0,0,0,0,0,0,0', (decodeGrowth('0A01' + '00'.repeat(8)) ?? []).join(','));
        // 字串太短：缺的項為 0
        assert.equals('10,0,0,0,0,0,0,0,0,0', (decodeGrowth('0a0000') ?? []).join(','));
        assert.isTrue(decodeGrowth(12345) === undefined);
        assert.isTrue(decodeGrowth('zz'.repeat(10)) === undefined);
    });

    suite.test('讀寫來回一致（小資料）', () => {
        const f = world(3, 4, 2, 2);
        const disk = JSON.parse(json(saveExtraWriteFields(f)));
        assert.equals(json(saveExtraWriteFields(f)), json(saveExtraWriteFields(saveExtraFieldsOf(disk))));
        assert.equals(json(disk), json(saveExtraWriteFields(saveExtraFieldsOf(disk))));
        assert.equals(json(disk.cityExtra), json(cityExtraWrite(saveExtraFieldsOf(disk).cityExtra ?? {})));
    });

    suite.test('官職：空缺不存；壞碼、空人名、同一武將第二次出現都丟掉', () => {
        const got = cityExtraOf({ a: { o: { '0': 'gen-a', '5': '', '9': 'gen-b', z: 'gen-c', '1': 'gen-a' } } });
        assert.equals('{"taishou":"gen-a","shiyuan":"gen-b"}', json(got?.a.appointments ?? {}));
    });

    suite.test('官職筆數上限 200：超過截斷（全世界合計）', () => {
        const w = saveExtraWriteFields(world(61, 300, 0, 0));
        let n = 0;
        for (const c of Object.values(w.cityExtra ?? {})) n += Object.keys(c.o ?? {}).length;
        assert.equals(SAVE_EXTRA_LIMITS.appointmentMax, n);
    });

    suite.test('城數上限 64 截斷；非法城 id 丟掉', () => {
        const raw: Record<string, unknown> = { Bad: { s: 3 } };
        for (let i = 0; i < 70; i++) raw[`c${String(i).padStart(2, '0')}`] = { s: 1 };
        const got = cityExtraOf(raw) ?? {};
        assert.equals(SAVE_EXTRA_LIMITS.cityMax, Object.keys(got).length);
        assert.isTrue(!('Bad' in got));
    });

    suite.test('壞的 s／p 只丟該項：s=100 丟掉，合法的 p 留下', () => {
        const got = cityExtraOf({ ok: { s: 100, p: [1, 2] } }) ?? {};
        assert.isTrue(got.ok.scouts === undefined);
        assert.equals('1,2', (got.ok.stock ?? []).join(','));
    });

    suite.test('金糧上限 1e12：超過或負數那一格丟掉，不丟整城', () => {
        const got = cityExtraOf({ q: { p: [1e12, -1], s: 2 } }) ?? {};
        assert.isTrue(got.q.stock === undefined);
        assert.equals(2, got.q.scouts ?? 0);
        assert.equals(1e12, (cityExtraOf({ q: { p: [1e12, 0] } }) ?? {}).q.stock?.[0] ?? 0);
    });

    suite.test('坐騎上限 40 筆；年不合的丟掉；活教官去重', () => {
        const w = saveExtraWriteFields(world(10, 0, 60, 0));
        assert.equals(SAVE_EXTRA_LIMITS.mountMax, (w.mounts ?? []).length);
        const bad = saveExtraFieldsOf({ mounts: [{ id: 'a', y: -1 }, { id: 'b', y: 1 }], livingInstructors: ['x', 'x', 'y'] });
        assert.equals('b', (bad.mounts ?? []).map((m) => m.id).join());
        assert.equals('x,y', (bad.livingInstructors ?? []).join());
    });

    suite.test('重開天下：清城記錄；坐騎、活教官保留；名聲歸零才清已領旗標', () => {
        const f = world(5, 5, 3, 2);
        const kept = resetSaveExtraForNewWorld(f, 0);
        assert.isTrue(!('cityExtra' in kept));
        assert.equals(3, (kept.mounts ?? []).length);
        assert.equals(2, (kept.livingInstructors ?? []).length);
        assert.isTrue(!('prisonerFameClaimed' in kept));
        assert.equals(json(f.prisonerFameClaimed), json(resetSaveExtraForNewWorld(f, 5).prisonerFameClaimed));
    });

    suite.test('大小：61 城 100 人 40 匹（含 h、名聲已領 100 人；玩家自有 10 城有金糧）≤ 8192 位元組', () => {
        assert.inRange(bytes(saveExtraWriteFields(world(61, 100, 40, 10))), 1, 8192);
    });

    suite.test('大小量測：10 城 30 人、34 城 60 人、61 城 100 人；全城金糧的最壞情況', () => {
        const rows: [string, SaveExtraFields][] = [
            ['玩家 10 城 30 人 40 匹', world(10, 30, 40, 10)],
            ['34 城 60 人 40 匹', world(34, 60, 40, 10)],
            ['61 城 100 人 40 匹（自有 10 城金糧）', world(61, 100, 40, 10)],
            ['61 城 100 人 40 匹（全城金糧，最壞）', world(61, 100, 40, 61, true)],
        ];
        for (const [name, f] of rows) console.log(`SIZE ${name}: ${bytes(saveExtraWriteFields(f))} bytes`);
        // 最壞 id：武將與坐騎 id 都用 19 字（現有武將 id 最長 19 字）
        const long = world(61, 100, 40, 10);
        for (const c of Object.values(long.cityExtra ?? {})) for (const k of Object.keys(c.appointments ?? {})) c.appointments![k] = `${c.appointments![k].slice(0, 6)}${'x'.repeat(12)}`;
        for (const m of long.mounts ?? []) m.id = `${m.id.slice(0, 7)}${'y'.repeat(12)}`;
        console.log(`SIZE 61 城 100 人 40 匹（19 字 id，自有 10 城金糧）: ${bytes(saveExtraWriteFields(long))} bytes`);
        assert.isTrue(rows.length === 4);
    });

    suite.test('預設城不寫：空 o、全 0 成長的城整座不寫；只有 s=0 的城保留（有鍵＝打探過）', () => {
        const zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        assert.equals('{}', json(saveExtraWriteFields({ cityExtra: { a: { growth: zeros }, b: { appointments: {} } } })));
        assert.equals('{"cityExtra":{"c":{"s":0}}}', json(saveExtraWriteFields({ cityExtra: { a: { growth: zeros }, c: { scouts: 0 } } })));
        assert.equals('{}', json(cityExtraWrite({ a: { growth: zeros } }) ?? {}));
    });

    suite.test('城數上限只數寫得出的城：空城不佔 64 格（寫出與讀回都先濾掉空城再截斷）', () => {
        const zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        const extra: CityExtra = {};
        for (let i = 0; i < 64; i++) extra[`a${String(i).padStart(2, '0')}`] = { growth: zeros };
        extra.zz = { scouts: 1 };
        assert.equals('zz', Object.keys(cityExtraWrite(extra) ?? {}).join());
        const raw: Record<string, unknown> = {};
        for (let i = 0; i < 64; i++) raw[`a${String(i).padStart(2, '0')}`] = { g: '00'.repeat(10) };
        raw.zz = { s: 1 };
        assert.equals('zz', Object.keys(cityExtraOf(raw) ?? {}).join());
    });

    suite.test('存→讀→存兩次完全一致（含預設城、s=0、p=[0,0]）', () => {
        const zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        const f: SaveExtraFields = {
            cityExtra: {
                a: { growth: zeros },
                b: { scouts: 0 },
                c: { stock: [0, 0] },
                d: { appointments: { taishou: 'gen-d' }, growth: [5, 0, 0, 0, 0, 0, 0, 0, 0, 0], scouts: 2 },
            },
        };
        const w1 = saveExtraWriteFields(f);
        const w2 = saveExtraWriteFields(saveExtraFieldsOf(JSON.parse(json(w1))));
        assert.equals(json(w1), json(w2));
        assert.equals('{"cityExtra":{"b":{"s":0},"c":{"p":[0,0]},"d":{"o":{"0":"gen-d"},"g":"05' + '00'.repeat(9) + '","s":2}}}', json(w1));
    });

    suite.test('舊檔讀入：空 o、全 0 g 的城讀回為預設（不出現）；s=0 讀回為打探過（scouts 0）', () => {
        const got = saveExtraFieldsOf({ cityExtra: { a: { o: {}, g: '00'.repeat(10) }, b: { s: 0 } } });
        assert.equals('b', Object.keys(got.cityExtra ?? {}).join());
        assert.equals(0, got.cityExtra?.b.scouts ?? -1);
        assert.isTrue(saveExtraFieldsOf({ cityExtra: { a: { o: {}, g: '00'.repeat(10) } } }).cityExtra === undefined);
    });

    suite.test('版號不動：SAVE_VERSION_LATEST 仍為 1.3.0', () => {
        assert.isTrue(source('core/storage/SaveVersion.ts').includes("'1.3.0'"));
    });

    suite.test('GameSession 讀後再存：欄位原樣寫回；沒有資料時不寫鍵', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        const base = session.createSnapshot(new Date(0));
        assert.isFalse(/"(mounts|cityExtra|livingInstructors)"/.test(json(base)));
        const f = world(3, 4, 2, 2);
        await session.applySnapshot({ ...base, ...JSON.parse(json(saveExtraWriteFields(f))) } as typeof base);
        const again = session.createSnapshot(new Date(0)) as unknown as Record<string, unknown>;
        for (const k of SAVE_EXTRA_KEYS) assert.isTrue(k in again, `讀後再存應保留 ${k}`);
    });

    suite.test('送伺服器：欄位都不在 v64 白名單內（不送）', () => {
        const known = new Set<string>(SERVER_SAVE_ROOTS);
        assert.equals('', SAVE_EXTRA_KEYS.filter((k) => known.has(k)).join());
    });

    suite.test('送伺服器：城記錄登記為天下自有（WORLD_OWNED_ROOTS）', () => {
        const cloud = source('core/managers/CloudSaveSync.ts');
        for (const k of CITY_SAVE_EXTRA_KEYS) assert.isTrue(cloud.includes(`'${k}'`), `WORLD_OWNED_ROOTS 缺 ${k}`);
    });

    suite.test('官職順序與 city-officials.provisional.json 的 posts 同序（16 個）', () => {
        const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/city-officials.provisional.json'), 'utf8')) as { posts: { id: string }[] };
        assert.equals(data.posts.map((p) => p.id).join(), [...OFFICER_POST_ORDER].join());
    });

    suite.test('名聲清單（判斷函式）：已死亡的武將 id 被清掉；活著的留', () => {
        const dead = new Set(['dead-a', 'dead-b']);
        const got = normalizeFameClaimed(['live-a', 'dead-a', 'live-b', 'dead-b'], (id) => dead.has(id));
        assert.equals('live-a,live-b', (got ?? []).join());
    });

    suite.test('名聲清單（判斷函式）：離開本局但活著的要留（查詢函式對活人回 false）', () => {
        // 本局名冊只有 in-session；left-alive 已離局但仍活著，查詢函式對它回 false，必須留下
        const dead = new Set(['left-dead']);
        const got = normalizeFameClaimed(['in-session', 'left-alive', 'left-dead'], (id) => dead.has(id));
        assert.equals('in-session,left-alive', (got ?? []).join());
    });

    suite.test('名聲清單：判斷函式未提供時保守全留（與舊行為相同）', () => {
        assert.equals('dead-a,live-a,dead-b', (normalizeFameClaimed(['dead-a', 'live-a', 'dead-b']) ?? []).join());
        assert.equals('dead-a,live-a', (normalizeFameClaimed(['dead-a', 'live-a'], undefined) ?? []).join());
    });

    suite.test('名聲清單：全部已死亡時回 undefined（不寫鍵）', () => {
        assert.isTrue(normalizeFameClaimed(['x', 'y'], () => true) === undefined);
    });

    suite.test('名聲清單：去重與上限 200 仍成立（先濾死者，再截斷，活人補滿到 200）', () => {
        const raw = [
            ...Array.from({ length: 250 }, (_, i) => `dead${i}`),
            'live0', 'live0', 'live1',
            ...Array.from({ length: 300 }, (_, i) => `live${i + 2}`),
        ];
        const got = normalizeFameClaimed(raw, (id) => id.startsWith('dead')) ?? [];
        assert.equals(SAVE_EXTRA_LIMITS.fameClaimedMax, got.length);
        assert.equals(new Set(got).size, got.length);
        assert.equals('live0,live1,live2', got.slice(0, 3).join());
        assert.isTrue(got.every((id) => !id.startsWith('dead')));
    });

    suite.test('名聲清單：寫出路徑不受影響（判斷函式未接線，只做去重與上限）', () => {
        const w = saveExtraWriteFields({ prisonerFameClaimed: ['dead-a', 'live-a', 'live-a'] });
        assert.equals('dead-a,live-a', (w.prisonerFameClaimed ?? []).join());
    });

    return suite;
}
