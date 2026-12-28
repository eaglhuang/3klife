// @spec-source → 總PM 12/28「安全修補確認與使用者裁決」：統軍加成（係數先全 0、單項與總上限、開關 ?troopCommand=1 預設關）
/**
 * TroopCommandBonus — 統軍加成的 headless 測試。
 * 重點：全 0 係數時乘數恰為 1；單項與總上限生效；負值／NaN／缺值安全；每個來源都有接到算式；開關需 PREVIEW。
 */
import { TestSuite, assert } from './TestRunner';
import {
    calculateTroopCommandMultiplier,
    equipmentGainOf,
    normalizeSource,
    troopCommandEnabled,
    TROOP_COMMAND_CONFIG,
    TROOP_COMMAND_SOURCE_IDS,
    type TroopCommandConfig,
    type TroopCommandInput,
    type TroopCommandSourceConfig,
    type TroopCommandSourceId,
} from '../assets/scripts/core/systems/TroopCommandBonus';
import type { EquipModifierItem } from '../assets/scripts/core/systems/EquipmentBonus';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/** 每個來源的一組「會有正值」的輸入，用於檢查每個來源都接到算式上。 */
const SAMPLE: Record<TroopCommandSourceId, TroopCommandInput> = {
    academy: { academyGrade: 'A' },
    stats: { stats: { str: 50 } },
    equipment: { equipGain: 100 },
    tactic: { tacticCount: 2 },
    ultimate: { ultimateCount: 1 },
    family: { familyCount: 1 },
    tally: { tally: { quality: 'SR', star: 2 } },
    item: { itemCount: 1 },
    network: { networkCount: 2 },
    mood: { mood: 50 },
    fame: { fame: 300 },
    rank: { rank: 5 },
    merit: { meritCount: 1 },
    bloodline: { bloodlineCount: 1 },
    aptitude: { aptitude: 'B' },
    stamina: { stamina: 50 },
};

const FULL_INPUT: TroopCommandInput = {
    academyGrade: 'S',
    stats: { str: 100, int: 100, lea: 100, luk: 100, cha: 100, pol: 100 },
    equipGain: 600,
    tacticCount: 4,
    ultimateCount: 3,
    familyCount: 3,
    tally: { quality: 'UR', star: 5 },
    itemCount: 3,
    networkCount: 10,
    mood: 100,
    fame: 1500,
    rank: 10,
    meritCount: 10,
    bloodlineCount: 6,
    aptitude: 'S',
    stamina: 100,
};

/** 測試用設定：所有來源先給 coef 0、cap 1，再用 over 覆寫指定來源。 */
function configWith(
    over: Partial<Record<TroopCommandSourceId, Partial<TroopCommandSourceConfig>>>,
    opts: { totalCap?: number; coef?: number; cap?: number; abilityBase?: number } = {},
): TroopCommandConfig {
    const sources = {} as Record<TroopCommandSourceId, TroopCommandSourceConfig>;
    for (const id of TROOP_COMMAND_SOURCE_IDS) {
        sources[id] = { ...TROOP_COMMAND_CONFIG.sources[id], coef: opts.coef ?? 0, cap: opts.cap ?? 1, ...(over[id] ?? {}) };
    }
    return { ...TROOP_COMMAND_CONFIG, status: 'test', totalCap: opts.totalCap ?? 1, abilityBase: opts.abilityBase ?? 0, sources };
}

export function createTroopCommandBonusSuite(): TestSuite {
    const suite = new TestSuite('TroopCommandBonus');

    suite.test('資料檔（c9 暫定）：16 個來源都有一筆設定；學府、名聲、官階、裝備、奧義、戰功係數 1，精力係數 0；總上限 3.0，能力比基準 204', () => {
        assert.equals(16, TROOP_COMMAND_SOURCE_IDS.length, '來源數');
        const on = ['academy', 'equipment', 'ultimate', 'fame', 'rank', 'merit'];
        for (const id of TROOP_COMMAND_SOURCE_IDS) {
            const cfg = TROOP_COMMAND_CONFIG.sources[id];
            assert.equals(true, !!cfg, `${id} 有設定`);
            assert.equals(on.includes(id) ? 1 : 0, cfg.coef, `${id} 係數`);
            assert.equals(0.5, cfg.cap, `${id} 單項上限`);
        }
        assert.equals(0, TROOP_COMMAND_CONFIG.sources.stamina.coef, '精力係數 0');
        assert.equals(3, TROOP_COMMAND_CONFIG.totalCap, '總上限');
        assert.equals(204, TROOP_COMMAND_CONFIG.abilityBase, '能力比基準');
    });

    suite.test('全 0：係數全 0 時乘數恰為 1（嚴格相等），含滿值輸入與無輸入；正式設定無輸入時亦為 1', () => {
        const zero = configWith({}, { coef: 0, abilityBase: 204 });
        assert.equals(1, calculateTroopCommandMultiplier(FULL_INPUT, zero).multiplier, '滿值輸入');
        assert.equals(1, calculateTroopCommandMultiplier({}).multiplier, '空輸入');
        assert.equals(1, calculateTroopCommandMultiplier(null).multiplier, 'null 輸入');
        assert.equals(0, calculateTroopCommandMultiplier(FULL_INPUT, zero).total, '總加成為 0');
    });

    suite.test('能力比（c9）：加成乘 (str＋int＋lea)／基準；能力缺值為 0 加成；基準 0 時不乘', () => {
        const cfg = configWith({ fame: { coef: 1, cap: 0.5 } }, { totalCap: 3, abilityBase: 204 });
        const half = calculateTroopCommandMultiplier({ fame: 300, ability: 102 }, cfg);
        assert.equals(true, near(half.multiplier, 1.1), `能力 102／204＝0.5，0.2×0.5＝0.1，乘數 1.1（實際 ${half.multiplier}）`);
        assert.equals(true, near(calculateTroopCommandMultiplier({ fame: 300, ability: 408 }, cfg).multiplier, 1.4), '能力 408＝2 倍');
        assert.equals(1, calculateTroopCommandMultiplier({ fame: 300 }, cfg).multiplier, '能力缺值為 0');
        const off = configWith({ fame: { coef: 1, cap: 0.5 } }, { totalCap: 3, abilityBase: 0 });
        assert.equals(true, near(calculateTroopCommandMultiplier({ fame: 300, ability: 102 }, off).multiplier, 1.2), '基準 0 時不乘能力');
    });

    suite.test('單項上限：coef 1、輸入觸頂時，加成被夾在 cap（0.05），且 capped 為 true', () => {
        const cfg = configWith({ fame: { coef: 1, cap: 0.05 } });
        const r = calculateTroopCommandMultiplier({ fame: 1500 }, cfg);
        const fame = r.items.find((i) => i.id === 'fame');
        assert.equals(true, !!fame && near(fame.bonus, 0.05), '單項加成 = cap');
        assert.equals(true, !!fame && fame.capped, '標示已觸頂');
        assert.equals(true, near(r.multiplier, 1.05), '乘數 1.05');
    });

    suite.test('總上限：所有來源滿值，加總 16 夾在 totalCap（0.3），乘數 1.3', () => {
        const cfg = configWith({}, { coef: 1, cap: 1, totalCap: 0.3 });
        const r = calculateTroopCommandMultiplier(FULL_INPUT, cfg);
        assert.equals(true, r.sum > 0.3, `加總 ${r.sum} 超過總上限（數值隨資料檔除數變動，不寫死）`);
        assert.equals(true, near(r.total, 0.3), '總加成夾在總上限');
        assert.equals(true, r.totalCapped, '標示總上限已觸及');
        assert.equals(true, near(r.multiplier, 1.3), '乘數 1.3');
    });

    suite.test('總上限未觸及時不夾，totalCapped 為 false', () => {
        const cfg = configWith({ fame: { coef: 1, cap: 0.05 } }, { totalCap: 0.3 });
        const r = calculateTroopCommandMultiplier({ fame: 1500 }, cfg);
        assert.equals(false, r.totalCapped, '未觸及');
        assert.equals(true, near(r.total, 0.05), '總加成 = 單項');
    });

    suite.test('正規化：六圍取六項平均（除數取自資料檔）；官階 1 為 0、10 為 1、5.5 為 0.5', () => {
        const stats = { stats: { str: 100, int: 100, lea: 100 } };
        assert.equals(true, near(normalizeSource('stats', stats), 300 / TROOP_COMMAND_CONFIG.sources.stats.norm! / 6), '六圍平均（除數取自資料檔）');
        assert.equals(true, near(normalizeSource('rank', { rank: 1 }), 0), '官階 1');
        assert.equals(true, near(normalizeSource('rank', { rank: 10 }), 1), '官階 10');
        assert.equals(true, near(normalizeSource('rank', { rank: 5.5 }), 0.5), '官階 5.5');
        assert.equals(true, near(normalizeSource('academy', { academyGrade: 'B' }), 0.5), '學府 B');
        assert.equals(true, near(normalizeSource('academy', { academyGrade: 'toString' }), 0), '學府表不吃原型鏈');
        assert.equals(true, near(normalizeSource('tally', { tally: { quality: 'SSR', star: 4 } }), 0.6), '虎符 SSR×4★');
    });

    suite.test('負值、NaN、無限大、缺值、未知等第：一律當 0，不拋例外', () => {
        const cfg = configWith({}, { coef: 1, cap: 1, totalCap: 1 });
        const weird: TroopCommandInput = {
            academyGrade: 'toString',
            stats: { str: NaN, int: -5, lea: Infinity },
            equipGain: NaN,
            tacticCount: -2,
            ultimateCount: null,
            familyCount: undefined,
            tally: { quality: 'constructor', star: NaN },
            itemCount: -1,
            networkCount: Infinity,
            mood: -100,
            fame: NaN,
            rank: NaN,
            meritCount: -3,
            bloodlineCount: NaN,
            aptitude: 'Z',
            stamina: -50,
        };
        const r = calculateTroopCommandMultiplier(weird, cfg);
        for (const item of r.items) assert.equals(0, item.x, `${item.id} 強度為 0`);
        assert.equals(1, r.multiplier, '全部異常值時乘數為 1');
        assert.equals(true, Number.isFinite(r.multiplier), '乘數有限');
    });

    suite.test('rank 缺值與越界：缺值為 0，99 夾到 10（強度 1），-3 夾到 1（強度 0）', () => {
        assert.equals(0, normalizeSource('rank', {}), '缺值');
        assert.equals(1, normalizeSource('rank', { rank: 99 }), '99 夾到 10');
        assert.equals(0, normalizeSource('rank', { rank: -3 }), '-3 夾到 1');
    });

    suite.test('設定異常：負係數、負上限、NaN 總上限一律當 0，乘數仍為 1', () => {
        const negCoef = configWith({ fame: { coef: -1, cap: 0.05 } });
        assert.equals(1, calculateTroopCommandMultiplier({ fame: 1500 }, negCoef).multiplier, '負係數');
        const negCap = configWith({ fame: { coef: 1, cap: -0.05 } });
        assert.equals(1, calculateTroopCommandMultiplier({ fame: 1500 }, negCap).multiplier, '負上限');
        const nanTotal = configWith({ fame: { coef: 1, cap: 0.05 } }, { totalCap: NaN });
        assert.equals(1, calculateTroopCommandMultiplier({ fame: 1500 }, nanTotal).multiplier, 'NaN 總上限');
    });

    suite.test('每個來源都有接到算式：只開一個來源時，該來源有加成、其他來源為 0', () => {
        for (const id of TROOP_COMMAND_SOURCE_IDS) {
            const over: Partial<Record<TroopCommandSourceId, Partial<TroopCommandSourceConfig>>> = { [id]: { coef: 1, cap: 1 } };
            const cfg = configWith(over, { totalCap: 1 });
            const r = calculateTroopCommandMultiplier(SAMPLE[id], cfg);
            const hit = r.items.find((i) => i.id === id);
            assert.equals(true, !!hit && hit.bonus > 0, `${id} 有加成`);
            assert.equals(true, near(r.sum, hit ? hit.bonus : -1), `${id} 其他來源不貢獻`);
        }
    });

    suite.test('明細順序與來源表一致（16 筆，依 TROOP_COMMAND_SOURCE_IDS）', () => {
        const r = calculateTroopCommandMultiplier(FULL_INPUT);
        assert.equals(JSON.stringify([...TROOP_COMMAND_SOURCE_IDS]), JSON.stringify(r.items.map((i) => i.id)), '順序');
    });

    suite.test('裝備來源：equipmentGainOf 取 applyEquipBonuses 合入後的增量總和（SSR 武器 60 → 武力、智力各 60；R 防具 10 → 統帥、生命各 10）', () => {
        const items: EquipModifierItem[] = [
            { kind: 'WEAPON', quality: 'SSR', bonus: 60 },
            { kind: 'ARMOR', quality: 'R', bonus: 10 },
        ];
        assert.equals(140, equipmentGainOf(items), '增量總和');
        assert.equals(0, equipmentGainOf([]), '無裝備為 0');
        assert.equals(0, equipmentGainOf([{ kind: 'TREASURE', quality: 'SSR', bonus: 80 }]), '進階欄不加成');
    });

    suite.test('開關：只有預覽建置且 ?troopCommand=1 才開，預設關', () => {
        assert.equals(false, troopCommandEnabled(false, '?troopCommand=1'), '非預覽建置關');
        assert.equals(true, troopCommandEnabled(true, '?troopCommand=1'), '預覽＋參數開');
        assert.equals(true, troopCommandEnabled(true, '?a=1&troopCommand=1'), '參數在中間');
        assert.equals(true, troopCommandEnabled(true, '?troopCommand=1&b=2'), '參數在前');
        assert.equals(false, troopCommandEnabled(true, '?troopCommand=0'), '值為 0 關');
        assert.equals(false, troopCommandEnabled(true, '?troopCommand=10'), '不是完整值');
        assert.equals(false, troopCommandEnabled(true, ''), '沒有參數預設關');
        assert.equals(false, troopCommandEnabled(true, null), '無網址關');
    });

    return suite;
}
