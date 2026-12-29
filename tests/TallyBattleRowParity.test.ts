/**
 * TallyBattleRowParity — 戰場卡列與編制頁對同一張虎符的「出陣判定」與「蓋灰」必須一致（19 張）。
 * 16 張已接被動：可出陣、不灰、不顯示原因。南蠻象兵／勇士／豹騎：擋、蓋灰、且兩頁都有說得出的原因文字。
 *
 * 呼叫端路徑（不改呼叫端）：
 *  - 戰場卡列：TigerTallyComposite.setCards → buildTallyCardFaceB({ ...localizeTallyCard(data), pendingEffect: isTallyCardPendingEffect(data) })
 *    資料形狀與開戰相同：BattleSceneLoader.buildTallyCards（目錄卡整筆，含 tacticId／battleSkillId）。
 *  - 編制頁：SortieSetupController 的 SortieDeckCardInfo（cardId＝tacticId、battleSkillId，沒有 tacticId 欄位）。
 * TigerTallyComposite 是 cc 元件、無法在純 Node 建實例，所以這裡重走它的判定與 face 建構那一段，不是實例化元件。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController, type SortieDeckCardInfo } from '../assets/scripts/ui/core/SortieSetupController';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { buildTallyCardFaceB } from '../assets/scripts/core/systems/TallyCardStyle';
import { localizeTallyCard } from '../assets/scripts/battle/shared/TallyCardLabel';
import { buildTallyCards } from '../assets/scripts/battle/views/BattleSceneLoader';
import type { TallyCardData } from '../assets/scripts/shared/TallyCardContract';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { parsePreBattleWeights, type PreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import * as fs from 'fs';
import * as path from 'path';

/** 南蠻三張維持擋（與 TallyPendingEffect 的裁定表一致；此處是驗收基準，不得為了過測試而改） */
const KEPT_BLOCKED = ['tiger-tally-nan-man', 'tiger-tally-nan-man-yong-shi', 'tiger-tally-nan-man-bao-qi'];
/** 16 張已接被動（與 TallyPassiveEndToEnd.test.ts 的 CASES 同一批） */
const PASSIVE_16 = [
    'tiger-tally-dan-yang', 'tiger-tally-tie-qi', 'tiger-tally-changshan-nu', 'tiger-tally-teng-jia',
    'tiger-tally-xian-deng', 'tiger-tally-jie-fan', 'tiger-tally-da-qiao', 'tiger-tally-wu-guo',
    'tiger-tally-jin-fan', 'tiger-tally-bai-er', 'tiger-tally-yuan-rong', 'tiger-tally-long-dan',
    'tiger-tally-hu-chi-fu', 'tiger-tally-e-lai-fu', 'tiger-tally-feng-xiao-fu', 'tiger-tally-lang-gu-fu',
];
/** 本次範圍：16 + 3 = 19 張（目錄全體 40 張，其餘不在本次判定範圍） */
const SCOPE_19 = [...PASSIVE_16, ...KEPT_BLOCKED];

function loadWeights(): PreBattleWeights {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

const officer = (id: string, name: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as unknown as GeneralConfig);

async function session(): Promise<GameSession> {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([officer('cao-cao', '曹操', { lea: 95 })]));
    assert.isTrue(await s.setLeadGeneral('cao-cao'));
    return s;
}

function ownedView(s: GameSession, owned: string[]): GameSession {
    const map = Object.fromEntries(owned.map((id, i) => [`u${i}`, { templateId: id }]));
    return Object.create(s, { tallyCards: { get: () => map } }) as GameSession;
}

/** 戰場卡列的資料：開戰真實形狀（buildTallyCards 回傳目錄卡整筆） */
function battlefieldData(tacticId: string): TallyCardData {
    const card = buildTallyCards([tacticId])[0];
    assert.isTrue(card !== undefined && card.tacticId === tacticId, `戰場資料形狀含 tacticId：${tacticId}`);
    return card;
}

/** 編制頁的資料：SortieDeckCardInfo（與 SortieSetupController 的目錄來源同形狀；沒有 tacticId 欄位） */
function editPageData(tacticId: string): SortieDeckCardInfo {
    const c = buildTallyCardCatalog().get(tacticId)!;
    return { cardId: c.tacticId ?? '', name: c.unitName, unitType: c.unitType, rarity: c.rarity, battleSkillId: c.battleSkillId };
}

/** 戰場卡列的 face：與 TigerTallyComposite 同一呼叫（pendingEffect 由 isTallyCardPendingEffect 給） */
function battleRowFace(data: TallyCardData) {
    return buildTallyCardFaceB({ ...localizeTallyCard(data), pendingEffect: isTallyCardPendingEffect(data) });
}

/** 編制頁判定：沿用 SortieSetupController 的 isTallyCardPendingEffect(c) 呼叫 */
function editPageBlocked(c: SortieDeckCardInfo): boolean {
    return isTallyCardPendingEffect(c);
}

export function createTallyBattleRowParitySuite(): TestSuite {
    const suite = new TestSuite('TallyBattleRowParity（戰場卡列＝編制頁判定，19 張）');
    const catalog = buildTallyCardCatalog();
    const allIds = SCOPE_19;
    const passiveIds = PASSIVE_16;

    suite.test('範圍 19 張：16 張已接被動（目錄內）＋ 3 張南蠻仍擋（目錄內）', () => {
        assert.equals(19, SCOPE_19.length, '範圍張數');
        assert.equals(16, PASSIVE_16.length, '放行張數');
        for (const id of SCOPE_19) assert.isTrue(catalog.has(id), `目錄有 ${id}`);
    });

    suite.test('戰場卡列：16 張可拖上場、不蓋灰、不顯示待補字', () => {
        for (const id of passiveIds) {
            const data = battlefieldData(id);
            assert.isFalse(isTallyCardPendingEffect(data), `${id} 出陣判定放行`);
            const face = battleRowFace(data);
            assert.isFalse(face.grayed, `${id} 不蓋灰`);
            assert.equals('', face.pendingText, `${id} 無待補字`);
        }
    });

    suite.test('戰場卡列：3 張南蠻擋住、蓋灰，且有原因文字（待補字非空）', () => {
        for (const id of KEPT_BLOCKED) {
            const data = battlefieldData(id);
            assert.isTrue(isTallyCardPendingEffect(data), `${id} 出陣判定擋`);
            const face = battleRowFace(data);
            assert.isTrue(face.grayed, `${id} 蓋灰`);
            assert.isTrue(face.pendingText.length > 0, `${id} 卡面有原因字`);
        }
    });

    suite.test('兩頁一致：19 張逐張，編制頁判定＝戰場卡列判定（擋與否、蓋灰）', () => {
        for (const id of allIds) {
            const row = isTallyCardPendingEffect(battlefieldData(id));
            const edit = editPageBlocked(editPageData(id));
            assert.equals(row, edit, `${id} 兩頁判定一致`);
            assert.equals(row, battleRowFace(battlefieldData(id)).grayed, `${id} 戰場蓋灰與判定一致`);
        }
    });

    suite.test('編制頁：3 張南蠻選取被擋，且提示文字非空（sortieNotice）', async () => {
        const s = await session();
        const ctrl = new SortieSetupController({
            session: ownedView(s, KEPT_BLOCKED) as never,
            prebattle: { weights: loadWeights(), encounters: () => [], currentEncounterId: () => null, cards: () => allIds.map((id) => editPageData(id)) },
        });
        for (const id of KEPT_BLOCKED) {
            const outcome = await ctrl.toggleDeckPick(id);
            assert.equals('pending', outcome, `${id} 手選被擋`);
            assert.isTrue(ctrl.getView().texts.sortieNotice.length > 0, `${id} 編制頁有說明字`);
        }
    });

    return suite;
}
