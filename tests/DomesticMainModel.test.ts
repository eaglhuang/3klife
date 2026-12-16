/**
 * DomesticMainModel.test.ts — 內政新畫面流程：六格狀態、舉手、換人與還原（PROG-2-12384）
 *
 * Unity 對照：Presenter 的 EditMode 測試，用假的資料來源驅動。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { DOMESTIC_TASK_IDS, DOMESTIC_TASK_OUTPUT, domesticOutputFor, DomesticSeasonLog, DomesticTaskId, EMPTY_DOMESTIC_LOG } from '../assets/scripts/core/systems/DomesticTasks';
import { DomesticMainDeps, DomesticMainModel, DomesticTile } from '../assets/scripts/ui/core/DomesticMainModel';
import { DomesticPanelController } from '../assets/scripts/ui/core/DomesticPanelController';
import { DOMESTIC_TEXT } from '../assets/scripts/ui/core/DomesticText';

const person = (id: string, name: string, str: number, int: number, pol: number, cha: number) => ({ id, name, stats: { str, int, pol, cha } });
const LU = person('lu', '魯肅', 56, 96, 95, 92);
const FEI = person('fei', '張飛', 99, 52, 38, 74);
const PEOPLE = [person('wei', '魏延', 92, 70, 58, 72), person('diao', '貂蟬', 26, 81, 65, 100), LU, FEI];

function harness(patch: Partial<DomesticMainDeps> = {}) {
    const state = {
        season: 4,
        log: { ...EMPTY_DOMESTIC_LOG } as DomesticSeasonLog,
        seats: { farming: 'wei', commerce: 'diao' } as Partial<Record<DomesticTaskId, string>>,
        stock: { food: 180, gold: 1260, fame: 90, cityTroops: 1850 },
        caps: { food: 10000, gold: 1e9, fame: 2000, cityTroops: 3000 },
        /** 「工作:武將」：這個指派會被規則擋下 */
        refuse: '',
        magistrate: null as string | null,
    };
    const deps: DomesticMainDeps = {
        log: () => state.log,
        season: () => state.season,
        choose: async (task) => {
            const output = domesticOutputFor(task, PEOPLE.find((p) => p.id === state.seats[task])?.stats);
            const { resource } = DOMESTIC_TASK_OUTPUT[task];
            const granted = Math.min(output.amount, state.caps[resource] - state.stock[resource]);
            state.stock[resource] += granted;
            state.log = { lastSeason: state.season, lastTask: task };
            return { ok: true, output, granted } as unknown as Awaited<ReturnType<DomesticMainDeps['choose']>>;
        },
        candidates: () => PEOPLE,
        assignedUid: (task) => state.seats[task] ?? null,
        assign: (task, uid) => {
            if (uid === null) {
                delete state.seats[task];
                return true;
            }
            const taken = Object.values(state.seats);
            if (state.refuse === `${task}:${uid}` || state.seats[task] || taken.includes(uid) || taken.length >= 2) return false;
            state.seats[task] = uid;
            return true;
        },
        maxSlots: () => 2,
        stock: () => state.stock,
        caps: () => state.caps,
        profile: () => ({ personality: 'Brave', skills: {}, blocked: null }),
        suggestion: () => null,
        upgradeGold: () => 9000,
        skillName: (id) => id,
        magistrateCandidates: () => [],
        magistrateUid: () => state.magistrate,
        setMagistrate: (uid) => {
            state.magistrate = uid;
            return true;
        },
        ...patch,
    };
    const seats = (): string => DOMESTIC_TASK_IDS.map((task) => state.seats[task] ?? '-').join(',');
    return { state, seats, model: new DomesticMainModel(deps, new DomesticPanelController(deps)) };
}

const tile = (model: DomesticMainModel, seat: string): DomesticTile => model.main().tiles.find((item) => item.seat === seat)!;
const button = (model: DomesticMainModel, seat: string): string => {
    const action = tile(model, seat).action!;
    return `${action.state}|${action.label}|${action.sub}`;
};

export function createDomesticMainModelSuite(): TestSuite {
    const suite = new TestSuite('DomesticMainModel（內政新畫面 PROG-2-12384）');

    suite.test('按鈕寫的數字＝實際入帳；做完後自己「已做」、其他變灰', async () => {
        const { model } = harness();
        assert.equals('go|種田|糧草 +216', button(model, 'farming'));
        const { result } = await model.act('farming');
        assert.equals(216, result!.granted);
        assert.equals('done|這季已做|糧草 +216', button(model, 'farming'));
        assert.equals('off|練兵|這季已選農耕', button(model, 'arms'));
        assert.equals('這季做完了：種田，糧草 +216。下一季再選一件', model.main().hint.text);
        assert.equals('一季只能做一件，等下一季再選', (await model.act('arms')).message);
    });

    suite.test('已滿不給做、不用掉這季；快滿時寫實際拿得到的量', async () => {
        const { model, state } = harness();
        state.stock.cityTroops = 3000;
        assert.equals('full|練兵|兵源已滿', button(model, 'arms'));
        assert.equals('兵源已滿，做了也不會增加', (await model.act('arms')).message);
        assert.equals(null, state.log.lastSeason);
        state.stock.cityTroops = 2990;
        assert.equals('go|練兵|兵源 +10', button(model, 'arms'));
        assert.equals(10, (await model.act('arms')).result!.granted);
    });

    suite.test('選人：依產出排序，比較數字與公式一致，按了才換', () => {
        const { model, seats } = harness();
        model.open('farming');
        assert.equals('wei', model.picker()!.selectedId, '預設看現任');
        assert.equals(true, model.picker()!.buttons[0].disabled);
        model.select('lu');
        const view = model.picker()!;
        const want = domesticOutputFor('farming', LU.stats).amount;
        assert.equals('lu', view.rows[0].id);
        assert.equals(`糧草 216 →|${want}|多 ${want - 216}`, `${view.compare!.before}|${view.compare!.after}|${view.compare!.diff}`);
        assert.equals('換成魯肅,卸下魏延', view.buttons.map((item) => item.label).join(','));
        assert.equals('wei,diao,-,-,-', seats());
        assert.equals(null, model.press('go'));
        assert.equals('lu,diao,-,-,-', seats());
        assert.equals(null, model.picker(), '換完收起');
    });

    suite.test('不拿手的人推薦圈更高的人；真的沒有就不報名字', () => {
        const { model } = harness();
        model.open('farming');
        model.select('fei');
        const speech = model.picker()!.speech!;
        assert.equals('lu', speech.recommendId);
        assert.isTrue(speech.line.includes('魯肅') && !/[{}]/.test(speech.line), speech.line);
        const alone = harness({ candidates: () => [FEI] }).model;
        alone.open('farming');
        alone.select('fei');
        assert.equals(DOMESTIC_TEXT['domestic.line.alone.Brave.1'], alone.picker()!.speech!.line);
    });

    suite.test('從別格調人：原格空出；被擋下時兩格都還原', () => {
        const { model, state, seats } = harness();
        model.open('farming');
        model.select('diao');
        assert.equals('調貂蟬過來（商業會空）', model.picker()!.buttons[0].label);
        state.refuse = 'farming:diao';
        assert.equals('現在不能派這個人', model.press('go'));
        assert.equals('wei,diao,-,-,-', seats());
        state.refuse = '';
        assert.equals(null, model.press('go'));
        assert.equals('diao,-,-,-,-', seats());
    });

    suite.test('名額滿：先問換誰下來，返回不變動，選了才換', () => {
        const { model, seats } = harness();
        model.open('arms');
        model.select('fei');
        model.press('go');
        assert.equals('wei,diao', model.picker()!.rows.map((row) => row.id).join(','));
        assert.equals('主事名額滿了，換誰下來？', model.picker()!.now);
        model.press('back');
        assert.equals('fei', model.picker()!.selectedId);
        assert.equals('wei,diao,-,-,-', seats());
        model.press('go');
        model.select('diao');
        assert.equals('換下貂蟬，派張飛', model.picker()!.buttons[0].label);
        assert.equals(null, model.press('go'));
        assert.equals('wei,-,-,fei,-', seats());
    });

    suite.test('舉手：照建議做；按「我再想想」這季收起、下季再提', async () => {
        const tip = { task: 'farming' as const, reason: 'food2' as const, raiserUid: 'diao', governorUid: 'wei' };
        const box: { state?: ReturnType<typeof harness>['state'] } = {};
        const { model, state } = harness({ suggestion: () => (box.state!.log.lastSeason === box.state!.season ? null : tip) });
        box.state = state;
        const raise = model.main().raise!;
        assert.equals('主公！糧草只剩 180，出征會不夠吃！快叫魏延去種田！', raise.line);
        assert.equals('好，就種田', raise.yes);
        assert.isTrue(tile(model, 'commerce').face.raising && tile(model, 'farming').suggested);
        model.hushTip();
        assert.equals(null, model.main().raise);
        state.season += 1;
        assert.isTrue(model.main().raise !== null);
        await model.acceptTip();
        assert.equals('farming', state.log.lastTask);
        assert.equals(null, model.main().raise);
    });

    suite.test('不能派的人排最後、變暗、按鈕不能按，並寫原因', () => {
        const { model } = harness({ profile: (uid) => ({ personality: 'Wise', skills: {}, blocked: uid === 'lu' ? 'academy' : null }) });
        model.open('farming');
        model.select('lu');
        const view = model.picker()!;
        const last = view.rows[view.rows.length - 1];
        assert.equals('lu|修業中|true', `${last.id}|${last.status}|${last.dim}`);
        assert.equals(true, view.buttons[0].disabled);
    });

    suite.test('縣令：沒孩子說明原因；有孩子可任命與卸下，圈上寫百分比', () => {
        assert.equals('還沒有孩子能當', harness().model.open('magistrate'));
        const { model, state } = harness({ magistrateCandidates: () => [{ id: 'kid', name: '小寶', pol: 70 }] });
        assert.equals(null, model.open('magistrate'));
        assert.equals('+34%', model.picker()!.rows[0].gainText);
        model.press('go');
        assert.equals('kid', state.magistrate);
        model.open('magistrate');
        model.press('off');
        assert.equals(null, state.magistrate);
    });

    suite.test('文字齊全：五項×三程度×四性格都有台詞，且與翻譯申請檔同值', () => {
        for (const task of DOMESTIC_TASK_IDS) {
            for (const level of ['strong', 'mid', 'weak']) {
                for (const type of ['Loyal', 'Brave', 'Wise', 'Playful']) assert.isTrue(!!DOMESTIC_TEXT[`domestic.line.${task}.${level}.${type}.1`], `${task}.${level}.${type}`);
            }
        }
        const requests = new Map<string, string>();
        for (const file of ['PROG-2-12384.json', 'PROG-2-12384-main.json']) {
            const full = path.join(__dirname, '../i18n-requests', file);
            // 翻譯管理員收件後會移走申請檔，那之後就不比對
            if (!fs.existsSync(full)) return;
            for (const item of JSON.parse(fs.readFileSync(full, 'utf8')).requests) requests.set(item.key, item.zhTW);
        }
        for (const [key, text] of Object.entries(DOMESTIC_TEXT)) assert.equals(text, requests.get(key), key);
    });

    return suite;
}
