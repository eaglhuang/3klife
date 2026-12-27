/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * AmiAppear.test.ts — 第一年新流程打贏黃巾前阿米不登場；登場後與一般流程照舊
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { hideUnmetAmi, isAmiAppeared } from '../assets/scripts/core/systems/AmiPresence';
import { guideText } from '../assets/scripts/core/systems/GuideName';
import { heroWishCopy, loadHeroWishTable } from '../assets/scripts/core/systems/HeroWishes';
import { localResidentsAt } from '../assets/scripts/core/life/LifeLocalResidents';
import { academyTextOf } from '../assets/scripts/ui/core/AcademyFlowView';
import { detailActionBlockedText } from '../assets/scripts/ui/core/HallDetailActionStates';
import { planHallMissionAction } from '../assets/scripts/ui/core/HallMissionActionRouter';

const readJson = (path: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources', `${path}.json`), 'utf8'));
const table: Record<string, string> = readJson('i18n/zh-TW').strings ?? readJson('i18n/zh-TW');
const YELLOW = 'yellow-turban-outskirts';
const AMI = /阿米/;

/** 打包進畫面的文字來源：語系鍵、{@} 引用、資料寫死、程式常數 */
function samples(): string[] {
    const i18n = services().i18n;
    const lookup = (key: string): string => i18n.t(key);
    const notice = planHallMissionAction('execute', { selectedGeneralId: null, alreadyAccepted: false }) as { text: string };
    return [
        i18n.t('ui.guide.name'),
        i18n.tr('ui.guide.name', '阿米'),
        i18n.t('life.first_hint.step_1'),
        i18n.t('academy.onboard.train.hint'),
        i18n.t('academy.guide.welcome.body'),
        i18n.t('ui.academy.ux.guide_name'),
        i18n.t('life.marriage.host'),
        i18n.t('battle.autoplay.on'),
        i18n.t('mission.detail.ai_hint'),
        i18n.resolveRefs('頭盔{@ui.guide.name}客服'),
        guideText('委任已開啟：部署交由{@ui.guide.name}'),
        academyTextOf(lookup, 'ui.academy.flow.enroll.ami_hint'),
        academyTextOf((key) => key, 'ui.academy.flow.enroll.ami_hint'),
        detailActionBlockedText('need-general'),
        notice.text,
        heroWishCopy(loadHeroWishTable().wishes[0], 'offer', 'male'),
    ];
}

const residents = (): string[] => localResidentsAt({ cityId: 'luoyang', day: 3, slot: 3, vacancies: 99, seasonsElapsed: 8 }).map((r) => r.id);

async function withWorld(on: boolean, run: (session: any) => Promise<void>): Promise<void> {
    services().initialize();
    const i18n = services().i18n as any;
    const session = services().session;
    const before = session.createSnapshot();
    i18n.cache.clear();
    i18n.cache.set(i18n._locale, { strings: table, fonts: {} });
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setGeneralTemplates(readJson('data/generals'));
    session.configureFamily(readJson('data/family-config'));
    configureFirstYearFlow({ firstYearRework: on });
    try {
        await session.startNewGameWithStarters(5, readJson('data/generals'));
        await run(session);
    } finally {
        configureFirstYearFlow(null);
        await session.applySnapshot(before);
        i18n.cache.clear();
    }
}

const clear = async (session: any, clearedStageIds: string[]): Promise<void> => {
    await session.applySnapshot({ ...session.createSnapshot(), clearedStageIds });
};

function assertShown(): void {
    assert.isTrue(isAmiAppeared());
    const texts = samples();
    texts.forEach((text, i) => assert.isTrue(AMI.test(text), `第 ${i} 句該照舊有阿米：${text}`));
    assert.isTrue(residents().includes('npc_02'));
}

export function createAmiAppearSuite(): TestSuite {
    const suite = new TestSuite('AmiAppear');

    suite.test('新流程打贏黃巾前：沒登場，所有來源都不出現阿米', () => withWorld(true, async (session) => {
        for (const cleared of [[], ['some-other-stage']]) {
            await clear(session, cleared);
            assert.isFalse(session.hasMetAmi());
            assert.isFalse(isAmiAppeared());
            samples().forEach((text, i) => assert.isFalse(AMI.test(text), `第 ${i} 句漏了：${text}`));
            assert.equals('幫手', services().i18n.t('ui.guide.name'));
            assert.isFalse(residents().includes('npc_02'));
        }
    }));

    suite.test('打贏黃巾後照舊；存讀檔後仍成立', () => withWorld(true, async (session) => {
        await clear(session, [YELLOW]);
        assert.isTrue(session.hasMetAmi());
        assertShown();
        await clear(session, [YELLOW]);
        assert.isTrue(session.hasMetAmi());
    }));

    suite.test('開關關（含舊存檔）：一律已登場', () => withWorld(false, async (session) => {
        assert.isTrue(session.hasMetAmi());
        assertShown();
    }));

    suite.test('開關開但讀的是一般流程舊存檔：已登場', () => withWorld(false, async (session) => {
        configureFirstYearFlow({ firstYearRework: true });
        assert.isFalse(session.isReworkSave());
        assert.isTrue(session.hasMetAmi());
        assertShown();
    }));

    suite.test('沒有名字的文字原樣回傳', () => {
        assert.equals('城外很安靜', hideUnmetAmi('城外很安靜'));
    });

    return suite;
}
