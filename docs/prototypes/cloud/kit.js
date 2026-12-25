// E 線原型共用工具。原始檔直接開就能看（圖指向倉庫素材）；build.py 會把圖、字型、樣式全部內嵌成單一 HTML。
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const PRE={N:'assets/bundles/vfx_core/textures/',V:'assets/resources/sprites/generals/avatars/',S:'assets/resources/life/skill-art/',P:'assets/resources/life/skill-art/play/',I:'assets/resources/sprites/items/',W:'artwork/life-skill-art-candidates/works/',
 E:'artwork/world-event-icons/',D:'assets/resources/life/wedding/',F:'assets/resources/life/festival-stage/',L:'assets/resources/life/',C:'assets/resources/life/scenes/',
 Q:'assets/resources/sprites/generals/qhead/',B:'assets/resources/sprites/generals/bust/',H:'assets/resources/sprites/generals/chibi/',U:'assets/resources/ui/',G:'assets/resources/sprites/ui_bg/',T:'assets/resources/textures/',R:'artwork/',A:'artifacts/'};
const RAW=Object.assign({pc:'U/porcelain/porcelain_atlas',pn:'U/porcelain/panel_atlas',back:'U/premium/icon_back',spark:'U/general-detail-sapphire/spark',lobby:'G/lobby_hall_spring_bg_portrait.jpg@780',lobbyL:'G/lobby_hall_spring_bg.jpg@1100'},JSON.parse($('#imgs').textContent));
// 圖鍵寫法：前綴/檔名[@寬度]，副檔名省略時為 .png
function src(k){const v=RAW[k];if(!v)throw Error('缺圖鍵 '+k);if(v.startsWith('blob:'))return v;
 if(v.startsWith('data:')){const [m,d]=v.split(','),b=Uint8Array.from(atob(d),c=>c.charCodeAt(0));return RAW[k]=URL.createObjectURL(new Blob([b],{type:m.slice(5,-7)}))} // 換成短網址，免得每片切圖都帶一大串
 const p=v.split('@')[0],i=p.indexOf('/');return '../../../'+PRE[p.slice(0,i)]+p.slice(i+1)+(/\.\w+$/.test(p)?'':'.png')}
const img=(k,c='')=>`<img src="${src(k)}" class="${c}" alt="">`;
const head=(k,name='',o={})=>`<span class="who"><span class="head ${o.full?'f':''}" style="--h:${o.h||44}px">${img(k)}</span>${name?`<span>${name}</span>`:''}</span>`;
// 白瓷切片（座標取自 premium-kit-default.json 的 porcelain.regions）
const REG={main:[62,[306,260,304,116],[612,260,304,116]],sub:[44,[286,378,284,116],[572,378,284,116]],square:[42,[138,0,136,136],[276,0,136,136]],
 capsule:[50,[852,138,160,92],[858,378,160,92]],plate:[46,[0,138,424,120]],panel:[60,[0,0,168,168]],navy:[60,[176,0,168,168]]};
function slice(e,kind){
 const [b,...st]=REG[kind],pan=kind==='panel'||kind==='navy',AW=pan?512:1024,AH=pan?256:512;e.classList.add('pc');
 st.forEach((r,si)=>{const n=document.createElement('span');n.className='ns '+(st.length>1?(si?'p':'n'):'');
  const xs=[[0,b],[b,r[2]-2*b],[r[2]-b,b]],ys=pan?[[0,54],[54,r[3]-120],[r[3]-66,66]]:[[0,r[3]]];
  n.style.gridTemplateColumns=`calc(${b/2}px*var(--k,1)) 1fr calc(${b/2}px*var(--k,1))`;if(pan)n.style.gridTemplateRows=`27px 1fr 33px`;
  for(const [y,h] of ys)for(const [x,w] of xs){const c=document.createElement('i');c.style.cssText=`background-image:url("${src(pan?'pn':'pc')}");background-size:${AW/w*100}% ${AH/h*100}%;background-position:${(r[0]+x)/(AW-w)*100}% ${(r[1]+y)/(AH-h)*100}%`;n.append(c)}
  e.prepend(n)})}
function skin(root=document){$$('[data-pc]',root).forEach(e=>{const k=e.dataset.pc;e.removeAttribute('data-pc');slice(e,k)});
 $$('[data-bg]',root).forEach(e=>{e.style.backgroundImage=`url("${src(e.dataset.bg)}")`;e.removeAttribute('data-bg')})}
const btn=(kind,label,id,cls='')=>`<button class="btn ${kind} ${cls}" data-pc="${kind}" id="${id}">${label}</button>`;
const backBtn=id=>`<button class="btn square back" data-pc="square" id="${id}" aria-label="返回">${img('back','ic ink')}</button>`;
const show=(id)=>{$$('.scr').forEach(s=>s.classList.toggle('on',s.id===id))};
// 數字跳動
function roll(e,from,to,ms=900,fmt=n=>n){const t0=performance.now();(function f(t){const p=Math.min(1,(t-t0)/ms),q=1-(1-p)**3;e.textContent=fmt(Math.round(from+(to-from)*q));if(p<1)requestAnimationFrame(f)})(t0)}
// 分鏡：依序把 data-shot 設成 1..n，畫面由 CSS 決定；skip() 直接到最後一鏡
function play(ov,ms,done){let i=0,h,end=false,sk=0;ov.dataset.shot=0;ov.classList.add('on');
 const next=()=>{i++;ov.dataset.shot=i;if(i>=ms.length){end=true;done&&done();return}h=setTimeout(next,ms[i])};h=setTimeout(next,ms[0]);
 return{fresh:()=>performance.now()-sk<900,skip(){if(end)return;sk=performance.now();clearTimeout(h);i=ms.length-1;ov.classList.add('cut');next();setTimeout(()=>ov.classList.remove('cut'),60)},stop(){clearTimeout(h);end=true;ov.classList.remove('on')},get ended(){return end}}}
// 金粉
function dust(cv,n=46,rise=true,at){const g=cv.getContext('2d'),im=new Image;im.src=src('spark');const W=cv.width=cv.clientWidth,H=cv.height=cv.clientHeight,ps=[...Array(n)].map(()=>({x:(at?at[0]:W/2)+(Math.random()-.5)*(at?at[2]:W*.5),y:(at?at[1]:H*.5)+(Math.random()-.5)*60,vx:(Math.random()-.5)*2.6,vy:-Math.random()*3.4-.4,s:6+Math.random()*16,l:1}));
 (function f(){g.clearRect(0,0,W,H);let a=0;for(const p of ps){if((p.l-=.009)<=0)continue;a=1;p.x+=p.vx;p.y+=p.vy;p.vy+=rise?.022:.05;p.vx*=.985;g.globalAlpha=Math.min(1,p.l*1.4);g.drawImage(im,p.x-p.s/2,p.y-p.s/2,p.s,p.s)}a?requestAnimationFrame(f):g.clearRect(0,0,W,H)})()}
// 左右滑
function swipe(e,fn){let x=0,y=0,on=false;e.addEventListener('pointerdown',v=>{x=v.clientX;y=v.clientY;on=true});e.style.touchAction='none';let ate=0;e.addEventListener('click',v=>{if(Date.now()-ate<350){v.stopPropagation();v.preventDefault()}},true);
 addEventListener('pointerup',v=>{if(!on)return;on=false;const d=v.clientX-x;if(Math.abs(d)>45&&Math.abs(d)>Math.abs(v.clientY-y)){ate=Date.now();fn(d<0?1:-1)}})}
// 大廳：讓「返回」真的有地方回
const lobbyScr=(id,label,icon)=>`<section class="scr" id="${id}"><div class="bg lobbybg"></div><div class="act">${btn('main',`${icon?img(icon,'ic'):''}${label}`,id+'Go')}</div></section>`;
function lobbyBg(){const f=()=>$$('.lobbybg').forEach(e=>e.style.backgroundImage=`url("${src(innerWidth>innerHeight?'lobbyL':'lobby')}")`);f();addEventListener('resize',f)}
// 啟動：#a／#b 選版本；寬螢幕沒指定時，兩版並排
function boot(name,ver){const h=location.hash.slice(1).split(','),app=$('.app');
 if(!h[0]&&innerWidth>=900&&innerHeight>=560){let land=false;const s=document.createElement('div');s.className='shell';app.replaceWith(s);
  const draw=()=>{const u=location.href.split('#')[0],[w,hh]=land?[844,390]:[390,844];s.innerHTML=`<div><b>${name}</b>　<button id="o">${land?'改看直拿':'改看橫拿'}</button></div><div class="row">${['a','b'].map(v=>`<div><div style="text-align:center;margin-top:8px">${v==='a'?'甲':'乙'}版・${ver[v].title}</div><iframe src="${u}#${v},frame" width="${w}" height="${hh}"></iframe></div>`).join('')}</div>`;$('#o',s).onclick=()=>{land=!land;draw()}};draw();return}
 const v=h[0]==='b'?'b':'a';app.classList.add('v'+v);ver[v].run(app);skin();lobbyBg();
 if(!h[1]){const p=document.createElement('div');p.className='proto';p.innerHTML=`<a href="#a" class="${v==='a'?'on':''}">甲</a><a href="#b" class="${v==='b'?'on':''}">乙</a>${ver.extra?ver.extra(v):''}`;document.body.append(p)}
 addEventListener('hashchange',()=>location.reload())}
