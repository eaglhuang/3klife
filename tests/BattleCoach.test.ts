import { TestSuite, assert } from './TestRunner';
import { BattleTutorialHint, INITIAL_LANE_BANNER_QUEUE, stepLaneBannerQueue } from '../assets/scripts/battle/views/BattleTutorialHint';
import { FirstBattleOperationGuide } from '../assets/scripts/core/systems/FirstBattleOperationGuide';
import { EVENT_NAMES, Faction, GAME_CONFIG, SP_PER_KILL } from '../assets/scripts/core/config/Constants';
import { battleCoachPlacement, coachRectsOverlap, battleCoachIsObstacle, DEFAULT_COACH_PLACEMENT, parseCoachPlacementConfig, coachTabPlacement, coachBlockedZoneRects, coachFallbackPlacement, coachIsKeepClear, COACH_TITLE_BAND, COACH_TAB_HEIGHT, coachTextLineCount, fitCoachPlacementToText, DEFAULT_COACH_TEXT_FIT } from '../assets/scripts/ui/core/BattleCoachPlacement';
import { readFileSync } from 'fs';
import { join } from 'path';
export function createBattleCoachSuite(): TestSuite {
 const suite = new TestSuite('BattleCoach');
 suite.test('未擊殺也可翻頁查看SP、勝負、撤退，結束後不得復活', () => {
  const g=new FirstBattleOperationGuide();
  g.advance('next');g.advance('next');assert.equals('ultimate',g.step);
  assert.contains(g.hint!.message,'擊殺');g.advance('next');assert.contains(g.hint!.message,'陣地');
  g.advance('next');assert.contains(g.hint!.message,'撤退');g.advance('previous');assert.equals('victory',g.step);
  g.advance('turn-stalemate');assert.isFalse(g.hint!.message.includes('方方'));
  g.advance('ended');g.advance('next');assert.equals(null,g.hint);
 });
 suite.test('真實事件推進，SP成本同源、非玩家事件不誤推、沒有重複toast、dispose清乾淨', () => {
  const listeners = new Map<string,(d:any)=>void>(); let hint:any=null,toasts=0;
  const sp={current:0,max:80};
  const coach=new BattleTutorialHint({on:(name,fn)=>{listeners.set(name,fn);return()=>{listeners.delete(name);};}},
    ()=>{toasts++;}, h=>{hint=h;},()=>sp);
  listeners.get(EVENT_NAMES.UnitDeployed)!({faction:Faction.Enemy});assert.contains(hint.message,'①');
  listeners.get(EVENT_NAMES.UnitDeployed)!({faction:Faction.Player});assert.contains(hint.message,'②');
  listeners.get(EVENT_NAMES.TurnPhaseChanged)!({turn:2});assert.contains(hint.message,'戰法');listeners.get('first-battle-guide-next')!({});assert.contains(hint.message,'糧草');listeners.get('first-battle-guide-next')!({});assert.contains(hint.message,'③');
  assert.contains(hint.message,'0/80');assert.contains(hint.message,`每擊殺 +${SP_PER_KILL}`);
  sp.current=40;listeners.get(EVENT_NAMES.GeneralSpChanged)!({faction:Faction.Player,sp:40,maxSp:80});
  assert.contains(hint.message,'40/80');assert.contains(hint.message,'消耗 80 SP');
  listeners.get('first-battle-guide-next')!({});assert.contains(hint.message,'④');
  listeners.get(EVENT_NAMES.TurnPhaseChanged)!({turn:8});assert.contains(hint.message,'退');
  listeners.get(EVENT_NAMES.BattleEnded)!({});assert.equals(null,hint);assert.equals(0,toasts);
  coach.dispose();assert.equals(0,listeners.size);
 });
 for(const [w,h] of [[1920,1080],[1600,1000],[1440,1080],[1080,1920]]) {
  suite.test(`${w}x${h} 卡、HP chip、戰報與指令避障`, () => {
   const obstacles=[{x:0,y:0,width:w,height:168},{x:0,y:184,width:w*.162,height:h-184},
    {x:w-300,y:100,width:280,height:64},{x:w-250,y:168,width:234,height:480},
    {x:w-362,y:h-244,width:344,height:226},{x:(w-944)/2,y:h-184,width:944,height:160}];
   const r=battleCoachPlacement(w,h,obstacles) || battleCoachPlacement(w,h,obstacles,true);
   assert.isTrue(!!r);
   // 收起頁籤刻意落在整條 TopBar 的空白處（標題列），只對其他 HUD 區塊與標籤要求不重疊
   const isTab=r!.height===COACH_TAB_HEIGHT&&r!.y<COACH_TITLE_BAND;
   assert.isTrue(obstacles.filter(o=>!(isTab&&o.y===0&&o.width===w)).every(o=>!coachRectsOverlap(r!,o)));
   assert.isTrue(r!.x>=0&&r!.y>=0&&r!.x+r!.width<=w&&r!.y+r!.height<=h);
  });
 }
 suite.test('完全沒空位時不蓋HUD；收起頁籤釘在標題列（高 60 設計px，不佔棋盤）', () => {
  assert.equals(null,battleCoachPlacement(360,640,[{x:0,y:0,width:360,height:640}],true));
  const r=battleCoachPlacement(1080,1920,[],true)!;assert.equals(60,r.height);assert.isTrue(r.y<96);
 });
 suite.test('收起頁籤釘在標題列，不落在棋盤上方（QA 11/25）', () => {
  const topBar={x:0,y:0,width:1920,height:86};
  const turnLabel={x:18,y:20,width:140,height:40};
  const r=battleCoachPlacement(1920,1080,[topBar,turnLabel],true)!;
  assert.isTrue(r.y+r.height<=COACH_TITLE_BAND,'整個頁籤在標題列內');
  assert.isFalse(coachRectsOverlap(r,turnLabel));
  const tallBar=battleCoachPlacement(1920,1080,[{x:0,y:0,width:1920,height:130}],true)!;
  assert.isTrue(tallBar.y+tallBar.height<=COACH_TITLE_BAND,'TopBar 比標題列高也不擋頁籤');
  assert.equals(null,coachTabPlacement(1920,[{x:200,y:20,width:100,height:30}]),'標題列文字擋住時不硬塞');
  const fallback=battleCoachPlacement(1920,1080,[{x:200,y:20,width:100,height:30}],true);
  assert.isTrue(!fallback||fallback.y>=96||fallback.x!==190,'被擋住退回掃描');
 });

 suite.test('部署步驟展開卡不蓋部署帶：1691x943／1920x1080／1440x1080 有位置就不重疊，沒位置退頁籤', () => {
  const hud = (w: number, h: number) => [{x:0,y:0,width:w,height:168},{x:0,y:184,width:w*.162,height:h-184},
    {x:w-300,y:100,width:280,height:64},{x:w-250,y:168,width:234,height:480},
    {x:w-362,y:h-244,width:344,height:226},{x:(w-944)/2,y:h-184,width:944,height:160}];
  for (const [w,h] of [[1691,943],[1920,1080],[1440,1080]]) {
    const band = coachBlockedZoneRects(DEFAULT_COACH_PLACEMENT,'battle.guide.step.deploy',w,h);
    assert.equals(1,band.length);
    // 有位置就不得蓋部署帶；沒位置（HUD 與部署帶把左半占滿）就退回既有頁籤，不硬塞
    const r = battleCoachPlacement(w,h,[...hud(w,h),...band],false);
    if (r) {
      assert.isFalse(coachRectsOverlap(r,band[0]),`${w}x${h} 展開卡不蓋部署帶`);
      assert.isTrue(r.x>=0&&r.y>=0&&r.x+r.width<=w&&r.y+r.height<=h);
    }
  }
  assert.equals(0,coachBlockedZoneRects(DEFAULT_COACH_PLACEMENT,'battle.guide.step.clash',1691,943).length,'其他步驟不設部署帶');
  assert.equals(0,coachBlockedZoneRects(parseCoachPlacementConfig({...DEFAULT_COACH_PLACEMENT,blockedZone:null}),'battle.guide.step.deploy',1691,943).length);
  assert.equals(DEFAULT_COACH_PLACEMENT,parseCoachPlacementConfig({...DEFAULT_COACH_PLACEMENT,blockedZone:{x:0.9,y:0,width:0.5,height:0.5}}),'越界的部署帶整份退回預設');
 });
 suite.test('展開卡貼左下角：位於區域內、離左下比離右下近、不進右下拇指區與接戰區（PROG-2-10061）', () => {
  for (const [w,h] of [[1920,1080],[1600,1000],[1440,1080],[1080,1920]]) {
   const r=battleCoachPlacement(w,h,[])!;
   assert.isTrue(!!r,`${w}x${h} 要有位置`);
   assert.isTrue(r.x<w/2-r.width/2+1,'靠左');assert.isTrue(r.y+r.height>h*0.75,'靠下');
   assert.isTrue(r.x+r.width<=w*(DEFAULT_COACH_PLACEMENT.region.x+DEFAULT_COACH_PLACEMENT.region.width)+1,'不進右側拇指區');
   const engage={x:w*0.3,y:h*0.3,width:w*0.45,height:h*0.3};assert.isFalse(coachRectsOverlap(r,engage),'不壓接戰區');
  }
 });
 suite.test('被 HUD 擋住時往右／往上讓，仍貼左下錨點；全被擋回 null', () => {
  const w=1920,h=1080;const free=battleCoachPlacement(w,h,[])!;
  const col={x:0,y:0,width:w*0.162,height:h};
  const r=battleCoachPlacement(w,h,[col])!;assert.isTrue(r.x>=col.width,'讓出左欄');assert.equals(free.y,r.y);
  assert.equals(null,battleCoachPlacement(w,h,[{x:0,y:0,width:w,height:h}]));
 });
 suite.test('anchor 資料驅動：換成右下錨點就貼右側（不寫死座標）', () => {
  const cfg=parseCoachPlacementConfig({...DEFAULT_COACH_PLACEMENT,anchor:'bottom-right',region:{x:0.44,y:0.6,width:0.56,height:0.4},forbidden:[]});
  const r=battleCoachPlacement(1920,1080,[],false,cfg)!;assert.isTrue(r.x>1920/2);
 });
 suite.test('擺放資料檔與內建預設一致；壞資料退回預設', () => {
  const raw=JSON.parse(readFileSync(join(__dirname,'../assets/resources/data/battle-coach-placement.json'),'utf8'));
  assert.equals(JSON.stringify(DEFAULT_COACH_PLACEMENT),JSON.stringify(parseCoachPlacementConfig(raw)));
  assert.equals(DEFAULT_COACH_PLACEMENT,parseCoachPlacementConfig({anchor:'middle'}));
  assert.equals(DEFAULT_COACH_PLACEMENT,parseCoachPlacementConfig({...raw,region:{x:0,y:0,width:2,height:1}}));
  assert.equals(DEFAULT_COACH_PLACEMENT,parseCoachPlacementConfig(null));
 });
 suite.test('部署步驟預設收成頁籤（資料驅動），其餘步驟維持展開卡', () => {
  assert.equals('["battle.guide.step.deploy"]',JSON.stringify(DEFAULT_COACH_PLACEMENT.tabHintKeys));
  
  assert.equals('[]',JSON.stringify(parseCoachPlacementConfig({...DEFAULT_COACH_PLACEMENT,tabHintKeys:[]}).tabHintKeys));
  const src=readFileSync(join(__dirname,'../assets/scripts/ui/components/BattleScenePanel.ts'),'utf8');
  assert.contains(src,'tabHintKeys.includes(current.key)');
  assert.isTrue(src.indexOf('child.getComponent(Widget)?.updateAlignment()')<src.indexOf('panel.setPosition('),'子節點對齊要在設定浮窗位置之前，否則位置被父 widget 拉回上方置中');
 });
 suite.test('教學文案四語系都有每一步與 SP 後綴，並帶在提示上', () => {
  const g=new FirstBattleOperationGuide();
  const steps=['deploy','clash','ultimate','victory','retreat','stalemate'];
  for(const loc of ['zh-TW','zh-CN','en','ja']){
   const t=JSON.parse(readFileSync(join(__dirname,`../assets/resources/i18n/${loc}.json`),'utf8'));
   for(const k of [...steps.map(x=>`battle.guide.step.${x}`),'battle.guide.step.ultimateSp','battle.guide.step.ultimateNoSp']) assert.isTrue(typeof t[k]==='string'&&t[k].length>0,`${loc} 缺 ${k}`);
   assert.contains(t['battle.guide.step.ultimateSp'],'{2}');
  }
  for(const step of steps.slice(0,5)){(g as any).step=step;assert.equals(`battle.guide.step.${step}`,g.hint!.key);}
 });
 suite.test('教學文字框固定高度並縮字，首行不超出卡片頂端（PROG-2-11115）', () => {
  const src=readFileSync(join(__dirname,'../assets/scripts/ui/components/BattleScenePanel.ts'),'utf8');
  assert.isTrue(src.indexOf('guideLabel.overflow = Label.Overflow.SHRINK')<src.indexOf('child.getComponent(Widget)?.updateAlignment()'),'縮字模式要在對齊文字框之前套用');
  const layout=JSON.parse(readFileSync(join(__dirname,'../assets/resources/ui-spec/layouts/battle-operation-guide-main.json'),'utf8'));
  const card=layout.root.children.find((n:{id?:string})=>n.id==='guideCard');
  const text=card.children.find((n:{id?:string})=>n.id==='guideText');
  assert.isTrue(card.height-text.widget.top-text.widget.bottom>=68,'最矮卡片仍容得下兩行 30 行高');
  assert.isTrue(text.widget.bottom>=48,'文字框不壓到按鈕列');
 });
 suite.test('收合不受事件強行展開、綁定重開/翻頁與resize，移除600px遮擋箭頭', () => {
  const src=readFileSync(join(__dirname,'../assets/scripts/ui/components/BattleScenePanel.ts'),'utf8');
  assert.contains(src,'this._guideMinimized = true');assert.contains(src,'this._guideMinimized = false');
  assert.contains(src,'this.schedule(this._guideLayoutTick, 0.25)');assert.contains(src,'getBoundingBoxToWorld');
  assert.contains(src,"binder?.getNode('guideResume')?.on(Button.EventType.CLICK");
  const layout=JSON.parse(readFileSync(join(__dirname,'../assets/resources/ui-spec/layouts/battle-operation-guide-main.json'),'utf8'));
  assert.isFalse(JSON.stringify(layout).includes('tutorialPointer'));
 });
 suite.test('透明Canvas不擋住全部教學；軍師只保留可見摘要/智謀區，scroll子內容不重複計算', () => {
  const full={x:0,y:0,width:1920,height:1080};
  assert.isFalse(battleCoachIsObstacle('StrategistHudRoot',full,1920,1080));
  assert.isFalse(battleCoachIsObstacle('DeployRoot',full,1920,1080));
  assert.isTrue(battleCoachIsObstacle('SummaryBand',{x:240,y:192,width:360,height:88},1920,1080));
  assert.isTrue(battleCoachIsObstacle('WisdomColumn',{x:1558,y:112,width:344,height:48},1920,1080));
  const src=readFileSync(join(__dirname,'../assets/scripts/ui/components/BattleScenePanel.ts'),'utf8');
  assert.contains(src,'blocks = battleCoachIsObstacle(n.name');
  assert.contains(src,'if (!covered && blocks) obstacles.push(r)');
  assert.contains(src,'visit(child, covered || blocks)');
 });
 suite.test('教學浮窗展開時敵軍橫幅排隊（只留最新一則），收起後補上；收起時直接顯示', () => {
  const banner = (text: string) => ({ type: 'banner' as const, item: { text, duration: 3 } });
  let st = INITIAL_LANE_BANNER_QUEUE;
  // 浮窗收起：橫幅直接顯示
  let r = stepLaneBannerQueue(st, banner('第 1 路來襲')); assert.equals('第 1 路來襲', r.show?.text ?? null); st = r.state;
  // 浮窗展開：橫幅不顯示，排隊
  st = stepLaneBannerQueue(st, { type: 'card', open: true }).state;
  r = stepLaneBannerQueue(st, banner('第 2 路來襲')); assert.equals(null, r.show); st = r.state;
  // 連續兩則：只留最新一則（舊的已過時）
  r = stepLaneBannerQueue(st, banner('第 3 路來襲')); assert.equals(null, r.show); st = r.state;
  assert.equals('第 3 路來襲', st.pending?.text ?? null);
  // 浮窗收起（含縮成頁籤）：補上排隊中的橫幅，並清空佇列
  r = stepLaneBannerQueue(st, { type: 'card', open: false }); assert.equals('第 3 路來襲', r.show?.text ?? null);
  assert.equals(null, r.state.pending); assert.isFalse(r.state.cardOpen);
  // 收起時沒有排隊：不顯示任何東西
  assert.equals(null, stepLaneBannerQueue(r.state, { type: 'card', open: false }).show);
  // 重複通知展開不會清掉排隊
  st = stepLaneBannerQueue({ cardOpen: false, pending: null }, { type: 'card', open: true }).state;
  st = stepLaneBannerQueue(st, banner('第 4 路來襲')).state;
  assert.equals('第 4 路來襲', stepLaneBannerQueue(stepLaneBannerQueue(st, { type: 'card', open: true }).state, { type: 'card', open: false }).show?.text ?? null);
 });

 suite.test('部署步驟理想位置放不下時，各解析度都有後備展開位置且不蓋部署帶、兵卡與按鈕（PROG-2-11114）', () => {
  const cfg=DEFAULT_COACH_PLACEMENT, key='battle.guide.step.deploy';
  // 畫布設計座標：812x375 手機橫式約 2338x1080，另含 16:9、4:3、超寬與直式
  for (const [w,h] of [[1920,1080],[2338,1080],[1440,1080],[2520,1080],[1280,720],[1080,1920]]) {
   const zone=coachBlockedZoneRects(cfg,key,w,h);
   const keepClear=[...zone,
    {x:0,y:h*0.11,width:276,height:h*0.52},      // 左側部署兵卡
    {x:w-370,y:h*0.8,width:370,height:h*0.2},    // 右下指令鈕
    {x:w-540,y:0,width:540,height:80}];          // 右上功能鈕
   const hud=[{x:0,y:0,width:w,height:88},{x:w*0.32,y:106,width:w*0.36,height:116},{x:0,y:h-96,width:w*0.68,height:96}];
   // 戰場上方資源列＋提示字、左下主將立繪讓理想區域沒有任何空位
   const crowd=[{x:w*0.15,y:88,width:w*0.55,height:h*0.4-88},{x:0,y:h*0.63,width:w*0.2,height:h*0.37}];
   assert.equals(null,battleCoachPlacement(w,h,[...keepClear,...hud,...crowd],false,cfg),`${w}x${h} 重現：理想位置找不到`);
   const r=coachFallbackPlacement(w,h,keepClear,[...hud,...crowd],cfg);
   assert.isTrue(r.x>=0&&r.y>=0&&r.x+r.width<=w&&r.y+r.height<=h,`${w}x${h} 超出畫面`);
   assert.isTrue(r.width>=360&&r.height>=124,`${w}x${h} 卡片太小`);
   assert.isFalse(keepClear.some(o=>coachRectsOverlap(r,o)),`${w}x${h} 蓋住部署帶／兵卡／按鈕`);
  }
 });
 suite.test('後備位置：仍可用就沿用、被擋才換；完全躲不開也回傳畫面內位置', () => {
  const first=coachFallbackPlacement(1920,1080,[],[],DEFAULT_COACH_PLACEMENT);
  assert.equals(first,coachFallbackPlacement(1920,1080,[],[first],DEFAULT_COACH_PLACEMENT,first));
  const moved=coachFallbackPlacement(1920,1080,[first],[],DEFAULT_COACH_PLACEMENT,first);
  assert.isFalse(coachRectsOverlap(moved,first));
  const forced=coachFallbackPlacement(1920,1080,[{x:0,y:0,width:1920,height:1080}],[],DEFAULT_COACH_PLACEMENT);
  assert.isTrue(forced.width>0&&forced.x>=0&&forced.x+forced.width<=1920&&forced.y+forced.height<=1080);
 });
 suite.test('不可蓋清單：按鈕與指定名稱列入，全幅容器不列入；後備設定壞掉只退回後備預設', () => {
  const cfg=DEFAULT_COACH_PLACEMENT, small={x:0,y:0,width:200,height:100};
  assert.isTrue(coachIsKeepClear('TallyCard1',false,small,1920,1080,cfg));
  assert.isTrue(coachIsKeepClear('anything',true,small,1920,1080,cfg));
  assert.isFalse(coachIsKeepClear('SummaryBand',false,small,1920,1080,cfg));
  assert.isFalse(coachIsKeepClear('TigerTallyRoot',false,{x:0,y:0,width:1920,height:1080},1920,1080,cfg));
  const parsed=parseCoachPlacementConfig({...cfg,margin:20,fallback:{cards:[]}});
  assert.equals(20,parsed.margin);assert.equals(cfg.fallback,parsed.fallback);
  const src=readFileSync(join(__dirname,'../assets/scripts/ui/components/BattleScenePanel.ts'),'utf8');
  assert.contains(src,'coachFallbackPlacement(root.width');assert.contains(src,'keepClear.push(...deployZone)');
 });

 suite.test('stalemate 門檻由 TUTORIAL_TURN_LIMIT 推得：上限-3 回合不觸發，上限-2 回合才進入 stalemate', () => {
  const limit = GAME_CONFIG.TUTORIAL_TURN_LIMIT;
  const stalemateAt = (turn: number): boolean => {
   const listeners = new Map<string, (d: any) => void>(); let hint: any = null;
   const coach = new BattleTutorialHint({ on: (name, fn) => { listeners.set(name, fn); return () => { listeners.delete(name); }; } },
    () => {}, h => { hint = h; }, () => ({ current: 0, max: 80 }));
   listeners.get(EVENT_NAMES.TurnPhaseChanged)!({ turn });
   const isStalemate = hint?.key === 'battle.guide.step.stalemate';
   coach.dispose();
   return isStalemate;
  };
  assert.isFalse(stalemateAt(limit - 3), '上限-3 回合不應觸發 stalemate');
  assert.isTrue(stalemateAt(limit - 2), '上限-2 回合（上限10時即第8回合）應觸發 stalemate');
 });

 suite.test('卡高隨文字長度：長文字加高但不超過畫面可用高度；短文字維持設計高度', () => {
  const en = 'x'.repeat(330), ja = '①配置：左の兵種カードを自陣ラインの中央へ';
  const longCfg = fitCoachPlacementToText(DEFAULT_COACH_PLACEMENT, en, 812, 375);
  const cap = 375 - 2 * DEFAULT_COACH_PLACEMENT.margin;
  longCfg.cards.forEach(c => assert.isTrue(c.height <= cap && c.height >= 124));
  assert.isTrue(longCfg.fallback.cards.every(c => c.height <= cap));
  assert.isTrue(coachTextLineCount(en, 360) > 1);
  const shortCfg = fitCoachPlacementToText(DEFAULT_COACH_PLACEMENT, '短', 1920, 1080);
  // 一行字：卡高 = 一行字高＋按鈕列，不再固定撐到設計高度（舊版 124～154 擋住戰場）
  assert.equals(DEFAULT_COACH_TEXT_FIT.lineHeight + DEFAULT_COACH_TEXT_FIT.chromeHeight, shortCfg.cards[0].height);
  assert.isTrue(shortCfg.cards[0].height < DEFAULT_COACH_PLACEMENT.cards[0].height);
  const oneLine = fitCoachPlacementToText(DEFAULT_COACH_PLACEMENT, '敵方弓兵登場！他們打得遠，但怕盾兵貼到面前。', 1920, 1080);
  const twoLines = fitCoachPlacementToText(DEFAULT_COACH_PLACEMENT, '敵方弓兵登場！他們打得遠，但怕盾兵貼到面前。'.repeat(2), 1920, 1080);
  assert.isTrue(twoLines.cards[0].height > oneLine.cards[0].height, '字多卡高才變高');
  assert.isTrue(coachTextLineCount(ja, 360) >= 1);
 });
 return suite;
}
