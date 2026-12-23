/**
 * 武將互動反應規則表生成與驗證腳本
 * 涵蓋 17 種動作 × 多結果 × 4 種個性類型（豪勇直率 / 儒雅沉穩 / 機智幽默 / 傲嬌浮誇）
 * 嚴格規則：只輸出代號與數字表，不寫台詞句子，不用現代詞。
 * 執行方式：node tools_node/gen-hero-reaction-rules.js
 */

const fs = require('fs');
const path = require('path');

const PERSONAS = [
  { id: 'P_BOLD', name: '豪勇直率' },
  { id: 'P_CALM', name: '儒雅沉穩' },
  { id: 'P_WITTY', name: '機智幽默' },
  { id: 'P_PROUD', name: '傲嬌浮誇' },
];

// 格式：[emotionTag, intensity(1..5), durationSeasons, channels]
// channels 代號：L=寫信, D=台詞, B=行為
const ACTIONS = [
  {
    id: 'ACT_BATTLE', name: '出征', outcomes: [
      { id: 'OUT_WIN', name: '大勝', r: [['EMO_THRILL', 5, 2, 'L/D/B'], ['EMO_GRATEFUL', 4, 2, 'L/D'], ['EMO_PLEASED', 4, 1, 'L/D'], ['EMO_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_LOSE', name: '失利', r: [['EMO_FRUSTRATED', 5, 2, 'L/D/B'], ['EMO_REFLECT', 4, 2, 'L/D'], ['EMO_IRONIC', 3, 1, 'L/D'], ['EMO_DEFIANT', 4, 2, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_DUEL', name: '單挑', outcomes: [
      { id: 'OUT_WIN', name: '勝出', r: [['EMO_THRILL', 5, 2, 'L/D/B'], ['EMO_CALM_JOY', 3, 1, 'D'], ['EMO_SMUG', 4, 1, 'L/D'], ['EMO_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_LOSE', name: '落敗', r: [['EMO_STUBBORN', 5, 2, 'D/B'], ['EMO_REFLECT', 3, 1, 'L/D'], ['EMO_AWKWARD', 3, 1, 'D'], ['EMO_INJURED_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_DRAW', name: '平手', r: [['EMO_RESPECT', 4, 1, 'D/B'], ['EMO_RESPECT', 4, 1, 'L/D'], ['EMO_AMUSED', 3, 1, 'D'], ['EMO_RIVALRY', 4, 2, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_QUEST', name: '任務', outcomes: [
      { id: 'OUT_OK', name: '完成', r: [['EMO_PLEASED', 3, 1, 'L/D'], ['EMO_DUTIFUL', 3, 1, 'L/D'], ['EMO_SMUG', 3, 1, 'L/D'], ['EMO_PRIDE', 4, 1, 'L/D']] },
      { id: 'OUT_FAIL', name: '失敗', r: [['EMO_GUILTY', 4, 2, 'L/D/B'], ['EMO_GUILTY', 4, 2, 'L/D'], ['EMO_AWKWARD', 3, 1, 'L/D'], ['EMO_DEFIANT', 4, 2, 'L/D']] },
    ],
  },
  {
    id: 'ACT_PROMOTE', name: '升官', outcomes: [
      { id: 'OUT_OK', name: '擢升', r: [['EMO_LOYAL_JOY', 5, 3, 'L/D/B'], ['EMO_HUMBLE_JOY', 5, 3, 'L/D/B'], ['EMO_THRILL', 4, 2, 'L/D'], ['EMO_PRIDE', 5, 3, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_IGNORE', name: '被略過', outcomes: [
      { id: 'OUT_SHORT', name: '短期未派', r: [['EMO_IMPATIENT', 2, 1, 'D/B'], ['EMO_CALM_WAIT', 1, 1, 'D'], ['EMO_CURIOUS', 2, 1, 'D'], ['EMO_SULK', 3, 1, 'D/B']] },
      { id: 'OUT_LONG', name: '連兩季冷落', r: [['EMO_NEGLECTED', 4, 2, 'L/D/B'], ['EMO_PENSIVE', 3, 2, 'L/D'], ['EMO_IRONIC', 3, 2, 'L/D'], ['EMO_INJURED_PRIDE', 5, 3, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_PRAISE', name: '稱讚', outcomes: [
      { id: 'OUT_OK', name: '嘉許', r: [['EMO_THRILL', 4, 1, 'D/B'], ['EMO_GRATEFUL', 4, 2, 'L/D'], ['EMO_PLEASED', 4, 1, 'D'], ['EMO_SHY_PRIDE', 5, 2, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_SCOLD', name: '責罵', outcomes: [
      { id: 'OUT_LIGHT', name: '輕責', r: [['EMO_AWKWARD', 3, 1, 'D'], ['EMO_REFLECT', 3, 1, 'L/D'], ['EMO_IRONIC', 2, 1, 'D'], ['EMO_SULK', 4, 1, 'D/B']] },
      { id: 'OUT_HEAVY', name: '重責', r: [['EMO_FRUSTRATED', 5, 2, 'L/D/B'], ['EMO_GUILTY', 4, 2, 'L/D'], ['EMO_GUARDED', 4, 2, 'L/D'], ['EMO_ANGER', 5, 3, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_GIFT', name: '送禮', outcomes: [
      { id: 'OUT_LIKE', name: '投其所好', r: [['EMO_GRATEFUL', 5, 2, 'L/D/B'], ['EMO_GRATEFUL', 5, 2, 'L/D'], ['EMO_DELIGHT', 5, 2, 'L/D'], ['EMO_SHY_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_NORMAL', name: '尋常', r: [['EMO_PLEASED', 2, 1, 'D'], ['EMO_POLITE', 2, 1, 'D'], ['EMO_PLEASED', 2, 1, 'D'], ['EMO_NEUTRAL', 2, 1, 'D']] },
      { id: 'OUT_DISLIKE', name: '不合所好', r: [['EMO_CONFUSED', 2, 1, 'D'], ['EMO_POLITE_DECLINE', 2, 1, 'D'], ['EMO_AMUSED', 2, 1, 'D'], ['EMO_DISDAIN', 3, 1, 'D/B']] },
    ],
  },
  {
    id: 'ACT_EQUIP', name: '裝備', outcomes: [
      { id: 'OUT_UPGRADE', name: '換上良裝', r: [['EMO_THRILL', 4, 2, 'D/B'], ['EMO_APPRECIATE', 3, 2, 'L/D'], ['EMO_PLEASED', 4, 1, 'D'], ['EMO_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_REMOVE', name: '卸除裝備', r: [['EMO_CONFUSED', 2, 1, 'D'], ['EMO_CALM_WAIT', 1, 0, 'D'], ['EMO_IRONIC', 2, 1, 'D'], ['EMO_SULK', 3, 1, 'D']] },
    ],
  },
  {
    id: 'ACT_PAY', name: '發薪', outcomes: [
      { id: 'OUT_FULL', name: '足額發放', r: [['EMO_SATISFIED', 3, 1, 'L/D'], ['EMO_DUTIFUL', 3, 1, 'L/D'], ['EMO_GRUMBLE_LIGHT', 2, 1, 'L/D'], ['EMO_SULK_LIGHT', 2, 1, 'L/D']] },
    ],
  },
  {
    id: 'ACT_UNPAID', name: '欠薪', outcomes: [
      { id: 'OUT_DELAY', name: '府庫不足延發', r: [['EMO_GRUMBLE', 4, 2, 'L/D/B'], ['EMO_WORRIED', 3, 2, 'L/D'], ['EMO_IRONIC', 4, 2, 'L/D'], ['EMO_ANGER', 5, 3, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_SKILL_TRAIN', name: '練技能', outcomes: [
      { id: 'OUT_NORMAL', name: '日常練習', r: [['EMO_ENERGETIC', 3, 1, 'L/D/B'], ['EMO_STEADY', 3, 1, 'L/D'], ['EMO_PLEASED', 3, 1, 'L/D'], ['EMO_SHY_PRIDE', 2, 1, 'L/D']] },
      { id: 'OUT_LEVELUP', name: '技藝突破', r: [['EMO_THRILL', 5, 2, 'L/D/B'], ['EMO_CALM_JOY', 4, 2, 'L/D'], ['EMO_SMUG', 4, 2, 'L/D'], ['EMO_PRIDE', 5, 2, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_PARTTIME', name: '打工', outcomes: [
      { id: 'OUT_GREAT', name: '表現優異', r: [['EMO_THRILL', 4, 1, 'L/D/B'], ['EMO_SATISFIED', 4, 1, 'L/D'], ['EMO_SMUG', 5, 1, 'L/D'], ['EMO_PRIDE', 4, 1, 'L/D']] },
      { id: 'OUT_NORMAL', name: '表現尋常', r: [['EMO_SATISFIED', 2, 0, 'D'], ['EMO_STEADY', 2, 0, 'D'], ['EMO_NEUTRAL', 2, 0, 'D'], ['EMO_NEUTRAL', 2, 0, 'D']] },
      { id: 'OUT_FAIL', name: '辦事失手', r: [['EMO_GUILTY', 4, 1, 'L/D'], ['EMO_GUILTY', 3, 1, 'L/D'], ['EMO_AWKWARD', 4, 1, 'L/D'], ['EMO_DEFIANT', 4, 1, 'L/D']] },
    ],
  },
  {
    id: 'ACT_PATROL', name: '出巡', outcomes: [
      { id: 'OUT_OK', name: '平安歸來', r: [['EMO_ENERGETIC', 3, 1, 'L/D'], ['EMO_STEADY', 3, 1, 'L/D'], ['EMO_AMUSED', 4, 1, 'L/D'], ['EMO_PRIDE', 3, 1, 'L/D']] },
      { id: 'OUT_INCIDENT', name: '遇突發變故', r: [['EMO_THRILL', 4, 2, 'L/D/B'], ['EMO_ALERT', 4, 2, 'L/D'], ['EMO_CURIOUS', 4, 1, 'L/D'], ['EMO_DEFIANT', 4, 2, 'L/D']] },
    ],
  },
  {
    id: 'ACT_ACADEMY', name: '學府', outcomes: [
      { id: 'OUT_CLASS', name: '授課／聽講', r: [['EMO_RESTLESS', 2, 1, 'L/D'], ['EMO_STEADY', 3, 1, 'L/D'], ['EMO_AMUSED', 3, 1, 'L/D'], ['EMO_SULK_LIGHT', 2, 1, 'L/D']] },
      { id: 'OUT_GRAD_HIGH', name: '指導結業佳績', r: [['EMO_THRILL', 5, 2, 'L/D/B'], ['EMO_CALM_JOY', 5, 2, 'L/D/B'], ['EMO_SMUG', 4, 2, 'L/D'], ['EMO_PRIDE', 5, 2, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_DRAG_DROP', name: '抓放', outcomes: [
      { id: 'OUT_LIKE_LOC', name: '置於所好之處', r: [['EMO_AMUSED', 3, 0, 'D/B'], ['EMO_CALM_JOY', 3, 0, 'D/B'], ['EMO_AMUSED', 4, 0, 'L/D/B'], ['EMO_SHY_PRIDE', 3, 0, 'D/B']] },
      { id: 'OUT_HATE_LOC', name: '置於所惡之處', r: [['EMO_SULK', 4, 1, 'L/D/B'], ['EMO_AWKWARD', 3, 1, 'D/B'], ['EMO_IRONIC', 3, 1, 'L/D/B'], ['EMO_ANGER', 4, 1, 'L/D/B']] },
    ],
  },
  {
    id: 'ACT_COMFORT', name: '哄他', outcomes: [
      { id: 'OUT_CALMED', name: '安撫見效', r: [['EMO_GRATEFUL', 4, 1, 'D/B'], ['EMO_CALM_JOY', 4, 1, 'D/B'], ['EMO_AMUSED', 4, 1, 'D'], ['EMO_SHY_PRIDE', 5, 2, 'L/D/B']] },
      { id: 'OUT_OVERDONE', name: '過於敷衍', r: [['EMO_IMPATIENT', 2, 0, 'D'], ['EMO_POLITE_DECLINE', 2, 0, 'D'], ['EMO_IRONIC', 3, 0, 'D'], ['EMO_SULK', 3, 1, 'D/B']] },
    ],
  },
];

// 驗證：必須完整 17 種動作、每列 4 個性、強度 1..5
if (ACTIONS.length !== 17) throw new Error(`Expected 17 actions, got ${ACTIONS.length}`);
let cellCount = 0;
const jsonRules = [];
let mdRows = '';

for (const act of ACTIONS) {
  for (const out of act.outcomes) {
    if (out.r.length !== 4) throw new Error(`${act.id}/${out.id} missing personas`);
    const cells = out.r.map(([emo, intensity, seasons, channels], i) => {
      if (intensity < 1 || intensity > 5) throw new Error(`Bad intensity: ${act.id}/${out.id}`);
      cellCount++;
      jsonRules.push({
        actionId: act.id,
        actionName: act.name,
        outcomeId: out.id,
        outcomeName: out.name,
        personaId: PERSONAS[i].id,
        personaName: PERSONAS[i].name,
        emotionTag: emo,
        intensity,
        durationSeasons: seasons,
        channels: channels.split('/'),
      });
      return `\`${emo}\` / **${intensity}** / ${seasons}季 / ${channels}`;
    });
    mdRows += `| \`${act.id}\` (${act.name}) | \`${out.id}\` (${out.name}) | ${cells.join(' | ')} |\n`;
  }
}

const jsonOutPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-interaction-reaction-rules.json');
fs.mkdirSync(path.dirname(jsonOutPath), { recursive: true });
fs.writeFileSync(jsonOutPath, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  channelCodes: { L: '寫信', D: '台詞', B: '行為' },
  personas: PERSONAS,
  counts: { actions: ACTIONS.length, totalCells: cellCount },
  rules: jsonRules,
}, null, 2) + '\n', 'utf8');

const mdContent = `# 武將互動反應規則表（代號與數字版）

> **對照規格**：\`生活圈武將個性表40位_J項.md\`（\`doc_spec_1710\`）、\`武將好感度與台詞觸發表_O項.md\`（\`doc_spec_1719\`）、\`三國模擬市民事件庫_大小事與武將來信.md\`（\`doc_spec_1749\` §三）
> **配套資料 JSON**：\`docs/遊戲規格文件/系統規格書/data/hero-interaction-reaction-rules.json\`（由 \`tools_node/gen-hero-reaction-rules.js\` 生成驗證）
> **規則聲明**：本表**僅提供代號與數字規格，不寫任何台詞句子，不使用現代詞**；不新增存檔欄位。

---

## 一、欄位與代號說明

- **個性類型（4 類，對齊 \`doc_spec_1749\` §三）**：
  - \`P_BOLD\`：豪勇直率（如張飛、典韋、許褚、馬超、甘寧）
  - \`P_CALM\`：儒雅沉穩（如諸葛亮、趙雲、荀彧、陸遜、周瑜）
  - \`P_WITTY\`：機智幽默（如曹操、郭嘉、龐統、法正、賈詡）
  - \`P_PROUD\`：傲嬌浮誇（如關羽、呂布、袁紹、袁術、魏延）
- **單元格格式**：\`情緒標籤 / 強度(1～5) / 影響季數 / 適用通路\`
- **通路代號**：\`L\`＝寫信、\`D\`＝台詞、\`B\`＝行為（可複選，以 \`/\` 分隔）
- **規模**：完整涵蓋 **17 種動作**（${ACTIONS.map((a) => a.name).join('、')}），共 **${cellCount}** 個反應單元格。

---

## 二、動作 × 結果 × 個性類型 反應總表

| 動作代號 | 結果代號 | 豪勇直率 (\`P_BOLD\`) | 儒雅沉穩 (\`P_CALM\`) | 機智幽默 (\`P_WITTY\`) | 傲嬌浮誇 (\`P_PROUD\`) |
|---|---|---|---|---|---|
${mdRows.trimEnd()}

---

## 三、情緒標籤代號對照表（供產生器與行為樹索引）

| 情緒標籤 | 意義 | 情緒標籤 | 意義 |
|---|---|---|---|
| \`EMO_THRILL\` | 振奮昂揚 | \`EMO_FRUSTRATED\` | 懊惱不甘 |
| \`EMO_GRATEFUL\` | 感念厚恩 | \`EMO_REFLECT\` | 沉靜自省 |
| \`EMO_PLEASED\` | 欣喜愉悅 | \`EMO_IRONIC\` | 調侃自嘲 |
| \`EMO_PRIDE\` | 自負得意 | \`EMO_DEFIANT\` | 倔強不服 |
| \`EMO_SHY_PRIDE\` | 矜持受用 | \`EMO_INJURED_PRIDE\` | 顏面受損 |
| \`EMO_CALM_JOY\` | 恬淡欣然 | \`EMO_AWKWARD\` | 窘迫愧然 |
| \`EMO_SMUG\` | 得意自矜 | \`EMO_STUBBORN\` | 執意爭鋒 |
| \`EMO_LOYAL_JOY\` | 感恩效忠 | \`EMO_HUMBLE_JOY\` | 惶恐榮幸 |
| \`EMO_DUTIFUL\` | 盡責安份 | \`EMO_STEADY\` | 平穩如常 |
| \`EMO_GUILTY\` | 愧疚自責 | \`EMO_IMPATIENT\` | 焦躁催促 |
| \`EMO_CALM_WAIT\` | 靜待差遣 | \`EMO_NEGLECTED\` | 覺遭冷落 |
| \`EMO_PENSIVE\` | 若有所思 | \`EMO_SULK\` | 慍色鬧脾氣 |
| \`EMO_SULK_LIGHT\` | 略顯不滿 | \`EMO_ANGER\` | 怒色動氣 |
| \`EMO_GUARDED\` | 心生戒備 | \`EMO_DISDAIN\` | 輕慢不屑 |
| \`EMO_POLITE\` | 循禮致意 | \`EMO_POLITE_DECLINE\` | 婉言推辭 |
| \`EMO_CONFUSED\` | 疑惑不解 | \`EMO_CURIOUS\` | 好奇探究 |
| \`EMO_AMUSED\` | 忍俊不禁 | \`EMO_DELIGHT\` | 滿心歡喜 |
| \`EMO_APPRECIATE\` | 珍視賞識 | \`EMO_SATISFIED\` | 知足踏實 |
| \`EMO_GRUMBLE_LIGHT\` | 輕微牢騷 | \`EMO_GRUMBLE\` | 顯露怨言 |
| \`EMO_WORRIED\` | 憂心府庫 | \`EMO_ENERGETIC\` | 精神飽滿 |
| \`EMO_ALERT\` | 警覺戒備 | \`EMO_RESTLESS\` | 略感煩悶 |
| \`EMO_RESPECT\` | 敬服相惜 | \`EMO_RIVALRY\` | 爭勝之心 |
| \`EMO_NEUTRAL\` | 平淡無奇 | — | — |
`;

const mdOutPath = path.join('docs', '遊戲規格文件', '系統規格書', '武將互動反應規則表.md');
fs.writeFileSync(mdOutPath, mdContent, 'utf8');
console.log('OK:', mdOutPath, 'and', jsonOutPath, 'cells:', cellCount);
