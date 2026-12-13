// @spec-source → 新手開場規格書 §19（泡茶）；PROG-2-11993 請喝茶
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { applyTeaInvite, teaInviteFriendship, teaInviteLevelOf, TEA_INVITE_REASON } from '../assets/scripts/ui/life/LifeTeaInviteModel';
import type { TeaInviteConfig, TeaInviteDeps } from '../assets/scripts/ui/life/LifeTeaInviteModel';

const teaJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life', 'tea-brewing.json'), 'utf8')) as { invite: TeaInviteConfig };
const cfg = teaJson.invite;

function fakeDeps(level: string | null, line: string | null = 'hi'): TeaInviteDeps & { added: Array<[string, number, string]> } {
    const added: Array<[string, number, string]> = [];
    return {
        added,
        levelOf: () => level,
        pickLine: () => line,
        addFriendship: (id, delta, reason) => { added.push([id, delta, reason]); },
    };
}

export function createLifeTeaInviteModelSuite(): TestSuite {
    const suite = new TestSuite('LifeTeaInviteModel (PROG-2-11993)');
    suite.test('設定檔有 tag_tea 與四個喜好係數、三個評等基本值', () => {
        assert.equals('tag_tea', cfg.tag);
        assert.equals(3, Object.keys(cfg.friendship).length);
        assert.equals(4, Object.keys(cfg.levelMul).length);
    });
    suite.test('好感 = 評等基本值 × 喜好係數，四捨五入，不為負', () => {
        assert.equals(8, teaInviteFriendship('good', 'loved', cfg));
        assert.equals(6, teaInviteFriendship('good', 'liked', cfg));
        assert.equals(4, teaInviteFriendship('good', 'neutral', cfg));
        assert.equals(2, teaInviteFriendship('good', 'disliked', cfg));
        assert.equals(2, teaInviteFriendship('ok', 'neutral', cfg));
        assert.equals(3, teaInviteFriendship('ok', 'liked', cfg));
        assert.equals(0, teaInviteFriendship('bad', 'disliked', { ...cfg, friendship: { good: 4, ok: 2, bad: 0 } }));
        assert.equals(0, teaInviteFriendship('good', 'loved', { ...cfg, levelMul: { loved: -3, liked: 1, neutral: 1, disliked: 1 } }));
    });
    suite.test('喜好等級未知或缺值當普通', () => {
        assert.equals('neutral', teaInviteLevelOf(null));
        assert.equals('neutral', teaInviteLevelOf(undefined));
        assert.equals('neutral', teaInviteLevelOf('whatever'));
        assert.equals('loved', teaInviteLevelOf('loved'));
    });
    suite.test('applyTeaInvite 依喜好加好感、用固定理由、回傳反應台詞', () => {
        const deps = fakeDeps('loved', '好喝！');
        const res = applyTeaInvite(deps, 'zhang-fei', 'good', cfg);
        assert.equals(8, res.delta);
        assert.equals('loved', res.level);
        assert.equals('好喝！', res.line!);
        assert.equals(1, deps.added.length);
        assert.equals('zhang-fei', deps.added[0][0]);
        assert.equals(8, deps.added[0][1]);
        assert.equals(TEA_INVITE_REASON, deps.added[0][2]);
    });
    suite.test('沒有喜好資料時當普通；台詞找不到回 null', () => {
        const deps = fakeDeps(null, null);
        const res = applyTeaInvite(deps, 'lu-bu', 'ok', cfg);
        assert.equals('neutral', res.level);
        assert.equals(2, res.delta);
        assert.isTrue(res.line === null);
    });
    suite.test('好感為 0 時不呼叫加好感（不寫存檔）', () => {
        const deps = fakeDeps('disliked');
        const res = applyTeaInvite(deps, 'x', 'bad', { ...cfg, friendship: { good: 4, ok: 2, bad: 0 } });
        assert.equals(0, res.delta);
        assert.equals(0, deps.added.length);
    });
    return suite;
}
