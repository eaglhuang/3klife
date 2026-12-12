// @spec-source → 出征編制視窗規格 doc_spec_1603 §13.2 卡 D2；PROG-2-11964
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { SortieSetupController, type SortieSetupDeps } from '../assets/scripts/ui/core/SortieSetupController';

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const KEY = 'sortie.invite.comingSoon';

function loadParts(lang: string): Record<string, string> {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `SORTIEV2.${lang}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, string>;
}

function controller(lookup?: (key: string) => string): SortieSetupController {
    const session = {
        leadGeneralId: null,
        deck: [],
        sortieSupport: { strategistUid: null, deputyUid: null },
        military: {},
        pendingSceneGambit: null,
        getDeployableGenerals: () => [],
        setSortieSupport: () => ({ ok: true }),
        getSortieSupportSummary: () => ({ strategist: null, deputy: null, strategistBonus: {}, deputyBonus: {} }),
        getSortieInput: () => null,
    } as unknown as SortieSetupDeps['session'];
    return new SortieSetupController({ session, lookup });
}

export function createSortieInviteComingSoonSuite(): TestSuite {
    const suite = new TestSuite('SortieInviteComingSoon');

    suite.test('按邀請援軍後 sortieNotice 顯示即將開放文字', () => {
        const ctrl = controller((key) => (key === KEY ? '即將開放' : key));
        assert.equals('', ctrl.getView().texts.sortieNotice ?? '');
        assert.equals('即將開放', ctrl.inviteComingSoon());
        assert.equals('即將開放', ctrl.getView().texts.sortieNotice);
    });

    suite.test('四種語言都有即將開放文字且互不相同', () => {
        const seen = new Set<string>();
        for (const lang of LANGS) {
            const text = loadParts(lang)[KEY];
            assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${KEY}`);
            seen.add(text);
        }
        assert.equals(4, seen.size);
    });

    suite.test('LobbyScene 已把 btnInvite 綁到 invite（PROG-2-12182 起由「即將開放」改為真邀請）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts'), 'utf-8');
        assert.isTrue(/buttonId: 'btnInvite',[^\n]*sortie\.invite\(\)/.test(src), 'LobbyScene 沒有綁定 btnInvite');
    });

    return suite;
}
