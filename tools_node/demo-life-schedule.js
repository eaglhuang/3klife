#!/usr/bin/env node
/**
 * demo-life-schedule.js — 五位人物 30 天作息示範（PROG-2-12774）。
 * 用法：node tools_node/demo-life-schedule.js <輸出.md>
 * 劇情（打敗仗、戰死、結親、派練兵）是示範用的假設，不是史實，也不寫任何存檔。
 */
const fs = require('fs');
const path = require('path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'commonjs', target: 'es2019', esModuleInterop: true } });

const ROOT = path.join(__dirname, '..');
const load = (rel) => require(path.join(ROOT, 'assets/scripts/shared', rel));
const data = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data', name), 'utf8'));
const P = load('LifeProfileStore');
const S = load('LifeSchedule');
const { adaptHeroScheduleTable } = load('HeroScheduleTable');
const { adaptRelationSeeds } = load('HeroRelationSeeds');

const table = adaptHeroScheduleTable(data('hero-daily-schedule-spring.json'));
const seeds = adaptRelationSeeds(data('hero-relationship-seeds-v1.json'), data('historical-relations.json'));
const generals = new Map(data('generals.json').map((g) => [g.id, g]));
generals.set('xiahou-shi', { id: 'xiahou-shi', name: '夏侯氏', gender: '女', age: 25, role: 'Support', str: 30, int: 70, pol: 68, cha: 80 });

const DAYS = 30;
const BORN_DAY = 14;
const BABY = 'zhang-baby';
const state = {};
const married = new Set(['xiahou-shi']);
const ctx = {
    parentsOf: (id) => (id === BABY ? ['zhang-fei', 'xiahou-shi'] : seeds.parentsOf(id)),
    spouseOf: (id) => (id === 'xiahou-shi' ? ['zhang-fei'] : id === 'zhang-fei' ? ['xiahou-shi'] : seeds.spousesOf(id)),
    swornOf: (id) => seeds.swornOf(id),
    bloodlineOf: () => '',
};

const factsOf = (id) => {
    const g = generals.get(id);
    const named = table.named(g.name);
    const persona = named ? named.persona : S.personaFromStats({ str: g.str, int: g.int, cha: g.cha ?? 60 });
    return { g, persona, innate: S.innateTraits({ str: g.str, int: g.int, pol: g.pol, cha: g.cha ?? 60, persona }) };
};

function subjectOf(id) {
    const profile = P.readLifeProfile(state, id);
    if (id === BABY) {
        const father = factsOf('zhang-fei');
        const mother = factsOf('xiahou-shi');
        return { id, name: '張飛遺腹子', persona: 'P_BOLD', role: 'warrior', age: 0, married: false, sociability: 50, innate: S.childInnateTraits(father.innate, mother.innate, BABY), delta: profile?.traits ?? {} };
    }
    const f = factsOf(id);
    return {
        id, name: f.g.name, persona: f.persona,
        role: S.roleFromStats({ str: f.g.str, int: f.g.int, pol: f.g.pol, female: f.g.gender === '女', combat: f.g.role === 'Combat' }),
        age: f.g.age, married: married.has(id), sociability: f.g.cha ?? 60, innate: f.innate, delta: profile?.traits ?? {},
    };
}

const befriend = (a, b, strength) => P.updateLifeProfile(state, a, 'fine', (p) => P.putRelation(p, { target: b, kind: 'companion', strength, cause: 'N', season: 0 }));

const MAIN = ['guan-yu', 'lu-bu', 'diao-chan', 'liao-hua', BABY];
const FRIENDS = ['zhang-fei', 'zhao-yun', 'zhang-liao', 'da-qiao', 'xiahou-shi'];
befriend('guan-yu', 'zhao-yun', 60);
befriend('lu-bu', 'zhang-liao', 55);
befriend('liao-hua', 'zhang-fei', 70);

const events = {}; // 人 → 最近大事（含發生日）
const note = (id, type, day, targetId, weight) => (events[id] ??= []).push({ type, day, targetId, weight });
const story = [];
const history = {};
const nudgeLog = [];
const encounterLog = [];

for (let day = 1; day <= DAYS; day++) {
    if (day === 5) {
        for (const id of ['lu-bu', 'liao-hua']) {
            note(id, 'defeat', day);
            P.updateLifeProfile(state, id, 'fine', (p) => P.addLifeEvent(p, { type: 'defeat', season: 0, target: '' }));
        }
        story.push([day, '呂布、廖化打了敗仗']);
    }
    if (day === 10) {
        const living = ['guan-yu', 'liao-hua', 'xiahou-shi', 'lu-bu', 'diao-chan', 'zhao-yun'];
        const out = P.applyLifeDeaths(state, ctx, [{ victimId: 'zhang-fei', killerId: 'lu-bu', slain: true }], living, 0, () => 'fine', seeds);
        // 好友過世的分量比親人、結義輕
        for (const w of out.weights) note(w.who, 'kinDeath', day, w.victim, w.weight);
        story.push([day, `張飛戰死（示範假設：被呂布所殺）。記仇：${out.grudges.map((g) => `${generals.get(g.who).name}→${generals.get(g.against).name}`).join('、')}`]);
    }
    if (day === 12) {
        befriend('diao-chan', 'da-qiao', 75);
        story.push([day, '貂蟬和大喬成了好友']);
    }
    if (day === BORN_DAY) {
        P.inheritGrudges(state, BABY, ['xiahou-shi'], 0);
        story.push([day, '張飛遺腹子出生（母：夏侯氏），繼承母親的仇，強度對折']);
    }
    if (day === 18) {
        for (const [a, b] of [['lu-bu', 'diao-chan'], ['diao-chan', 'lu-bu']]) {
            married.add(a);
            note(a, 'married', day, b);
            P.updateLifeProfile(state, a, 'fine', (p) => {
                P.putRelation(p, { target: b, kind: 'married', strength: 80, cause: 'N', season: 0 });
                P.addLifeEvent(p, { type: 'married', season: 0, target: b });
            });
        }
        story.push([day, '呂布與貂蟬結親']);
    }
    if (day === 22) story.push([day, '玩家開始常派廖化練兵']);

    const planned = {};
    const plan = (id, extra = {}) => {
        const result = S.formulaScheduleProvider.plan({
            seed: 'demo-1223', startDay: day, days: 1, season: 0, subject: subjectOf(id), table,
            events: events[id] ?? [], previous: [6, 5, 4, 3, 2, 1].flatMap((n) => history[id]?.[day - n] ?? []), ...extra,
        });
        (history[id] ??= {})[day] = result.slots;
        planned[id] = result;
        return result;
    };
    const asFriend = (id, friendship) => ({ id, friendship, sociability: generals.get(id).cha ?? 60, slots: planned[id]?.slots ?? [] });

    for (const id of FRIENDS) if (!(id === 'zhang-fei' && day >= 10)) plan(id);
    // 呂布排在關羽前面，才看得到兩人會不會撞上
    for (const id of ['lu-bu', 'guan-yu', 'diao-chan', 'liao-hua', BABY]) {
        if (id === BABY) {
            if (day >= BORN_DAY) plan(id, { parents: [asFriend('xiahou-shi', 100)] });
            continue;
        }
        const friends = (P.readLifeProfile(state, id)?.relations ?? [])
            .filter((r) => (r.kind === 'companion' || r.kind === 'married') && planned[r.target])
            .map((r) => asFriend(r.target, r.strength));
        const fixed = [];
        if (id === 'guan-yu' && (day === 7 || day === 8)) for (const period of ['morning', 'noon', 'afternoon']) fixed.push({ day, period, kind: 'expedition', locationId: 'mil_city' });
        if (id === 'liao-hua' && day % 7 === 3) fixed.push({ day, period: 'morning', kind: 'quest', locationId: 'mil_barracks' });
        const player = id === 'liao-hua' && day >= 22 ? { trainOrders: 5 } : undefined;
        const grudges = (P.readLifeProfile(state, id)?.relations ?? []).filter((r) => r.kind === 'grudge').map((r) => ({ targetId: r.target, strength: r.strength }));
        const enemies = grudges.filter((g) => planned[g.targetId]).map((g) => ({ id: g.targetId, slots: planned[g.targetId].slots }));
        const out = plan(id, { friends, fixed, player, grudges, enemies, encounterLog });
        encounterLog.push(...out.encounters);
        for (const e of out.encounters) story.push([day, `撞上掛鉤 ${e.code}（${generals.get(e.selfId).name}／${generals.get(e.enemyId).name}，${e.period}）`]);
        for (const n of out.nudges) {
            P.updateLifeProfile(state, id, 'fine', (p) => P.nudgeTrait(p, n.trait, n.delta));
            nudgeLog.push({ day, id, ...n });
        }
    }
}

// ── 中文輸出 ────────────────────────────────────────────────────────────
const PLACE = {
    mil_barracks: '兵營', mil_arena: '演武場', mil_range: '靶場', mil_city: '城防', mil_granary: '糧倉', gov_office: '官署', gov_strategy: '軍議廳', gov_library: '藏書閣',
    gov_hall: '議事堂', gov_stable: '馬廄', gov_vault: '府庫', mkt_tavern: '酒樓', mkt_teahouse: '茶肆', mkt_inn: '客棧', mkt_street: '大街', mkt_smithy: '鐵匠鋪',
    mkt_tailor: '布莊', mkt_bookshop: '書肆', mkt_pharmacy: '藥鋪', mkt_grocery: '雜貨鋪', mkt_clinic: '醫館', mkt_theater: '戲台', mkt_guild: '行會', mkt_pawn: '當鋪',
    mkt_carpenter: '木工坊', mkt_bath: '澡堂', edu_temple: '文廟', out_bamboo: '竹林', home_lord_mansion: '家中',
};
const ACT = {
    solo_training: '獨自練功', archery_practice: '練弓', read_scrolls: '讀書卷', quiet_prayer: '靜坐追思', drink_alone: '一個人喝悶酒', drink_social: '找人喝酒', tea_and_chat: '喝茶聊天',
    stroll_market: '逛街', watch_opera: '看戲', relax_bath: '泡澡鬆筋骨', parttime_work: '打工', walk_outside: '出外走走', time_with_family: '陪家人', rest_home: '回家休息',
    expedition: '出征', quest: '出任務', sleep: '睡覺', nap: '打盹', nurse_and_play: '吃奶玩耍', babble_play: '咿呀玩鬧', follow_elder: '跟著大人', rest_inn: '住店歇息', rest_barracks: '回營歇息',
    drill_weapon: '操練兵器', heavy_drink: '大碗喝酒', eat_meat_drink: '吃肉喝酒', spar_duel: '比武切磋', parttime_or_buy: '接活或修甲', plan_march: '議行軍', eat_hear_rumor: '吃飯聽消息', observe_drill: '看操練',
    debate_tactics: '論兵法', handle_affairs: '辦公文', inspect_stalls: '巡街查價', check_grain: '查糧', social_locals: '與鄉親往來', archery_drill: '射箭操練', eat_browse: '用飯閒逛',
    spar_practice: '對練', buy_cloth: '買布', patrol_wall: '巡城牆', tea_light_meal: '喝茶用點心', care_horse: '照料戰馬', read_military: '讀兵書', study_records: '研讀典籍',
    tea_and_chess: '品茶下棋', draft_policy: '擬政策', buy_herbs: '買藥材', morning_audit: '晨間查帳', check_prices: '查市價', treasury_check: '點府庫', calm_tea: '靜心喝茶',
    steady_archery: '穩射練弓', tea_rest: '喝茶歇腳', help_clinic: '醫館幫忙', morning_gossip: '晨間閒聊', social_meal: '聚餐', trick_spar: '巧招切磋', watch_story: '聽說書',
    listen_rumor: '探聽消息', clever_plan: '出點子', check_bounty: '看懸賞', wine_and_intel: '喝酒套消息', smart_routing: '盤算路線', chat_merchants: '和商人聊', appraise_goods: '鑑貨',
    morning_browse: '晨間閒逛', chat_and_tea: '品茶談天', check_gadgets: '看新奇玩意', show_skill: '露一手', grand_meal: '擺一桌好菜', polish_weapon: '擦亮兵器', strut_patrol: '威風巡街',
    formal_advice: '獻策', refined_tea: '雅茶', order_robe: '訂製衣袍', appreciate_art: '賞玩', formal_court: '朝會', host_banquet: '設宴', review_titles: '查閱功名', pick_silk: '挑絲綢',
    spring_bath: '春浴', read_chunqiu: '夜讀春秋', solo_duel_wait: '立戟等人挑戰', appreciate_music: '聽曲', vigilant_patrol: '謹慎巡防', keep_vigil: '守靈', sit_alone: '獨自坐著', stare_memento: '看著舊物出神', walk_alone: '一個人走走', silent_meal: '默默吃飯', sleepless: '睡不著',
    visit_grave: '上墳', watch_enemy: '遠遠盯著仇人', friend_company: '讓人陪著坐', ask_enemy: '打聽仇人下落', hit_dummy: '對木人猛練', newlywed_meal: '新婚共餐', stroll_together: '並肩散步', furnish_home: '布置新家',
    tea_together: '一起喝茶', moon_together: '一起看月', bedtime_talk: '睡前說話', hold_baby: '抱孩子', soothe_baby: '哄孩子', buy_baby_things: '買孩子用品', pick_name: '翻書取名',
    watch_baby_sleep: '看孩子睡', night_feeding: '夜裡照看孩子', drink_sworn: '結義酒', spar_sworn: '結義過招', ride_together: '結伴出遊', oath_meal: '結義飯', night_talk: '聊到夜深', oversleep: '睡過頭', explore_shop: '逛沒去過的店', visit_friend: '去看朋友', crawl_play: '爬來爬去', sun_bath: '曬太陽', lullaby: '聽兒歌', child_kite: '放紙鳶', child_picture_book: '看圖冊', child_study: '認字', child_play: '玩耍', help_at_home: '幫家裡忙', play_sword: '耍木劍',
};
const nameOf = (id) => (id === BABY ? '張飛遺腹子' : id ? generals.get(id)?.name ?? id : '');
const PERIOD = { morning: '早', noon: '午', afternoon: '下午', evening: '傍晚', night: '夜' };
const WHY = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/PROG-2-12775.json'), 'utf8')).requests.map((r) => [r.key, r.zhTW]));
const why = (slot) => (WHY.get(slot.whyKey) ?? slot.whyKey).replace('{name}', nameOf(slot.reasonRef));
const count = (id, from, to, test) => {
    let n = 0;
    for (let d = from; d <= to; d++) n += (history[id]?.[d] ?? []).filter(test).length;
    return n;
};
const reasonIs = (r) => (s) => s.reason === r;
const drink = (s) => s.activity === 'drink_alone';
const train = (s) => s.activity === 'solo_training';
const home = (s) => s.locationId === 'home_lord_mansion';
const pulledBy = (who) => (s) => s.reason === 'friend.pull' && s.reasonRef === who;
// 重複率：相鄰兩天同時段同地點同活動的格數（不含任務、出征等固定格）
const repeatRate = (id) => {
    let same = 0, total = 0;
    for (let d = 2; d <= DAYS; d++) {
        for (const s of history[id]?.[d] ?? []) {
            const prev = history[id]?.[d - 1]?.find((x) => x.period === s.period);
            if (!prev || s.reason.startsWith('fixed.') || prev.reason.startsWith('fixed.')) continue;
            total += 1;
            if (prev.activity === s.activity && prev.locationId === s.locationId) same += 1;
        }
    }
    return total ? Math.round((same / total) * 100) : 0;
};
const summary = [
    `連續兩天相同格數：${MAIN.map((id) => `${nameOf(id)}${repeatRate(id)}%`).join('、')}。`,
    `第5天 呂布、廖化敗仗：之後6天「敗仗後心裡悶」呂布${count('lu-bu', 5, 10, reasonIs('event.defeat'))}格、廖化${count('liao-hua', 5, 9, reasonIs('event.defeat'))}格（之前0格）。`,
    `第10天 張飛戰死：關羽對呂布結下不可化解的深仇；獨自練功 前9天${count('guan-yu', 1, 9, train)}次 → 第10～18天${count('guan-yu', 10, 18, train)}次。`,
    `第10天起 廖化失去好友：喪友相關的格共${count('liao-hua', 10, 30, (s) => s.reason.startsWith('mourn.') || s.reason === 'event.kinDeath')}格；張飛拉他出門 前9天${count('liao-hua', 1, 9, pulledBy('zhang-fei'))}次，之後不再發生。`,
    `第12天 貂蟬交到大喬：被大喬拉去 之前${count('diao-chan', 1, 11, pulledBy('da-qiao'))}次 → 之後${count('diao-chan', 12, 30, pulledBy('da-qiao'))}次。`,
    `第14天 遺腹子出生：只在家或跟著夏侯氏，不喝酒、不出征、不打工；繼承的仇為 ${P.readLifeProfile(state, BABY)?.relations[0]?.strength ?? 0}。`,
    `第18天 呂布與貂蟬結親：回家的格數 呂布 前17天${count('lu-bu', 1, 17, home)} → 後13天${count('lu-bu', 18, 30, home)}；貂蟬 ${count('diao-chan', 1, 17, home)} → ${count('diao-chan', 18, 30, home)}。`,
    `第22天 主公常派廖化練兵：「主公常派他練兵」共${count('liao-hua', 22, 30, reasonIs('player'))}格。`,
    `喝悶酒格數（全月）：呂布${count('lu-bu', 1, 30, drink)}、關羽${count('guan-yu', 1, 30, drink)}、廖化${count('liao-hua', 1, 30, drink)}、貂蟬${count('diao-chan', 1, 30, drink)}。`,
    `被好友拉去不熟的事而改變傾向：${nudgeLog.length ? MAIN.map((id) => [id, nudgeLog.filter((n) => n.id === id).length]).filter(([, n]) => n > 0).map(([id, n]) => `${nameOf(id)} +${n}`).join('、') : '本月沒有'}。`,
];

const lines = ['# 武將 30 天作息示範（春季，公式版；劇情為示範假設）', ...summary.map((s) => `- ${s}`), '', '## 大事時間線', ...story.map(([d, t]) => `- 第${d}天 ${t}`)];
for (const id of MAIN) {
    lines.push('', `## ${nameOf(id)}`, '', '| 第幾天 | 時段 | 在哪裡 | 做什麼 | 為什麼 |', '|---|---|---|---|---|');
    for (let d = 1; d <= DAYS; d++) {
        for (const s of history[id]?.[d] ?? []) {
            const act = `${ACT[s.activity] ?? s.activity}${s.companionId ? `（同${nameOf(s.companionId)}）` : ''}`;
            lines.push(`| ${d} | ${PERIOD[s.period]} | ${PLACE[s.locationId] ?? s.locationId} | ${act} | ${why(s)} |`);
        }
    }
}
const out = process.argv[2];
if (!out) {
    console.log(lines.join('\n'));
} else {
    fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
    console.log(summary.join('\n'));
}
