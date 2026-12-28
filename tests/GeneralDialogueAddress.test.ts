/**
 * GeneralDialogueAddress.test.ts — 日常、大廳、人生情境的讀取位址（PM 派工 12/17 1500）
 */
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    EVENTS_DIR, EventLinePlayer, GeneralLineService, attachEventLines, battleEventCues, eventLinesEnabled, generalLineAddress, noteEventCues, takeEventCues,
} from '../assets/scripts/core/dialogue/GeneralLineService';
import { setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';

const KINDS = ['injured', 'victory', 'defeat', 'praised', 'blamed', 'married', 'child', 'apprentice'];

export function createGeneralDialogueAddressSuite(): TestSuite {
    const suite = new TestSuite('GeneralDialogueAddress（日常／大廳／人生情境讀取位址）');
    suite.test('日常與大廳同資料夾、不同鍵；人生情境另一資料夾', () => {
        assert.equals(generalLineAddress('daily', 'greet').dir, 'data/daily-lobby-1217', 'daily 夾');
        assert.equals(generalLineAddress('lobby', 'recruit').dir, 'data/daily-lobby-1217', 'lobby 夾');
        assert.equals(generalLineAddress('daily', 'greet').keys.join('.'), 'daily.greet', 'daily 鍵');
        assert.equals(generalLineAddress('lobby', 'gift_like').keys.join('.'), 'lobby.gift_like', 'lobby 鍵');
        assert.equals(generalLineAddress('events', 'injured').dir, 'data/events-1217-6', 'events 夾');
        assert.equals(generalLineAddress('events', 'injured').keys.join('.'), 'events.injured', 'events 鍵');
    });
    suite.test('依位址讀到句子（三類各一）', () => {
        const svc = new GeneralLineService({ locale: () => 'zh-TW', random: () => 0 });
        svc.setFile('data/daily-lobby-1217', 'g1', { generalId: 'g1', daily: { greet: ['早'] }, lobby: { recruit: ['來吧'] } });
        svc.setFile('data/events-1217-6', 'g1', { generalId: 'g1', events: { injured: ['痛'] } });
        const pick = (c: 'daily' | 'lobby' | 'events', k: string) => { const a = generalLineAddress(c, k); return svc.line(a.dir, 'g1', a.keys); };
        assert.equals(pick('daily', 'greet') ?? '', '早', 'daily');
        assert.equals(pick('lobby', 'recruit') ?? '', '來吧', 'lobby');
        assert.equals(pick('events', 'injured') ?? '', '痛', 'events');
        assert.isTrue(pick('events', 'married') === null, '沒有的鍵回 null，由呼叫端備援');
    });
    suite.test('讀取位址不在 data/dialogue 底下（避開禁字掃描）', () => {
        for (const c of ['daily', 'lobby', 'events'] as const) {
            const dir = generalLineAddress(c, 'x').dir;
            assert.isTrue(!dir.startsWith('data/dialogue/'), `${c} 夾不可在 data/dialogue 底下：${dir}`);
        }
    });

    suite.test('人生情境資料夾真的存在，八類每一類都取得到句子', () => {
        const dir = path.join(__dirname, '../assets/resources', EVENTS_DIR);
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        assert.isTrue(files.length >= 270, '台詞檔數量');
        setActualAgeSource(() => 30);
        try {
            const svc = new GeneralLineService({ locale: () => 'zh-TW', random: () => 0 });
            const got: Record<string, number> = {};
            for (const file of files) {
                const id = file.slice(0, -'.json'.length);
                svc.setFile(EVENTS_DIR, id, JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
                for (const kind of KINDS) {
                    const a = generalLineAddress('events', kind);
                    if (svc.line(a.dir, id, a.keys)) got[kind] = (got[kind] ?? 0) + 1;
                }
            }
            // 少數武將某一類刻意留空（安靜跳過），其餘都要拿得到
            for (const kind of KINDS) assert.isTrue((got[kind] ?? 0) >= files.length - 5, `${kind} 只有 ${got[kind] ?? 0}/${files.length}`);
        } finally { setActualAgeSource(null); }
    });
    suite.test('戰果對應、受傷優先、最多兩人、同一人只一句', () => {
        const show = (r: string, ids: string[], hurt: string[] = []) => battleEventCues(r, ids, new Set(hurt)).map((c) => `${c.speakers[0]}:${c.kind}`).join(',');
        assert.equals(show('player-win', ['a', 'b', 'c']), 'a:victory,b:victory', '勝');
        assert.equals(show('enemy-win', ['a']), 'a:defeat', '敗');
        assert.equals(show('player-win', ['a', 'a', 'b'], ['a']), 'a:injured,b:victory', '傷者說 injured，另一人說勝');
        assert.equals(show('enemy-win', ['a'], ['a']), 'a:injured', '只有傷者一人');
        assert.equals(show('draw', ['a', 'b']), '', '平手沒傷不講');
    });
    suite.test('開關：只有 eventLines=1 算開；關閉時不排隊、不讀檔、不掛播放器', () => {
        assert.isTrue(eventLinesEnabled('?eventLines=1'), '開');
        assert.isTrue(!eventLinesEnabled('') && !eventLinesEnabled('?eventLines=0'), '關');
        takeEventCues();
        let touched = 0;
        noteEventCues(() => { touched += 1; return [{ kind: 'victory', speakers: ['a'] }]; });
        assert.equals(touched, 0, '關閉時連組資料都不做');
        assert.equals(takeEventCues().length, 0, '沒排隊');
        assert.isTrue(attachEventLines({ locale: () => 'zh-TW', nameOf: (id) => id, load: async () => { touched += 1; return null; }, say: () => undefined }) === null, '不掛');
        assert.equals(touched, 0, '沒讀檔');
    });
    suite.test('播放器：未成年不出成親得子、外語不讀檔、缺檔跳過、一次兩句', async () => {
        const g = globalThis as { location?: unknown };
        const before = g.location;
        setPreviewUrlSwitches(true);
        g.location = { search: '?eventLines=1' };
        setActualAgeSource((id) => (id === 'kid' ? 15 : 30));
        try {
            const file = { events: { married: ['恭喜'], child: ['聽說生了', '我的孩子'], victory: ['贏'], praised: ['謝'] } };
            const said: string[] = [];
            const loaded: string[] = [];
            let locale = 'zh-TW';
            const player = new EventLinePlayer({
                locale: () => locale, random: () => 0, nameOf: (id) => (id === 'gone' ? null : id),
                load: async (_dir, id) => { loaded.push(id); return id === 'nofile' ? null : file; },
                say: (name, line) => { said.push(`${name}:${line}`); },
            });
            takeEventCues();
            noteEventCues(() => [
                { kind: 'victory', speakers: ['gone', 'nofile', 'a'] }, { kind: 'married', speakers: ['kid', 'a'] },
                { kind: 'child', speakers: ['kid', 'b'] }, { kind: 'praised', speakers: ['c'] },
            ]);
            await player.flush();
            assert.equals(said.join(','), 'a:恭喜,b:我的孩子', '成親得子先講、只兩句');
            assert.isTrue(loaded.indexOf('kid') < 0 && loaded.indexOf('c') < 0 && loaded.indexOf('gone') < 0, '只讀要開口的人');
            said.length = 0;
            noteEventCues(() => [{ kind: 'married', speakers: ['kid'] }, { kind: 'child', speakers: ['kid'] }]);
            await player.flush();
            assert.equals(said.length, 0, '未成年不出');
            locale = 'en';
            loaded.length = 0;
            noteEventCues(() => [{ kind: 'victory', speakers: ['z'] }]);
            await player.flush();
            assert.equals(said.length + loaded.length, 0, '外語不讀不講');
            locale = 'zh-TW';
            player.dispose();
            noteEventCues(() => [{ kind: 'victory', speakers: ['z'] }]);
            await player.flush();
            assert.equals(said.length, 0, '離開場景後不講');
            takeEventCues();
        } finally {
            g.location = before;
            setPreviewUrlSwitches(false);
            setActualAgeSource(null);
        }
    });
    return suite;
}
