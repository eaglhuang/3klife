/**
 * 《武將人際關係種子表》（前 40 筆，依 2026-12-23 總 PM 14:47/15:01 指示）
 * 嚴格校驗：
 * 1. 每筆 fromId / toId 必須真實存在於 assets/resources/data/generals.json
 * 2. 每筆附出處（citation）與標明正史（history）或演義（romance）
 * 3. 殺親之仇（父母/子女/配偶/結義被殺）fadeable = false（不能化解）；手足/宗族/好友 fadeable = true
 * 執行方式：node tools_node/gen-hero-relationship-seeds.js
 */

const fs = require('fs');
const path = require('path');

const gRaw = JSON.parse(fs.readFileSync('assets/resources/data/generals.json', 'utf8'));
const gList = Array.isArray(gRaw) ? gRaw : (gRaw.generals || Object.values(gRaw));
const VALID_IDS = new Map();
for (const g of gList) {
  if (g && g.id) VALID_IDS.set(g.id, g.name || g.id);
}

// [id, fromId, toId, type, intensity, reasonCode, source, citation, fadeable, note]
const SEEDS = [
  // === 一、結義（oath_brother）===
  ['REL_01', 'liu-bei', 'guan-yu', '結義', 95, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回（正史《三國志・關羽傳》記寢則同床恩若兄弟）', false, '劉備對關羽'],
  ['REL_02', 'guan-yu', 'liu-bei', '結義', 100, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・蜀書・關羽傳》', false, '關羽對劉備'],
  ['REL_03', 'liu-bei', 'zhang-fei', '結義', 95, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・蜀書・張飛傳》', false, '劉備對張飛'],
  ['REL_04', 'zhang-fei', 'liu-bei', '結義', 100, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・蜀書・張飛傳》', false, '張飛對劉備'],
  ['REL_05', 'guan-yu', 'zhang-fei', '結義', 92, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・蜀書・張飛傳》（羽年長數歲，飛兄事之）', false, '關羽對張飛'],
  ['REL_06', 'zhang-fei', 'guan-yu', '結義', 96, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・蜀書・張飛傳》', false, '張飛對關羽'],
  ['REL_07', 'sun-ce', 'zhou-yu', '結義', 95, 'TOTAL_FRIEND_SWORN', '正史', '《三國志・吳書・周瑜傳》（升堂拜母有無通共）', false, '孫策對周瑜總角之好'],
  ['REL_08', 'zhou-yu', 'sun-ce', '結義', 95, 'TOTAL_FRIEND_SWORN', '正史', '《三國志・吳書・周瑜傳》', false, '周瑜對孫策'],

  // === 二、血緣（kin）===
  ['REL_09', 'guan-yu', 'guan-yin-ping', '血緣', 95, 'FATHER_DAUGHTER', '正史', '《三國志・蜀書・關羽傳》（注引孫權遣使求婚，關羽辱罵不許）', false, '關羽對其女'],
  ['REL_10', 'guan-yin-ping', 'guan-yu', '血緣', 95, 'FATHER_DAUGHTER', '正史', '《三國志・蜀書・關羽傳》', false, '關銀屏對父'],
  ['REL_11', 'ma-teng', 'ma-chao', '血緣', 90, 'FATHER_SON', '正史', '《三國志・蜀書・馬超傳》', false, '馬騰對馬超'],
  ['REL_12', 'ma-chao', 'ma-teng', '血緣', 95, 'FATHER_SON', '正史', '《三國志・蜀書・馬超傳》', false, '馬超對父馬騰'],
  ['REL_13', 'cao-cao', 'cao-pi', '血緣', 75, 'FATHER_SON', '正史', '《三國志・魏書・文帝紀》', false, '曹操對長子曹丕'],
  ['REL_14', 'cao-cao', 'cao-zhi', '血緣', 72, 'FATHER_SON', '正史', '《三國志・魏書・陳思王植傳》', false, '曹操對曹植'],
  ['REL_15', 'cao-pi', 'cao-zhi', '血緣', -40, 'BROTHER_RIVALRY', '正史', '《三國志・魏書・陳思王植傳》（爭立太子猜忌）', true, '手足嫌隙，可隨時間/劇情緩和'],
  ['REL_16', 'cao-zhi', 'cao-pi', '血緣', -25, 'BROTHER_RIVALRY', '正史', '《三國志・魏書・陳思王植傳》', true, '曹植對兄曹丕'],
  ['REL_17', 'sun-ce', 'sun-quan', '血緣', 90, 'BROTHER_TRUST', '正史', '《三國志・吳書・孫破虜討逆傳》（臨終託付江東）', false, '孫策對弟孫權'],
  ['REL_18', 'sun-quan', 'sun-shang-xiang', '血緣', 80, 'BROTHER_SISTER', '正史', '《三國志・吳書・吳主傳》', false, '孫權對妹孫尚香'],
  ['REL_19', 'yuan-shao', 'yuan-shu', '血緣', -55, 'CLAN_BROTHER_FEUD', '正史', '《三國志・魏書・袁紹傳》《袁術傳》（堂兄弟相爭）', true, '宗族反目，會隨時間微淡'],
  ['REL_20', 'yuan-shu', 'yuan-shao', '血緣', -65, 'CLAN_BROTHER_FEUD', '正史', '《三國志・魏書・袁術傳》', true, '袁術對袁紹'],
  ['REL_21', 'xiahou-dun', 'xiahou-yuan', '血緣', 90, 'CLAN_BROTHERS', '正史', '《三國志・魏書・夏侯惇傳》《夏侯淵傳》', false, '堂兄弟同心'],

  // === 三、結親（spouse）===
  ['REL_22', 'zhou-yu', 'xiao-qiao', '結親', 92, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》', false, '周瑜對小喬'],
  ['REL_23', 'xiao-qiao', 'zhou-yu', '結親', 92, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》', false, '小喬對周瑜'],
  ['REL_24', 'sun-ce', 'da-qiao', '結親', 90, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》', false, '孫策對大喬'],
  ['REL_25', 'liu-bei', 'sun-shang-xiang', '結親', 45, 'POLITICAL_MARRIAGE', '正史', '《三國志・蜀書・法正傳》（政治聯姻彼此存戒）', true, '雙向政治聯姻'],
  ['REL_26', 'meng-huo', 'zhu-rong', '結親', 88, 'MARRIAGE', '演義', '《三國演義》第90回（南中夫妻同心）', false, '孟獲對祝融'],

  // === 四、師徒（mentor）===
  ['REL_27', 'zhuge-liang', 'jiang-wei', '師徒', 92, 'MENTOR_DISCIPLE', '正史', '《三國志・蜀書・姜維傳》（諸葛亮獎掖提拔）', false, '諸葛亮對姜維'],
  ['REL_28', 'jiang-wei', 'zhuge-liang', '師徒', 98, 'MENTOR_DISCIPLE', '正史', '《三國志・蜀書・姜維傳》（承其遺志北伐）', false, '姜維對師父'],
  ['REL_29', 'lu-su', 'lu-meng', '師徒', 82, 'MENTOR_FRIEND', '正史', '《三國志・吳書・呂蒙傳》（士別三日結拜拜母）', false, '亦師亦友'],
  ['REL_30', 'lu-meng', 'lu-su', '師徒', 90, 'MENTOR_FRIEND', '正史', '《三國志・吳書・呂蒙傳》', false, '呂蒙敬重魯肅'],

  // === 五、殺親深仇與重仇（feud：父母/子女/配偶/結義被殺＝不可化解 fadeable=false）===
  ['REL_31', 'ma-chao', 'cao-cao', '仇', -100, 'FATHER_KILLED_FEUD', '正史', '《三國志・蜀書・馬超傳》（馬騰及宗族被曹操誅殺）', false, '殺父之仇，不可化解'],
  ['REL_32', 'liu-bei', 'sun-quan', '仇', -100, 'SWORN_BROTHER_KILLED', '正史', '《三國志・蜀書・先主傳》（孫權襲殺關羽，劉備伐吳）', false, '結義二弟被殺，不可化解'],
  ['REL_33', 'zhang-fei', 'sun-quan', '仇', -100, 'SWORN_BROTHER_KILLED', '正史', '《三國志・蜀書・張飛傳》（關羽遇害后張飛欲伐吳）', false, '結義二哥被殺，不可化解'],
  ['REL_34', 'guan-yin-ping', 'lu-meng', '仇', -100, 'FATHER_KILLED_FEUD', '正史', '《三國志・吳書・呂蒙傳》（呂蒙白衣渡江擒殺關羽）', false, '殺父之仇，不可化解'],
  ['REL_35', 'guan-yin-ping', 'sun-quan', '仇', -90, 'FATHER_KILLED_FEUD', '正史', '《三國志・吳書・吳主傳》（孫權下令斬關羽）', false, '殺父主謀，不可化解'],
  ['REL_36', 'lu-bu', 'dong-zhuo', '仇', -85, 'TURN_AGAINST_MASTER', '正史', '《三國志・魏書・呂布傳》（受王允策動誅董卓）', false, '名分反目成仇（註：王允不在 generals.json 另列）'],
  ['REL_37', 'huang-zhong', 'xiahou-yuan', '仇', -45, 'BATTLE_RIVAL', '正史', '《三國志・蜀書・黃忠傳》（定軍山斬夏侯淵）', true, '兩軍陣前之戰敵意，非殺親深仇'],
  ['REL_38', 'guan-yu', 'pang-de', '仇', -60, 'BATTLE_RIVAL', '正史', '《三國志・魏書・龐德傳》（樊城襄陽對決）', true, '各為其主敵對，可隨劇情化開'],

  // === 六、重恩（grace）===
  ['REL_39', 'guan-yu', 'cao-cao', '恩', 70, 'GRACE_SPARRED_AND_GIFT', '正史', '《三國志・蜀書・關羽傳》（禮遇封賞，解白馬圍報恩而去）', false, '知遇之恩，私情難忘'],
  ['REL_40', 'zhao-yun', 'liu-bei', '恩', 96, 'LOYALTY_AND_TRUST', '正史', '《三國志・蜀書・趙雲傳》（終身追隨、當陽救主）', false, '君臣知遇重恩'],
];

if (SEEDS.length !== 40) throw new Error(`Expected 40 seeds, got ${SEEDS.length}`);

const jsonSeeds = SEEDS.map(([id, fromId, toId, type, intensity, reasonCode, source, citation, fadeable, note]) => {
  if (!VALID_IDS.has(fromId)) throw new Error(`INVALID fromId (not in generals.json): ${fromId}`);
  if (!VALID_IDS.has(toId)) throw new Error(`INVALID toId (not in generals.json): ${toId}`);
  return {
    id,
    fromId,
    fromName: VALID_IDS.get(fromId),
    toId,
    toName: VALID_IDS.get(toId),
    type,
    intensity,
    reasonCode,
    source,
    citation,
    fadeable,
    note,
  };
});

const missingNote = [
  { name: '蔡文姬', reason: '不在目前 assets/resources/data/generals.json（274位）之中，暫不自創ID' },
  { name: '王允', reason: '不在目前 generals.json 之中（連環計相關），暫不自創ID' },
  { name: '黃祖', reason: '不在目前 generals.json 之中（孫堅／凌統之仇相關），暫不自創ID' },
];

const jsonOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-relationship-seeds-v1.json');
fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
fs.writeFileSync(jsonOut, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  counts: { total: jsonSeeds.length },
  missingOfficialIds: missingNote,
  seeds: jsonSeeds,
}, null, 2) + '\n', 'utf8');

let rows = '';
for (const s of jsonSeeds) {
  rows += `| \`${s.id}\` | ${s.fromName} (\`${s.fromId}\`) → ${s.toName} (\`${s.toId}\`) | ${s.type} | **${s.intensity}** | \`${s.reasonCode}\` | ${s.source} | ${s.citation} | ${s.fadeable ? '會淡/可解' : '**不可化解**'} |\n`;
}

const mdOut = path.join('docs', '遊戲規格文件', '系統規格書', '武將人際關係種子表.md');
const mdContent = `# 武將人際關係種子表（前 40 筆，依 12/23 Profile 裁定）

> **對照規格**：\`武將人生檔案（Profile）設計\`（總 PM 2026-12-23 14:47/15:01 裁定）、\`武將互動反應規則表.md\`（\`doc_spec_1750\`）、\`武將一日作息表.md\`（\`doc_spec_1751\`）
> **ID 來源驗證**：所有 \`fromId\` / \`toId\` 均由 \`tools_node/gen-hero-relationship-seeds.js\` 嚴格校驗，**100% 來自 \`assets/resources/data/generals.json\`（274 位武將）**，絕不自創代號。
> **配套 JSON**：\`docs/遊戲規格文件/系統規格書/data/hero-relationship-seeds-v1.json\`
> **已裁定規則（12/23）**：
> - **存檔欄位**：同意新增 \`lifeProfile\`（可有可無，\`SAVE_VERSION\` 不變）。
> - **殺親之仇**：**父母、子女、配偶、結義被殺之深仇不能化解**（\`fadeable: false\`）；手足、宗族、好友的仇會淡（\`fadeable: true\`）。
> - **仇人同在旗下**：可能拒絕同隊。
> - **玩家可見度**：越熟看得越多。

---

## 一、前 40 筆關係種子總表（附正史／演義標記與出處）

| 編號 | 方向（正式 ID） | 種類 | 強度 | 原因代號 | 依據 | 具體出處 | 可否化解 |
|---|---|---|---:|---|---|---|---|
${rows.trimEnd()}

---

## 二、暫缺正式 ID 之相關人物（待補入 \`generals.json\`，不自創 ID）

| 人物 | 關聯事件 | 說明 |
|---|---|---|
| 蔡文姬 | 曹植／貂蟬文藝互動 | 目前不在 \`assets/resources/data/generals.json\`（274 位）之中 |
| 王允 | 呂布誅董卓（連環計） | 目前不在 \`generals.json\` 之中 |
| 黃祖 | 孫策／凌統相關恩仇 | 目前不在 \`generals.json\` 之中 |
`;

fs.writeFileSync(mdOut, mdContent, 'utf8');
console.log('OK:', mdOut, 'and', jsonOut, 'seeds:', jsonSeeds.length);
