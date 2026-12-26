// 逐季推進並記數字，打到守城戰為止。用法：PLAY_DIR=<網頁版目錄> node season-probe.js <walk-out/.../profile> <輸出資料夾>
// 「返回首頁」要先於「回合」判斷：結算畫面底下的戰鬥文字還在。
const fs=require('fs');
const lib=require('./lib');
const save=require('./read-save');
const [,,from,out]=process.argv; const sleep=(m)=>new Promise(r=>setTimeout(r,m));
(async()=>{fs.rmSync(out,{recursive:true,force:true}); fs.cpSync(from,out+'/profile',{recursive:true,filter:f=>!/Singleton/.test(f)});
const srv=await lib.serve(process.env.PLAY_DIR,8765); const {context,page}=await lib.openPage(out+'/profile','portrait');
const L=()=>page.evaluate(lib.readLabels); const find=async(re)=>(await L()).reverse().find(l=>re.test(l.text));
const t0=Date.now(); let n=0; const log=(o)=>console.log(JSON.stringify({s:Math.round((Date.now()-t0)/1000),...o}));
const shot=async(name)=>{n++; await page.screenshot({path:`${out}/${String(n).padStart(2,'0')}-${name}.png`,scale:'css'})};
const snap=async(tag)=>{const v=await page.evaluate(save); log({tag,t:v?.t,troops:v?.mil.cityTroops,wounded:v?.mil.woundedCamp,food:v?.mil.food,gold:v?.gold})};
const header=async()=>(await L()).filter(l=>l.y<45&&l.x<250).map(l=>l.text);
const enter=async()=>{let h; for(let i=0;i<150&&!(h=await find(/^開始遊戲$/));i++) await sleep(1000); await page.touchscreen.tap(h.x,h.y); await sleep(20000);};
await page.goto('http://127.0.0.1:8765/index.html'); await enter();
const P=[/^婉拒$/,/^收起季報$/,/^不花資源$/,/^先不要$/,/^略過全部$/,/^點畫面任何地方收下$/,/^關閉$/,/^整軍迎戰$/,/^(知道了|我知道了|收下|繼續|完成|確定)$/];
let lastRound='', same=0; let battle=false, after=false, lastSeason='';
for(let i=0;i<400 && Date.now()-t0<900000;i++){
  const all=await L(); const has=(re)=>[...all].reverse().find(l=>re.test(l.text));
  if(!has(/^返回首頁$/) && has(/第 \d+(\/\d+)? 回合/)){ const bt=all.filter(l=>/^(兵|糧) [\d,]+$|回合$|來襲|我城|^缺 /.test(l.text)).map(l=>l.text).slice(0,8); if(!battle){await shot('battle-start'); await snap('進戰後存檔'); battle=true;} log({tag:'battle',bt}); const round=bt.find(t=>/回合$/.test(t)); if(round===lastRound) same+=1; else {same=0; lastRound=round;} if(same>=5){same=0; const auto=has(/^(自動|代打)$/); if(auto){log({tag:'回合 60 秒沒動，按',btn:auto.text}); await page.touchscreen.tap(auto.x,auto.y);}} await page.screenshot({path:`${out}/battle-now.png`,scale:'css'}); await sleep(12000); continue; }
  const home=has(/^返回首頁$/);
  if(home){ await shot('battle-result'); log({tag:'result',text:all.map(l=>l.text).filter(t=>/勝利|敗北|主將|俘|失去|損失/.test(t)).slice(-6)}); await page.touchscreen.tap(home.x,home.y); await sleep(15000); after=true; await shot('after-battle'); log({tag:'header',h:await header()}); await snap('戰後'); continue; }
  let p; for(const r of P){p=has(r); if(p)break;}
  const d=has(/^第 \d+ 年 ?\d+ 季/)?.text?.replace(' · 夜','');
  if(p){ if(/整軍|回合/.test(p.text)) await shot('war'); await page.touchscreen.tap(p.x,p.y); await sleep(5000); continue; }
  const go=has(/^出戰$/); if(go){ await shot('sortie'); log({tag:'出征編制，按出戰'}); await page.touchscreen.tap(go.x,go.y); await sleep(12000); continue; }
  const next=has(/^推進一季$/);
  if(d&&d!==lastSeason){lastSeason=d; await shot('season'); log({tag:'lobby',d,h:await header()}); await snap(d);}
  if(after) break;
  if(next){ log({tag:'press 推進一季',d}); await page.touchscreen.tap(next.x,next.y); await sleep(12000);} else { if(i%5===0) {await shot('other'); log({tag:'other',texts:all.map(l=>l.text).slice(-12)});} await sleep(5000); }
}
if(after){ await page.reload(); await enter(); const o=await find(/^婉拒$/); if(o){await page.touchscreen.tap(o.x,o.y); await sleep(5000);} await shot('after-reload'); log({tag:'reload header',h:await header()}); await snap('重整後'); }
await context.close(); srv.close();})();
