import { FIRST_YEAR_ENTRUSTED_CHILD } from '../assets/scripts/core/systems/FirstYearFlow';
import { childLineKeyFor, childLineText, ENTRUSTED_PENDING_TEXT } from '../assets/scripts/core/systems/FirstYearFlow';
import { pickChildLine } from '../assets/scripts/core/systems/HallChildLines';
/**
 * FirstYearEntrust.test.ts — 歲末託付：祖茂卡看過才入冊、只給一次、身世不掛到六少年
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { newGame, withFlag } from './FirstYearSpringStreet.test';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { FIRST_YEAR_ENTRUSTED_CHILD as CHILD, FIRST_YEAR_WINTER_RAID_ID, FIRST_YEAR_ZUMAO_CARD } from '../assets/scripts/core/systems/FirstYearFlow';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { seasonStoryId } from '../assets/scripts/core/systems/SeasonStoryEvents';
import { settleEntrustedChild } from '../assets/scripts/ui/scenes/lobby/FirstYearEntrust';

const names = { male: '祖念', female: '祖晴' };
const raid = (s: any) => { s._clearedStageIds = [...s._clearedStageIds, FIRST_YEAR_WINTER_RAID_ID]; };
const see = (s: any) => { s._storyMeta = { ...s._storyMeta, seen: { ...s._storyMeta.seen, [seasonStoryId(FIRST_YEAR_ZUMAO_CARD.id)]: { at: 1, count: 1 } } }; };
const child = (s: any) => s.roster.find((g: any) => g.id === CHILD.id);

export function createFirstYearEntrustSuite(): TestSuite {
    const suite = new TestSuite('FirstYearEntrust');

    suite.test('沒打夜襲、或卡還沒按：不給', () => withFlag(true, async () => {
        const session = await newGame();
        see(session);
        assert.equals(null, session.enrollEntrustedChild(names));
        const other = await newGame();
        raid(other);
        assert.equals(null, other.enrollEntrustedChild(names));
        assert.equals(undefined, child(other));
    }));

    suite.test('入冊：七歲、名字照性別、父為祖茂、不掛任何少年、只給一次', () => withFlag(true, async () => {
        const session = await newGame();
        const youthIds = session.roster.map((g: any) => g.id);
        raid(session); see(session);
        const name = session.enrollEntrustedChild(names);
        const kid = child(session);
        assert.equals(name, kid.name);
        assert.equals(kid.gender === '女' ? '祖晴' : '祖念', kid.name);
        assert.equals(7, kid.age);
        assert.equals('父：祖茂', kid.parentsSummary);
        assert.equals(undefined, kid.fatherId);
        assert.equals(undefined, kid.motherId);
        assert.equals(0, (kid.ancestor_chain ?? []).filter((id: string) => youthIds.includes(id)).length);
        assert.equals(undefined, kid.bloodlineId);
        services().breeding.syncGraphFromRoster();
        services().breeding.ensureFounderAncestry([CHILD.id]);
        const parents = BloodlineGraph.getInstance().getParents(CHILD.id);
        assert.isTrue(!parents.father && !parents.mother);
        const record = (session as any)._family.get(CHILD.id);
        assert.equals(0, record.parentIds.length);
        assert.equals(null, session.enrollEntrustedChild(names));
        assert.equals(1, session.roster.filter((g: any) => g.id === CHILD.id).length);
    }));

    suite.test('存讀檔後不重給；離開名冊也不重給', () => withFlag(true, async () => {
        const session = await newGame();
        raid(session); see(session);
        const name = session.enrollEntrustedChild(names);
        await session.applySnapshot(session.createSnapshot());
        assert.equals(name, child(session).name);
        assert.equals(7, child(session).age);
        assert.equals(null, session.enrollEntrustedChild(names));
        (session as any)._roster.replaceAll(session.roster.filter((g: any) => g.id !== CHILD.id));
        assert.equals(null, session.enrollEntrustedChild(names));
    }));

    suite.test('舊進度補給：讀回「卡看過、沒有孩子」的檔，補一次並出提示', () => withFlag(true, async () => {
        const session = await newGame();
        raid(session); see(session);
        await session.applySnapshot(session.createSnapshot());
        const said: string[] = [];
        assert.isTrue(settleEntrustedChild((m) => said.push(m)));
        assert.equals(`${child(services().session).name}住下了`, said.join());
        assert.isFalse(settleEntrustedChild((m) => said.push(m)));
        assert.equals(1, said.length);
    }));

    suite.test('接線：看完卡與進大廳都會結；entrust 舊鍵已撤', () => {
        const read = (p: string) => readFileSync(join(__dirname, '../assets/scripts', p), 'utf8');
        assert.contains(read('ui/scenes/lobby/LobbyEventModals.ts'), 'settleEntrustedChild(');
        const lobby = read('ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.indexOf('toastNode.addComponent(ToastMessage)') < lobby.indexOf('if (settleEntrustedChild('));
        assert.isFalse(read('core/systems/FirstYearFlow.ts').includes('firstYear.entrust'));
    });

    suite.test('祖念／祖晴叫玩家「當家的」，父子倆旁白不顯示，其他孩子照舊', () => {
        const zh = JSON.parse(readFileSync(join(__dirname, '../assets/resources/i18n/zh-TW.json'), 'utf8')) as Record<string, string>;
        const fatherKeys = Object.keys(zh).filter((k) => /^(child\.talk\.|bloodline\.event\.)/.test(k) && /爹|父子/.test(zh[k]));
        assert.isTrue(fatherKeys.length > 0);
        for (const key of fatherKeys) {
            assert.equals(key, childLineKeyFor('other-child', key));
            const own = childLineKeyFor(FIRST_YEAR_ENTRUSTED_CHILD.id, key);
            if (/父子/.test(zh[key])) assert.equals('', own, key);
            else assert.equals(zh[key].replace('借爹的錢', '跟爹借錢').replace('爹啊！', '當家的！').replace('爹的點心', '你的點心').replace(/爹/g, '當家的').replace('當家的的零食', '當家的零食'), childLineText(own, own), key);
        }
        const asked = (JSON.parse(readFileSync(join(__dirname, '../i18n-requests/first-year-dangjia-1228c.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
        assert.equals(asked.map((r) => r.key + r.zhTW).join(), Object.keys(ENTRUSTED_PENDING_TEXT).map((k) => k + ENTRUSTED_PENDING_TEXT[k]).join());
        for (let i = 0; i < 10; i++) assert.isTrue(pickChildLine(i, true).indexOf('爹') < 0);
        assert.contains(pickChildLine(0, true), '當家的');
    });

    return suite;
}
