/**
 * 城市第一層 Q 頭小人互動 — 非市集區四大分區（culture / craft / military / trade_civic）
 * 相遇對話 60 組（好友 15 / 宿敵 15 / 同僚 15 / 陌生 15）
 * 嚴格驗證：每句 <= 15 字、宿敵標註 canMediate: true, affinityDelta: 0
 * 執行方式：node tools_node/gen-city-layer1-other-zones-json.js
 */

const fs = require('fs');
const path = require('path');

const encounters = {
  friend: [
    // culture (書肆/學府)
    { id: 'ENC_OF01', a: '諸葛亮', b: '姜維', zone: 'culture', lineA: '伯約，這卷兵書還合意嗎？', lineB: '軍師親選，維必熟讀銘記！', emotion: 'heart' },
    { id: 'ENC_OF02', a: '魯肅', b: '呂蒙', zone: 'culture', lineA: '子明近來學問突飛猛進啊！', lineB: '全賴兄長借書又陪我對讀。', emotion: 'star_eyes' },
    { id: 'ENC_OF03', a: '曹植', b: '蔡文姬', zone: 'culture', lineA: '這句韻腳總覺還差半分。', lineB: '不如換作「秋風起」，可好？', emotion: 'note' },
    { id: 'ENC_OF04', a: '陸遜', b: '周瑜', zone: 'culture', lineA: '都督當年批註真是一針見血。', lineB: '伯言看得仔細，未來交給你了。', emotion: 'heart' },
    // craft (鐵匠鋪/木工坊)
    { id: 'ENC_OF05', a: '許褚', b: '典韋', zone: 'craft', lineA: '典兄，新打的大戟真順手！', lineB: '俺的雙戟也不輸你，試試？', emotion: 'star_eyes' },
    { id: 'ENC_OF06', a: '張飛', b: '趙雲', zone: 'craft', lineA: '子龍，幫俺看看矛尖歪沒？', lineB: '筆直得很，三哥保養有加。', emotion: 'note' },
    { id: 'ENC_OF07', a: '黃忠', b: '黃蓋', zone: 'craft', lineA: '老兄，這批木料做弓身挺好。', lineB: '哈哈，做盾牌也一樣結實！', emotion: 'note' },
    { id: 'ENC_OF08', a: '張遼', b: '夏侯惇', zone: 'craft', lineA: '這批護肩甲比上回輕了不少。', lineB: '軍工坊手藝越來越好啦。', emotion: 'star_eyes' },
    // military (校場)
    { id: 'ENC_OF09', a: '劉備', b: '關羽', zone: 'military', lineA: '二弟，操練辛苦記得喝溫水。', lineB: '大哥放心，關某不覺得累。', emotion: 'heart' },
    { id: 'ENC_OF10', a: '孫策', b: '太史慈', zone: 'military', lineA: '子義，再比五十合如何？', lineB: '求之不得，正好熱身呢！', emotion: 'star_eyes' },
    { id: 'ENC_OF11', a: '馬超', b: '趙雲', zone: 'military', lineA: '子龍槍法真是越看越俐落。', lineB: '孟起過獎，彼此多切磋。', emotion: 'note' },
    { id: 'ENC_OF12', a: '關銀屏', b: '趙雲', zone: 'military', lineA: '趙叔叔，這招回馬槍對嗎？', lineB: '架勢十足！再沉肩半寸更穩。', emotion: 'heart' },
    // trade_civic (渡口/醫館/祠堂)
    { id: 'ENC_OF13', a: '劉備', b: '魯肅', zone: 'trade_civic', lineA: '子敬，渡口糧船準時到了。', lineB: '玄德兄放心，皆已點收完畢。', emotion: 'coin' },
    { id: 'ENC_OF14', a: '關羽', b: '華佗', zone: 'trade_civic', lineA: '多虧神醫，這臂膀俐落多了。', lineB: '將軍配合養傷，醫者省心。', emotion: 'heart' },
    { id: 'ENC_OF15', a: '貂蟬', b: '小喬', zone: 'trade_civic', lineA: '祠堂祈願的香火真溫暖。', lineB: '願咱們大家都平平安安！', emotion: 'heart' },
  ],
  rival: [
    // culture
    { id: 'ENC_OR01', a: '諸葛亮', b: '司馬懿', zone: 'culture', lineA: '仲達來書肆找防寒養生書？', lineB: '孔明兄先顧好自己熬夜的眼。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR02', a: '諸葛亮', b: '周瑜', zone: 'culture', lineA: '學府辯論我讓都督先手。', lineB: '不必讓！輸贏憑真本事。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR03', a: '荀彧', b: '賈詡', zone: 'culture', lineA: '文和藏書總是偏門得很。', lineB: '能保平安的書便是好書。', emotion: 'sweat', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR04', a: '曹植', b: '魏延', zone: 'culture', lineA: '書肆要安靜，將軍腳步輕些。', lineB: '哼，文人規矩就是多！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    // craft
    { id: 'ENC_OR05', a: '關羽', b: '呂布', zone: 'craft', lineA: '鐵匠鋪只認好刀，不認大話。', lineB: '畫戟一揮，誰敢說第二？', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR06', a: '張飛', b: '許褚', zone: 'craft', lineA: '這把新錘俺先訂下的！', lineB: '俺手快一步，歸俺啦！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR07', a: '黃忠', b: '夏侯淵', zone: 'craft', lineA: '木工坊好弓，得老手才配。', lineB: '弓箭講快準，跟我最搭！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR08', a: '袁紹', b: '曹操', zone: 'craft', lineA: '甲冑不鑲金邊豈有威儀？', lineB: '能擋箭的鐵甲才叫好甲。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    // military
    { id: 'ENC_OR09', a: '馬超', b: '許褚', zone: 'military', lineA: '校場遇上，可別穿太少！', lineB: '脱不脱甲俺都照打不誤！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR10', a: '張遼', b: '甘寧', zone: 'military', lineA: '操練時別亂搖那破鈴鐺！', lineB: '怕干擾是你自己定力不夠！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR11', a: '趙雲', b: '張郃', zone: 'military', lineA: '陣型變化，我略佔一籌。', lineB: '再練三日，勝負尚未可知！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR12', a: '陸遜', b: '龐統', zone: 'military', lineA: '校場演練防火可得擺第一。', lineB: '哼，小輩倒是挺謹慎嘛。', emotion: 'sweat', canMediate: true, affinityDelta: 0 },
    // trade_civic
    { id: 'ENC_OR13', a: '曹操', b: '華佗', zone: 'trade_civic', lineA: '今日只來取茶，不准提針！', lineB: '丞相放心，小刀放內袋了。', emotion: 'sweat', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR14', a: '袁術', b: '袁紹', zone: 'trade_civic', lineA: '渡口頭等艙位歸我了！', lineB: '哼，四世三公讓給你坐！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_OR15', a: '呂蒙', b: '關羽', zone: 'trade_civic', lineA: '祠堂前我來討教幾句兵論。', lineB: '好，看你這兩日長進多少。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
  ],
  colleague: [
    // culture
    { id: 'ENC_OC01', a: '荀彧', b: '諸葛亮', zone: 'culture', lineA: '這份學府課綱條理真清晰。', lineB: '彼此借鏡，培育後進要緊。', emotion: 'note' },
    { id: 'ENC_OC02', a: '法正', b: '龐統', zone: 'culture', lineA: '教官評語我先批了一半。', lineB: '謝啦，剩下的我喝完茶補。', emotion: 'note' },
    { id: 'ENC_OC03', a: '陸遜', b: '魯肅', zone: 'culture', lineA: '今年學子底子比往年紮實。', lineB: '看來教官們都很盡心。', emotion: 'heart' },
    { id: 'ENC_OC04', a: '司馬懿', b: '郭嘉', zone: 'culture', lineA: '書肆新進的地理誌我放桌上了。', lineB: '謝仲達，省我一番翻找功夫。', emotion: 'note' },
    // craft
    { id: 'ENC_OC05', a: '夏侯惇', b: '典韋', zone: 'craft', lineA: '軍械庫這季新刀都點清了？', lineB: '全數在冊，一把沒少！', emotion: 'note' },
    { id: 'ENC_OC06', a: '黃蓋', b: '甘寧', zone: 'craft', lineA: '船槳裂了幾支，得找木工坊。', lineB: '我這就扛去換新的！', emotion: 'note' },
    { id: 'ENC_OC07', a: '張郃', b: '張遼', zone: 'craft', lineA: '這組盾牌的弧度很利防守。', lineB: '的確，陣列能更穩固些。', emotion: 'star_eyes' },
    { id: 'ENC_OC08', a: '魏延', b: '姜維', zone: 'craft', lineA: '快來幫忙把這架弩車推出去。', lineB: '來了！大家一起使勁。', emotion: 'note' },
    // military
    { id: 'ENC_OC09', a: '曹操', b: '夏侯淵', zone: 'military', lineA: '急行軍操練，士氣高昂嗎？', lineB: '回主公，個個精神抖擻！', emotion: 'star_eyes' },
    { id: 'ENC_OC10', a: '孫權', b: '太史慈', zone: 'military', lineA: '城防弓手輪班就託付給你了。', lineB: '末將定不負主公重託！', emotion: 'heart' },
    { id: 'ENC_OC11', a: '趙雲', b: '關羽', zone: 'military', lineA: '今日演武秩序井然。', lineB: '有子龍統籌，關某安心。', emotion: 'note' },
    { id: 'ENC_OC12', a: '黃忠', b: '關銀屏', zone: 'military', lineA: '丫頭箭術進步真快啊！', lineB: '多謝老將軍耐心指導！', emotion: 'heart' },
    // trade_civic
    { id: 'ENC_OC13', a: '魯肅', b: '孫權', zone: 'trade_civic', lineA: '渡口這季稅收比上季多一成。', lineB: '好，分批撥入府庫備用。', emotion: 'coin' },
    { id: 'ENC_OC14', a: '華佗', b: '劉備', zone: 'trade_civic', lineA: '醫館草藥足備，疫病無虞。', lineB: '百姓康安，全賴神醫辛勞。', emotion: 'heart' },
    { id: 'ENC_OC15', a: '荀彧', b: '袁紹', zone: 'trade_civic', lineA: '祠堂秋祭禮單已核對完畢。', lineB: '甚好，務必體面周全。', emotion: 'note' },
  ],
  stranger: [
    // culture
    { id: 'ENC_OS01', a: '張飛', b: '蔡文姬', zone: 'culture', lineA: '姑娘，這本是畫譜還是兵書？', lineB: '是琴譜喔，將軍要翻看看嗎？', emotion: 'question' },
    { id: 'ENC_OS02', a: '呂布', b: '陸遜', zone: 'culture', lineA: '這學府怎麼這麼安靜？', lineB: '學子正溫書，請稍放低聲音。', emotion: 'sweat' },
    { id: 'ENC_OS03', a: '典韋', b: '曹植', zone: 'culture', lineA: '公子，你唸的詩聽不懂但好聽。', lineB: '哈哈，將軍賞耳便是榮幸！', emotion: 'note' },
    { id: 'ENC_OS04', a: '許褚', b: '司馬懿', zone: 'culture', lineA: '先生，書肆裡有賣菜譜嗎？', lineB: '左手邊最角落，好像有一本。', emotion: 'hungry' },
    // craft
    { id: 'ENC_OS05', a: '小喬', b: '黃蓋', zone: 'craft', lineA: '老將軍，鐵匠鋪怎麼這麼熱？', lineB: '火爐旺才能打好兵刃呀！', emotion: 'sweat' },
    { id: 'ENC_OS06', a: '貂蟬', b: '張郃', zone: 'craft', lineA: '這木雕花紋真是細緻呢。', lineB: '姑娘慧眼，確實頗有美感。', emotion: 'star_eyes' },
    { id: 'ENC_OS07', a: '蔡文姬', b: '馬超', zone: 'craft', lineA: '這銀盔擦得能當鏡子照了！', lineB: '西涼騎兵講究裝備如新。', emotion: 'star_eyes' },
    { id: 'ENC_OS08', a: '袁術', b: '魯肅', zone: 'craft', lineA: '這木箱值幾個錢？太普通了。', lineB: '結實耐用，裝糧草正合適呢。', emotion: 'question' },
    // military
    { id: 'ENC_OS09', a: '賈詡', b: '關銀屏', zone: 'military', lineA: '小姑娘力氣真大，佩服佩服。', lineB: '老爺爺別站太近，小心風大！', emotion: 'sweat' },
    { id: 'ENC_OS10', a: '郭嘉', b: '太史慈', zone: 'military', lineA: '剛那支遠箭真是神乎其技！', lineB: '多謝，只是每日勤練罷了。', emotion: 'star_eyes' },
    { id: 'ENC_OS11', a: '周瑜', b: '夏侯惇', zone: 'military', lineA: '貴部陣列整齊，令人印象深刻。', lineB: '江東水軍亦是訓練有素。', emotion: 'note' },
    { id: 'ENC_OS12', a: '姜維', b: '甘寧', zone: 'military', lineA: '前輩腰間鈴鐺挺有特色。', lineB: '哈哈，打仗響起來超威風！', emotion: 'question' },
    // trade_civic
    { id: 'ENC_OS13', a: '法正', b: '華佗', zone: 'trade_civic', lineA: '神醫，常熬夜看書該喝什麼？', lineB: '少熬夜多睡覺，比啥藥都強！', emotion: 'sweat' },
    { id: 'ENC_OS14', a: '魏延', b: '小喬', zone: 'trade_civic', lineA: '渡口風景還真不錯啊。', lineB: '傍晚看夕陽倒映江面最美喔。', emotion: 'note' },
    { id: 'ENC_OS15', a: '張遼', b: '貂蟬', zone: 'trade_civic', lineA: '姑娘來祠堂為家人祈福？', lineB: '是的，願天下早日安康。', emotion: 'heart' },
  ],
};

// 嚴格驗證
let total = 0;
for (const k of ['friend', 'rival', 'colleague', 'stranger']) {
  if (encounters[k].length !== 15) throw new Error(`encounters.${k} != 15`);
  for (const e of encounters[k]) {
    if (e.lineA.length > 15 || e.lineB.length > 15) {
      throw new Error(`Line too long in ${e.id}: ${e.lineA}(${e.lineA.length}) / ${e.lineB}(${e.lineB.length})`);
    }
    if (k === 'rival' && (!e.canMediate || e.affinityDelta !== 0)) {
      throw new Error(`Rival ${e.id} must have canMediate: true and affinityDelta: 0`);
    }
    total++;
  }
}

const payload = {
  schemaVersion: '1.0.0',
  zonesCovered: ['culture', 'craft', 'military', 'trade_civic'],
  generatedAt: '2026-12-23',
  counts: { encounters: total, perRelation: 15 },
  encounters,
};

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'city-layer1-other-zones-interactions.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('OK:', outPath, payload.counts);
