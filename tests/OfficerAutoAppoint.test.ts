/**
 * OfficerAutoAppoint — 全部自動任命（?cityTribute=1）：只填空位的純函式測試
 *
 * 鎖住：手動任命保留；只填沒人的開放官職；回傳新任命格數；活教官只能任文學掾；
 * 不能任職的武將不派；同分取 id 較小者、適合度最高者優先。
 */
import { TEACHER_POST_ID, appointOfficer, appointmentCount, appointmentOfGeneral, fillEmptyOfficerPosts } from '../assets/scripts/core/systems/OfficerAppointModel';
import { officialPostsOfCity, type OfficerAppointments, type OfficerPostCity, type OfficerPostGeneral } from '../assets/scripts/core/systems/OfficerPostSuggest';
import { assert, TestSuite } from './TestRunner';

const stats = (v: number) => ({ str: v, int: v, lea: v, pol: v, cha: v });
const gen = (id: string, v: number, extra: Partial<OfficerPostGeneral> = {}): OfficerPostGeneral => ({ id, name: `武將${id}`, status: 'Active', stats: stats(v), ...extra });
const city = (id: string): OfficerPostCity => ({
    cityId: id, tier: 'large', capital: false, specialties: [], terrainSkin: '', population: 4000, commerce: 80, fertility: 80, construction: 80,
    security: 80, education: 50, tool: 60, fishing: 60, catering: 60, herding: 60, hasGovernor: true,
} as OfficerPostCity);

function manyGenerals(n: number, v: number): OfficerPostGeneral[] {
    return Array.from({ length: n }, (_, i) => gen(`g${String(i).padStart(2, '0')}`, v));
}

export function createOfficerAutoAppointSuite(): TestSuite {
    const suite = new TestSuite('全部自動任命（只填空位）');

    suite.test('保留手動任命：已派的人不會被換掉，也不會被挪到別的職位', () => {
        const existing: OfficerAppointments = appointOfficer({}, 'A', TEACHER_POST_ID, 'manual');
        const next = fillEmptyOfficerPosts([city('A')], [gen('manual', 40), gen('strong', 95)], existing).appointments;
        assert.equals('manual', next.A[TEACHER_POST_ID], '手動任命保留');
        assert.equals(TEACHER_POST_ID, appointmentOfGeneral(next, 'manual')?.postId, '手動的人只在原職');
    });

    suite.test('只填空位：已有人的官職不動，其他開放官職才派人', () => {
        const c = city('A');
        const posts = officialPostsOfCity(c);
        const first = posts[0].id;
        const existing: OfficerAppointments = appointOfficer({}, 'A', first, 'g-manual');
        const next = fillEmptyOfficerPosts([c], [gen('g-manual', 30), gen('strong', 95)], existing).appointments;
        assert.equals('g-manual', next.A[first], '已派的官職不被覆寫');
        assert.equals(next.A[posts[1].id], 'strong', '空的官職才由武將補上');
    });

    suite.test('回傳格數：只算這次新任命的官職，與任命表增加的格數一致', () => {
        const c = city('A');
        const pool = manyGenerals(30, 70);
        const existing: OfficerAppointments = appointOfficer({}, 'A', officialPostsOfCity(c)[0].id, 'g00');
        const r = fillEmptyOfficerPosts([c], pool, existing);
        const openCount = officialPostsOfCity(c).length;
        assert.equals(openCount - 1, r.filled, '空缺數＝開放數減已派的一格');
        assert.equals(appointmentCount(r.appointments) - appointmentCount(existing), r.filled, '格數與表的增量相同');
        const again = fillEmptyOfficerPosts([c], pool, r.appointments);
        assert.equals(0, again.filled, '再按一次沒有空位，回傳 0');
    });

    suite.test('沒有可派武將時不寫入任命（當地官吏代管），回傳 0', () => {
        const r = fillEmptyOfficerPosts([city('A')], [gen('dead', 99, { unavailable: '死亡' }), gen('away', 99, { status: 'Dead' })], {});
        assert.equals(0, r.filled, '沒有可派的人');
        assert.equals(0, appointmentCount(r.appointments), '任命表仍為空');
    });

    suite.test('不能任職的武將（出征、關押、死亡等）不會被派', () => {
        const r = fillEmptyOfficerPosts([city('A')], [gen('marching', 99, { unavailable: '出征中' }), gen('ok', 50)], {});
        assert.isTrue(appointmentOfGeneral(r.appointments, 'marching') === null, '出征中不派');
        assert.equals('ok', appointmentOfGeneral(r.appointments, 'ok') ? 'ok' : '', '可派的人有任命');
    });

    suite.test('活教官只能任文學掾：其他官職不派，文學掾（若開放）才可派', () => {
        const c = city('A');
        const r = fillEmptyOfficerPosts([c], [gen('teacher', 99), gen('other', 40)], {}, undefined, (id) => id === 'teacher');
        const held = appointmentOfGeneral(r.appointments, 'teacher');
        if (held !== null) assert.equals(TEACHER_POST_ID, held.postId, '活教官只會出現在文學掾');
        const open = officialPostsOfCity(c).some((p) => p.id === TEACHER_POST_ID);
        if (!open) assert.isTrue(held === null, '文學掾沒開放時活教官不派');
    });

    suite.test('highest fit：第一個空缺官職派適合度最高的人，同分取 id 較小者', () => {
        const c = city('A');
        const firstPost = officialPostsOfCity(c)[0].id;
        const high = fillEmptyOfficerPosts([c], [gen('lo', 50), gen('hi', 90)], {});
        assert.equals('hi', high.appointments.A[firstPost], '適合度高者優先');
        const tie = fillEmptyOfficerPosts([c], [gen('b', 80), gen('a', 80)], {});
        assert.equals('a', tie.appointments.A[firstPost], '同分取 id 較小者');
    });

    return suite;
}
