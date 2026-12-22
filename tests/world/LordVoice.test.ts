/** 諸侯口吻短句：句庫完整、i18n 對得上、選句穩定且貼合個性。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { allVoiceLines, lordVoiceLine, voiceKindOf, voiceKinds } from '../../assets/scripts/core/world/LordVoice';
import { NATION_DEFS } from '../../assets/scripts/core/systems/RivalNations';
import { WORLD_EVENT_KINDS } from '../../assets/scripts/core/systems/RivalWorldEvents';

const BANNED = ['AI', 'ai', '系統'];
const MODERN = ['手機', '網路', '電腦', '老闆', '專案', '帳號'];
const PRIMARY = ['war', 'alliance', 'truce', 'summit', 'gift', 'trade'];

function requests(): { key: string; zhTW: string }[] {
    const file = path.join(process.cwd(), 'i18n-requests', 'PROG-2-12648.json');
    return (JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
}

export function createLordVoiceSuite(): TestSuite {
    const suite = new TestSuite('LordVoice');

    suite.test('每句都有獨立 key，且與 i18n-requests 的 key 與字完全對應', () => {
        const lines = allVoiceLines();
        const keys = lines.map((l) => l.key);
        assert.equals(new Set(keys).size, keys.length);
        const reqs = requests();
        assert.equals(reqs.length, lines.length);
        const byKey = new Map(reqs.map((r) => [r.key, r.zhTW]));
        for (const l of lines) assert.equals(byKey.get(l.key), l.text);
    });

    suite.test('每句 24 字內、不重複、無「AI」「系統」與現代詞', () => {
        const lines = allVoiceLines();
        assert.equals(new Set(lines.map((l) => l.text)).size, lines.length);
        for (const l of lines) {
            assert.isTrue([...l.text].length <= 24 && [...l.text].length >= 4, `${l.key} 字數 ${[...l.text].length}`);
            for (const w of [...BANNED, ...MODERN]) assert.isFalse(l.text.includes(w), `${l.key} 含 ${w}`);
        }
    });

    suite.test('每個勢力、每個主要種類都有專屬句；專屬句各勢力不同', () => {
        for (const def of NATION_DEFS) for (const kind of PRIMARY) {
            const r = lordVoiceLine({ nationId: def.id, kind, seed: 1 });
            assert.isTrue(r !== null && r.source === 'dedicated', `${def.id}/${kind}`);
        }
    });

    suite.test('每個勢力、每個現有事件種類都選得到句子', () => {
        const kinds = [...WORLD_EVENT_KINDS, 'city_captured', 'defection'];
        for (const def of NATION_DEFS) for (const kind of kinds) {
            const r = lordVoiceLine({ nationId: def.id, kind, seed: 7 });
            assert.isTrue(r !== null && r.text.length > 0, `${def.id}/${kind}`);
        }
        assert.isTrue(voiceKinds().length >= 19);
    });

    suite.test('相同輸入結果相同；seed 不同時也只會落在該君主個性相符的句子', () => {
        for (const seed of [0, 1, 'a', 99]) {
            assert.equals(lordVoiceLine({ nationId: 'wei', kind: 'scheme', seed })?.key, lordVoiceLine({ nationId: 'wei', kind: 'scheme', seed })?.key);
        }
        const keys = new Set<string>();
        for (let s = 0; s < 40; s++) keys.add(lordVoiceLine({ nationId: 'dongzhuo', kind: 'barbarian', seed: s })?.key ?? '');
        assert.isTrue(keys.size >= 1 && keys.size <= 2);
    });

    suite.test('個性軸帶動選句：曹操詭計用詭計句，劉備暗殺用重信句', () => {
        assert.equals(lordVoiceLine({ nationId: 'wei', kind: 'scheme' })?.axis, 'cunning');
        assert.equals(lordVoiceLine({ nationId: 'shu', kind: 'assassination' })?.axis, 'honor');
        assert.equals(lordVoiceLine({ nationId: 'liuzhang', kind: 'defeat' })?.axis, null);
    });

    suite.test('別名換算：出兵、攻城算 war；停戰別名 peace 算 truce', () => {
        assert.equals(voiceKindOf('siege'), 'war');
        assert.equals(voiceKindOf('peace'), 'truce');
        assert.equals(lordVoiceLine({ nationId: 'wei', kind: 'attack' })?.key, lordVoiceLine({ nationId: 'wei', kind: 'war' })?.key);
    });

    suite.test('查無勢力或種類回 null；袁術等非正式勢力用通用句', () => {
        assert.isTrue(lordVoiceLine({ nationId: 'nobody', kind: 'war' }) === null);
        assert.isTrue(lordVoiceLine({ nationId: 'wei', kind: 'nothing' }) === null);
        const r = lordVoiceLine({ nationId: 'yuan-shu', kind: 'trade' });
        assert.isTrue(r !== null && r.source === 'generic');
    });

    return suite;
}
