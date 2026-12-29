/* PVP_LEAGUE_V1_20261227 — 전투 기록(sim.js 결과)을 받아 중계 화면에 재생한다. 승패는 여기서 정하지 않는다. */
/* PVP_MOTION_V1_20261229 — 고유 모션(motion.js): 편린마다 한 경기에 한 번, 전투 시간을 멈추고 보여 준다. */
{
const $=i=>document.getElementById(i),cv=$('cv'),g=cv.getContext('2d'),W=1920,H=1080,TAU=Math.PI*2;
const {C,simulate}=PVP;
const NAME=['',''],WHO=['',''],MAN=['',''],TC=['#58b4ff','#ff6b5e'],TD=['#1c62c9','#c42f2a'];
// 경기 이름과 전투 음악(두 곡이면 대진마다 번갈아)
const SONG={선봉:['bgm-fight1','bgm-fight2'],차봉:['bgm-fight2','bgm-fight1'],중견:['bgm-bass'],부장:['bgm-ace1','bgm-ace2'],대장:['bgm-champ']};
let M={n:'선봉',m:SONG.선봉,score:[0,0],squads:null,final:''};   // 지금 중계하는 경기. 바깥 화면이 load 로 넣어 준다
const lbl=()=>M.n+'전';
const EC={DARK:'#b77bff',FIRE:'#ff7a45',WATER:'#48bcff',EARTH:'#f0b64a',LIGHT:'#ffe698',WIND:'#6fe9ac'};
const SK0={raf:'#9d7bff',luc:'#e8c15a',bar:'#ff3b4e',mar:'#ff7a3c',c103:'#ff4f8f'},SKC=new Proxy(SK0,{get:(o,k)=>o[k]||EC[C[k].el]});
const SERIF='"Noto Serif KR","Nanum Myeongjo",serif',NUM='"Barlow Condensed","Arial Narrow",sans-serif',SANS='"Pretendard Variable",Pretendard,"Malgun Gothic",sans-serif';
const cl=(v,a=0,b=1)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,eo=t=>1-Math.pow(1-cl(t),3),eio=t=>{t=cl(t);return t*t*(3-2*t)},back=t=>{t=cl(t)-1;return 1+2.7*t*t*t+1.7*t*t};
const hs=(a,b=0)=>{const x=Math.sin(a*127.1+b*311.7)*43758.5453;return x-Math.floor(x)};
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const rgba=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a})`};

/* ── 그림 준비 ── */
const IMG={},SP={},GL={};
const load=(k,u)=>new Promise(r=>{const i=new Image();i.onload=()=>{IMG[k]=i;r()};i.onerror=()=>r();i.src=u});
function glow(col){if(GL[col])return GL[col];const c=mk(256,256),x=c.getContext('2d'),q=x.createRadialGradient(128,128,0,128,128,128);q.addColorStop(0,'rgba(255,255,255,1)');q.addColorStop(.16,rgba(col,.95));q.addColorStop(.45,rgba(col,.32));q.addColorStop(1,rgba(col,0));x.fillStyle=q;x.fillRect(0,0,256,256);return GL[col]=c}
function soft(col){const k='s'+col;if(GL[k])return GL[k];const c=mk(256,256),x=c.getContext('2d'),q=x.createRadialGradient(128,128,0,128,128,128);q.addColorStop(0,rgba(col,.8));q.addColorStop(.5,rgba(col,.25));q.addColorStop(1,rgba(col,0));x.fillStyle=q;x.fillRect(0,0,256,256);return GL[k]=c}
function sprite(k,team){const im=IMG[k],hh=C[k].h*1.12,s=hh/im.height,w=im.width*s,P=26,c=mk(w+P*2,hh+P*2),x=c.getContext('2d');
  if(flip(k,team)){x.translate(c.width,0);x.scale(-1,1)}
  x.shadowColor=rgba(TC[team],.95);x.shadowBlur=16;x.drawImage(im,P,P,w,hh);x.shadowBlur=0;x.drawImage(im,P,P,w,hh);
  const wh=mk(c.width,c.height),y=wh.getContext('2d');y.drawImage(c,0,0);y.globalCompositeOperation='source-in';y.fillStyle='#fff';y.fillRect(0,0,c.width,c.height);
  return{c,wh,P,w:c.width,h:c.height}}
const flip=(k,team)=>C[k].face===(team?'R':'L');   // 상대 쪽을 보게 뒤집는다: 왼쪽 팀은 왼쪽을 보는 그림만, 오른쪽 팀은 오른쪽을 보는 그림만. 정면은 그대로
const spr=u=>SP[u.k+u.team]||(SP[u.k+u.team]=sprite(u.k,u.team));

/* ── 자리 ── */
const LY=[622,796,968],LS=[.8,.92,1.04],DX=[262,500,735],LX=[70,0,-80];
const pos=u=>{const s=LS[u.c],d=(DX[u.r]+LX[u.c])*(.8+.2*s);return{x:960+(u.team?d:-d),y:LY[u.c],s}};

let FN=0;const FP=[[392,914],[1540,914]];   // 최후의 편린: 두 조명이 비추는 자리
const PX=(i,ts)=>{const f=FN?FP[R.units[i].team]:0;if(f)return{x:f[0],y:f[1],s:1.42};const p=R.pos[i],t=R.units[i].team;let v=0;for(const a of R.adv[t]){if(ts<a.t+.5)break;v=lerp(v,a.to,eio((ts-a.t-.5)/.9))}return v?{x:p.x+(t?-v:v),y:p.y,s:p.s}:p};
/* ── 고유 모션 ── motion.js를 읽지 못했거나, 껐거나, 컴퓨터가 느리면 예전처럼 전투만 재생한다 */
const MP=window.PVPM||null,MOMAX=5,MOGAP=2.4;let moWant=true,moFast=true,moSkip=false,MO=[];
const moOn=()=>!!MP&&moWant&&moFast&&!moSkip;
// 언제 누구의 모션을 보여 줄지 전투 기록에서 고른다. 역전·최후의 편린·스킬 컷인과 겹치지 않게 하고, 같은 편린은 한 경기에 한 번만 나온다
function motions(){if(!moOn())return[];const has=R.units.map(u=>MP.has(u.id)),dup={},ban=[];
  R.units.forEach((u,i)=>{if(has[i])(dup[u.id]=dup[u.id]||[]).push(i)});
  if(RV)ban.push([RV.a-1.2,RV.t+2.4]);if(LA)ban.push([LA.at-1,1e9]);for(const e of R.log)if(e.cut)ban.push([e.t-1.2,e.t+1.6]);ban.push([R.end-1.4,1e9]);
  const hits={};for(const e of R.log)if(e.ty==='dmg'&&!e.more){const k=R.log.find(a=>a.ty==='atk'&&a.id===e.id);if(k&&!ban.some(b=>e.t>b[0]&&e.t<b[1]))(hits[k.u]=hits[k.u]||[]).push({u:k.u,o:e.o,t:e.t-.02,v:(k.sp?3:0)+(e.crit?1.6:0)})}
  const L=Object.values(dup).map(a=>{const b=a.filter(i=>hits[i]);return b.length?b[(seed+a[0])%b.length]:-1}).filter(i=>i>=0).sort((a,b)=>hits[a].length-hits[b].length||a-b),out=[],cnt=[0,0];
  for(const i of L){if(out.length>=MOMAX)break;const t=R.units[i].team;if(cnt[t]>=3&&L.some(j=>R.units[j].team!==t&&!out.some(o=>o.u===j)))continue;
    let m=null,mv=-1e9;for(const h of hits[i]){const d=out.reduce((a,o)=>Math.min(a,Math.abs(o.t-h.t)),R.end);if(d<MOGAP)continue;const v=h.v+Math.min(d,8)*.35-(h.t<1.2?1.5:0);if(v>mv){mv=v;m=h}}
    if(m){out.push(m);cnt[t]++}}
  return out.sort((a,b)=>a.t-b.t).map(h=>{const u=R.units[h.u],o=R.units[h.o];return{...h,id:u.id,team:u.team,d:MP.len(u.id),snd:MP.snd(u.id),nm:[0,1].map(t=>C[(t===u.team?u:o).k].n),fk:o.k,ft:o.team}})}

/* ── 재생 시간표: 화면 시간 T → 전투 시간 ts (컷인 동안 전투 시간은 멈춘다) ── */
let R,TL,END,seed=0;
const HOLD=4,INTRO=5+HOLD,CUT=2.1,SLOW=1.7,WINS=5.4,RESULT=14;   // HOLD: 대진 소개 음악을 들려주려고 VS 화면을 더 보여 주는 시간, WINS: 승리 장면, RESULT: 승리 장면 + 전투 기록
const LAST=4.9,REV=1;let RV=null,LA=null;
// 기록을 끝까지 읽어 '역전'과 '1명 대 1명'이 되는 순간을 미리 찾는다
// 역전 조건: 두 팀 모두 체력 50% 이하이고, 그 상태에서 10%p 이상 뒤지던 팀이 앞지를 때
function story(){const mx=[0,1].map(t=>R.units.reduce((a,u)=>a+(u.team===t?u.max:0),0)),hp=R.units.map(u=>u.max),al=[5,5],w=R.win,sum=t=>R.units.reduce((a,u,i)=>a+(u.team===t?hp[i]:0),0)/mx[t];let def=0,c=null,rv=null,la=null;
  for(const e of R.log){if(e.ty==='hp'){const p=sum(w)-sum(1-w);hp[e.u]=e.hp;const a=sum(w),b=sum(1-w),n=a-b;if(a<=.5&&b<=.5)def=Math.max(def,-n);if(c===null&&def>=.1)c=e.t;if(p<=0&&n>0&&a<=.5&&b<=.5&&def>=.1)rv={t:e.t,def,c}}
    if(e.ty==='ko'){al[e.team]--;if(al[0]===1&&al[1]===1&&!la)la={t:e.t}}}
  return[rv,la]}
function build(){
  R=simulate(seed,M.squads);[RV,LA]=story();const ev=R.log.filter(e=>e.cut).map(e=>({t:e.t,k:'cut',e}));TL=[{T:0,ts:0,d:INTRO,r:0,k:'intro'}];let T=INTRO,ts=0;
  if(RV){RV.a=RV.t-.5;if(RV.t<R.end-.3)ev.push({t:RV.t,k:'rev'})}
  if(LA){let t=LA.t+.5;if(RV&&t>RV.a&&t<=RV.t)t=RV.a>LA.t+.1?RV.a:RV.t+.05;LA.at=Math.min(t,R.end-.05);ev.push({t:LA.at,k:'last'})}
  MO=motions();MO.forEach(m=>ev.push({t:m.t,k:'mo',e:m}));
  ev.sort((a,b)=>a.t-b.t);
  // 역전 직전 0.5초는 느리게 흘러 타격 순간에 음악이 터지게 한다
  const run=to=>{while(ts<to-1e-9){let e=to,r=1;if(RV){if(ts<RV.a)e=Math.min(to,RV.a);else if(ts<RV.t){e=Math.min(to,RV.t);r=.32}}TL.push({T,ts,d:(e-ts)/r,r,k:'run'});T+=(e-ts)/r;ts=e}};
  ev.forEach(v=>{run(v.t);const s={T,ts,d:v.k==='cut'?CUT:v.k==='rev'?REV:v.k==='mo'?v.e.d:LAST,r:v.k==='rev'?.08:0,k:v.k,e:v.e};if(v.k==='rev')RV.T=T;if(v.k==='last')LA.T=T;TL.push(s);T+=s.d;ts+=s.d*s.r});
  run(R.end);if(RV&&RV.T==null)RV.T=T;TL.push({T,ts,d:SLOW,r:.3,k:'slow'});T+=SLOW;TL.push({T,ts:ts+SLOW*.3,d:RESULT,r:1,k:'res'});END=T+RESULT-.01;
  const dm=R.units.map(()=>0),by={};R.log.forEach(e=>{if(e.ty==='atk')by[e.id]=e;else if(e.ty==='dmg')dm[by[e.id].u]+=e.d;else if(e.ty==='reflect')dm[e.u]+=e.d});
  const last={};R.log.forEach(e=>{if(e.ty!=='dmg'&&e.ty!=='reflect')return;const p=last[e.o];e.ln=p&&e.t-p.t<.95?(p.ln+1)%4:0;last[e.o]=e});
  R.by=by;R.dm=dm;R.pos=R.units.map(pos);
  // 앞줄이 모두 쓰러지면 남은 편린이 앞으로 나선다
  R.adv=[0,1].map(t=>{const K=R.log.filter(e=>e.ty==='ko'&&e.team===t),dead=new Set,o=[];let f=0;K.forEach(e=>{dead.add(e.u);const v=R.units.filter((u,i)=>u.team===t&&!dead.has(i));if(v.length){const n=Math.min(...v.map(u=>u.r));if(n>f){f=n;o.push({t:e.t,to:n*140})}}});return o});
  R.order=R.units.map((u,i)=>i).sort((a,b)=>R.pos[a].y-R.pos[b].y);
}
const at=T=>{let s=TL[0];for(const q of TL)if(q.T<=T)s=q;const q=T-s.T;return{s,q,ts:s.ts+q*s.r}};

/* ── 어느 시각이든 상태를 기록에서 바로 구한다 ── */
function state(ts){
  const n=R.units.length,S={hp:R.units.map(u=>u.max),lag:R.units.map(u=>u.max),ko:Array(n).fill(-1),hitT:Array(n).fill(-9),atk:Array(n).fill(null),pow:{},gauge:[0,0],gr:[-1,-1],grT:[-9,-9],rage:[-1,-1],pet:[0,0],weak:[-1,-1]};
  for(const e of R.log){if(e.t>ts)break;
    if(e.ty==='hp'){S.hp[e.u]=e.hp;if(!e.heal)S.hitT[e.u]=e.t}else if(e.ty==='ko')S.ko[e.u]=e.t;else if(e.ty==='atk')S.atk[e.u]=e;
    else if(e.ty==='skill'){if(e.on)S.pow[e.u]=e.t}else if(e.ty==='petal')S.pet[e.team]=e.n;else if(e.ty==='fall')S.pet[e.team]=0;else if(e.ty==='weak')S.weak[e.team]=e.until;else if(e.ty==='gauge')S.gauge[e.team]=e.n;else if(e.ty==='groggy'){S.gr[e.team]=e.until;S.grT[e.team]=e.t}else if(e.ty==='rage')S.rage[e.team]=e.t;
    if(e.ty==='hp'&&e.t<ts-.45)S.lag[e.u]=e.hp}
  S.pct=[0,1].map(t=>{let a=0,b=0,l=0;R.units.forEach((u,i)=>{if(u.team===t){a+=S.hp[i];l+=S.lag[i];b+=u.max}});return[a/b,l/b]});S.tsN=Math.min(ts,R.end);return S}

/* ── 글자 ── */
function txt(s,x,y,f,c,al='center',st=0,sc='rgba(6,8,24,.92)'){g.font=f;g.textAlign=al;g.textBaseline='alphabetic';if(st){g.lineJoin='round';g.lineWidth=st;g.strokeStyle=sc;g.strokeText(s,x,y)}g.fillStyle=c;g.fillText(s,x,y)}
const fit=(s,px,max,fam,w=900)=>{g.font=`${w} ${px}px ${fam}`;const m=g.measureText(s).width;return m>max?px*max/m:px};
const add=fn=>{g.save();g.globalCompositeOperation='lighter';fn();g.restore()};
const orb=(im,x,y,r,a=1,ry=r)=>{g.globalAlpha=cl(a);g.drawImage(im,x-r,y-ry,r*2,ry*2);g.globalAlpha=1};

/* ── 이펙트 그림 ── mix: 그림에 계산한 흐름을 입힌 영상(m-*) · calc: 전부 계산한 영상(v-*) · art: 그림 한 장(p-*). 오라와 반사는 mix에서도 v-*를 쓴다 */
const VM={fire:[24,4],dark:[24,4],light:[24,4],water:[24,4],earth:[24,4],wind:[24,4],reflect:[20,5],'buff-b':[24,6],'buff-f':[24,6],'debuff-b':[24,6],'debuff-f':[24,6]};let vfx='mix';
function cell(n,k,x,y,w,c=g,pre='v-'){const im=IMG[pre+n],m=VM[n];if(!im)return;const rows=Math.ceil(m[0]/m[1]),cw=im.width/m[1],ch=im.height/rows;k=((Math.floor(k)%m[0])+m[0])%m[0];c.drawImage(im,k%m[1]*cw,Math.floor(k/m[1])*ch,cw,ch,x,y,w,w*ch/cw)}
const scr=(k,x,y,w,h,a=1,fl=0,c=g)=>{if(!IMG[k]||a<=0)return;c.save();c.globalCompositeOperation='screen';c.globalAlpha=cl(a);c.translate(x,y);if(fl)c.scale(-1,1);c.drawImage(IMG[k],-w/2,-h/2,w,h);c.restore()};
function bolt(el,x,y,ang,w,a,T,c=g){c.save();c.globalAlpha=cl(a);c.translate(x,y);c.rotate(ang);if(Math.cos(ang)<0)c.scale(1,-1);if(vfx!=='art')cell(el,T*26,-w*.72,-w*.203,w,c,vfx==='mix'?'m-':'v-');else{c.globalCompositeOperation='screen';const im=IMG['p-'+el];if(im)c.drawImage(im,-w*.78,-w/6,w,w/3)}c.restore()}
function aura(n,half,x,y,h,a,T,c=g){ // 뒤쪽 절반은 몸 뒤, 앞쪽 절반은 몸 앞에 그려 몸을 감싼다
  c.save();c.globalAlpha=cl(a);if(vfx!=='art'){const w=h*1.3;cell(n+(half?'-f':'-b'),T*24,x-w*.44,y-w*(372/304)*.862,w*.88,c)}else if(half){c.globalCompositeOperation='screen';const z=h*1.32,q=1+.03*Math.sin(T*6);const im=IMG['p-'+n];if(im)c.drawImage(im,x-z*.46,y-z*.88*q,z*.92,z*q)}c.restore()}
function guard(x,y,h,d,q,c=g){c.save();c.translate(x,y);c.scale(-d,1);if(vfx!=='art'){const S=h*1.75;cell('reflect',Math.min(19,q*20),-S*.79,-S/2,S,c)}else{const S=h*1.25*(.8+.2*eo(q*4));c.globalCompositeOperation='screen';c.globalAlpha=1-cl((q-.5)/.5);if(IMG['p-reflect'])c.drawImage(IMG['p-reflect'],-S*.72,-S*.47,S,S)}c.restore()}

/* ── 편린 한 명 ── */
function where(i,ts,S){ // 돌진·반동까지 넣은 실제 위치
  const u=R.units[i],p=PX(i,ts),e=S.atk[i];let x=p.x,y=p.y,lift=0,rush=0;
  if(e&&ts<e.hit+.34){const o=PX(e.o,ts),d=u.team?-1:1;
    if(C[u.k].atk==='P'){const a=ts<e.hit?eio((ts-e.t)/(e.hit-e.t)):1-eio((ts-e.hit-.06)/.28);x=lerp(p.x,o.x-d*135,a);y=lerp(p.y,o.y+2,a);lift=Math.sin(a*Math.PI)*46;rush=ts<e.hit?1-a*.4:0}
    else{const a=cl((ts-e.t)/.16)*(1-cl((ts-e.hit)/.3));lift=a*20;x+=d*a*22}}
  const h=ts-S.hitT[i];if(h>=0&&h<.26)x-=(u.team?-1:1)*Math.sin(h/.26*Math.PI)*20;
  return{x,y,lift,rush,s:p.s}}
function unit(i,ts,S,T,q){
  const u=R.units[i],sp=spr(u),d=u.team?-1:1,ko=S.ko[i];let P=where(i,ts,S);
  let enter=1;if(q.k==='intro'){enter=eo((T-.3-u.r*.16-u.c*.08)/.75);P.x-=d*(1-enter)*900}
  const s=P.s*(S.pow[i]!=null?1.09:1),w=sp.w*s,h=sp.h*s,gr=ts<S.gr[u.team]&&ko<0;
  if(q.k==='last'&&u.team&&q.q1>.5&&q.q1<1.8)return;
  if(ko>=0){ // 편린이 부서져 흩어진다
    const a=(ts-ko+(q.k==='last'?q.q1*2.2:0))/1.25;if(a>1)return;const nx=8,ny=11,fw=sp.w/nx,fh=sp.h/ny,im=a<.16?sp.wh:sp.c;
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const k=hs(i*97+x,y+3),b=cl((a-.1-k*.25-(ny-y)/ny*.12)/.6);if(b>=1)continue;const m=b*b;
      g.globalAlpha=1-b;const dx=(x-nx/2+.5+(k-.5)*3)*m*52-d*m*70,dy=-m*(130+k*210);g.save();g.translate(P.x-w/2+(x+.5)*fw*s+dx,P.y-h+sp.P*s+(y+.5)*fh*s+dy);g.rotate((k-.5)*m*5);const z=s*(1-b*.55);g.drawImage(im,x*fw,y*fh,fw,fh,-fw*z/2,-fh*z/2,fw*z+.6,fh*z+.6);g.restore()}
    g.globalAlpha=1;return}
  // 그림자와 팀 색 바닥빛
  g.save();g.globalAlpha=.55*enter;g.drawImage(soft('#000010'),P.x-w*.42,P.y-26*s,w*.84,52*s);g.restore();
  add(()=>orb(soft(TC[u.team]),P.x,P.y,w*.46,.42*enter,30*s));
  const on_=S.pow[i]!=null;if(gr)aura('debuff',0,P.x,P.y+4,h,.95,T);
  if(S.pow[i]!=null){const pu=.8+.2*Math.sin(T*7),c=SKC[u.k];if(IMG.buff){g.save();g.globalCompositeOperation='screen';g.globalAlpha=.9;g.translate(P.x,P.y-6);g.scale(1,.34);g.rotate(T*.5);const R0=w*.72;g.drawImage(IMG.buff,-R0,-R0,R0*2,R0*2);g.restore()}
    add(()=>{orb(soft(c),P.x,P.y-h*.45,h*.72,.42*pu);for(let j=0;j<5;j++){const a=(T*.75+hs(j,i))%1;orb(glow(c),P.x+(hs(j,7)-.5)*w*.95,P.y-a*h*1.05,9*(1-a)+3,(1-a)*.9)}});aura('buff',0,P.x,P.y+4,h,cl((ts-S.pow[i])/.3+(q.k==='cut'?0:.2)),T)}
  if(u.id===103)petals(P,h,S.pet[u.team],T,0);
  if(u.id===22&&q.k!=='intro'&&q.k!=='res'){const n=R.log.find(e=>e.ty==='atk'&&e.u===i&&e.hit>ts),v=n?cl(1-(n.hit-ts)/6):0;if(v>0)add(()=>{const x=P.x+d*52*s,y=P.y-h*.78;orb(glow('#ffe698'),x,y,(16+78*v*v)*s,.35+.6*v);orb(soft('#ffe698'),P.x,P.y,w*(.3+.4*v),.7*v,34*s);for(let j=0;j<8;j++){const a=(T*.9+j/8)%1,r=(1-a)*130*s,z=j*.785+T;orb(glow('#fff2c0'),x+Math.cos(z)*r,y+Math.sin(z)*r,5*s,v*a)}})}
  if(S.rage[u.team]>=0)add(()=>orb(soft('#ff2a3d'),P.x,P.y-h*.4,h*.56,.34+.16*Math.sin(T*9+i)));
  const br=1+Math.sin(T*2.6+i*1.7)*.012,rot=gr?Math.sin(T*3+i)*.05+d*.07:P.rush*d*.13;
  if(P.rush>0)for(let j=3;j>0;j--){g.globalAlpha=.16*(4-j)/2;g.drawImage(sp.c,P.x-w/2-d*j*52,P.y-h+sp.P*s-P.lift,w,h)}g.globalAlpha=1;
  g.save();g.translate(P.x,P.y+sp.P*s-P.lift);g.rotate(rot);g.scale(1/Math.sqrt(br),br);g.drawImage(sp.c,-w/2,-h,w,h);
  if(gr){g.globalAlpha=.32;g.globalCompositeOperation='source-atop';g.globalCompositeOperation='multiply';g.globalAlpha=1;g.globalCompositeOperation='source-over'}
  const f=ts-S.hitT[i];if(f>=0&&f<.13){g.globalAlpha=(1-f/.13)*.8;g.drawImage(sp.wh,-w/2,-h,w,h)}g.restore();g.globalAlpha=1;
  if(u.id===103)petals(P,h,S.pet[u.team],T,1);
  if(on_)aura('buff',1,P.x,P.y+4,h,.8,T);if(gr)aura('debuff',1,P.x,P.y+4,h,.52,T);
  if(gr)add(()=>{for(let j=0;j<4;j++){const a=T*4+j*TAU/4;orb(glow('#ffe27a'),P.x+Math.cos(a)*66*s,P.y-h*.93+Math.sin(a)*17*s,16*s,.95)}})}
function plate(i,S,T,q,ts){ // 발밑 이름과 체력바
  if(q.k==='last'&&q.q1<3.3)return;
  if(S.ko[i]>=0)return;const u=R.units[i],p=PX(i,ts);const a=q.k==='intro'?cl((T-1.6)/.5):1;if(a<=0)return;
  const w=176,x=p.x-w/2,y=p.y+12;g.save();g.globalAlpha=a;g.fillStyle='rgba(6,9,28,.86)';g.fillRect(x-3,y-3,w+6,22);
  g.fillStyle='#fff';g.fillRect(x,y,w*S.lag[i]/u.max,16);const v=S.hp[i]/u.max;g.fillStyle=v<.3?'#ffb02e':TC[u.team];g.fillRect(x,y,w*v,16);
  const ic=IMG['el-'+u_el(u)];const f=`800 ${fit(C[u.k].n,29,190,SANS)}px ${SANS}`;txt(C[u.k].n,p.x+16,y+47,f,'#fff','center',7);if(ic){g.font=f;const m=g.measureText(C[u.k].n).width;g.drawImage(ic,p.x+16-m/2-36,y+21,32,32)}g.restore()}
const u_el=u=>C[u.k].el.toLowerCase();

/* ── 공격과 타격 ── */
function fx(ts,S){
  for(const e of R.log){if(e.t>ts)break;
    if(e.ty==='atk'&&C[R.units[e.u].k].atk==='M'&&ts<e.hit){const u=R.units[e.u],a=PX(e.u,ts),b=PX(e.o,ts),d=u.team?-1:1,q=(ts-e.t)/(e.hit-e.t),c=EC[C[u.k].el],ha=C[u.k].h*a.s,hb=C[R.units[e.o].k].h*b.s;
      const at=z=>[lerp(a.x+d*70,b.x-d*30,z),lerp(a.y-ha*.55,b.y-hb*.5,z)-Math.sin(z*Math.PI)*(40+hs(e.id)*70)],z=Math.pow(q,1.15),A=at(z),B=at(z+.02);
      bolt(C[u.k].el.toLowerCase(),A[0],A[1],Math.atan2(B[1]-A[1],B[0]-A[0]),(e.sp?760:e.crit?600:440)*a.s**.5*(.45+.55*eo(q*2.2)),q/.12,ts+hs(e.id)*3);
      add(()=>{if(q<.45)orb(glow(c),a.x+d*70,a.y-ha*.55,60*(1-q),.7-q)})}
    if(e.ty==='dmg'&&ts-e.t<1.05){const k=R.by[e.id],u=R.units[k.u],o=R.units[e.o],b=PX(e.o,ts),q=ts-e.t,ho=C[o.k].h*b.s,x=b.x,y=b.y-ho*.5,c=EC[C[u.k].el],d=u.team?-1:1,big=e.crit?1.55:1;
      if(q<.4)add(()=>{const z=q/.4,art=C[u.k].atk==='M'&&IMG['fx-'+C[u.k].el];if(!art)orb(glow(e.crit?'#ffd36b':c),x,y,(70+150*eo(z))*big,(1-z)*.95);
        if(C[u.k].atk==='P'){const r=(120+30*z)*big;g.save();g.translate(x,y);g.rotate((hs(e.id)-.5)*1.4-d*.35);g.scale(d,1);g.beginPath();g.arc(-r*.35,0,r,-1.15,1.15*eo(z*2.4)*2-1.15);g.arc(-r*.62,0,r*1.07,1.0*eo(z*2.4)*2-1.0,-1.0,true);g.fillStyle='rgba(255,255,255,'+(1-z)+')';g.fill();g.restore()}
        else if(IMG['fx-'+C[u.k].el]){const im=IMG['fx-'+C[u.k].el],w=(95+95*eo(z*1.6))*(e.crit?1.4:1);g.save();g.globalCompositeOperation='screen';g.translate(x,y);g.rotate(hs(e.id,3)*TAU);g.globalAlpha=1-z*z;g.drawImage(im,-w,-w,w*2,w*2);g.restore()}
        else{g.beginPath();g.ellipse(x,y,(40+130*eo(z))*big,(30+100*eo(z))*big,0,0,TAU);g.lineWidth=9*(1-z);g.strokeStyle=rgba(c,1-z);g.stroke()}
        const n=e.crit?16:9;for(let j=0;j<n;j++){const a=hs(e.id,j)*TAU,r0=(24+eo(z)*(110+hs(j,e.id)*120)*big),l=(34*(1-z)+4)*big;g.beginPath();g.moveTo(x+Math.cos(a)*r0,y+Math.sin(a)*r0*.85);g.lineTo(x+Math.cos(a)*(r0+l),y+Math.sin(a)*(r0+l)*.85);g.lineWidth=(e.crit?6:4)*(1-z);g.strokeStyle=e.crit?'#ffeec0':c;g.stroke()}})}}
  for(const e of R.log){if(e.t>ts)break;const q=ts-e.t;
    if(e.ty==='reflect'&&q<.7){const p=PX(e.u,ts),t=R.units[e.u].team,h=C[R.units[e.u].k].h*p.s;if(S.ko[e.u]<0)guard(p.x+(t?-1:1)*h*.12,p.y-h*.5,h,t?-1:1,q/.7)}
    if(e.ty==='hp'&&e.heal&&q<1&&S.ko[e.u]<0){const p=PX(e.u,ts),h=C[R.units[e.u].k].h*p.s*1.3;scr('p-heal',p.x,p.y-h*.41-q*14,h,h,Math.sin(cl(q)*Math.PI)*1.1)}
    if(e.ty==='ko'&&q<1.5){const p=PX(e.u,ts),h=C[R.units[e.u].k].h*p.s*1.7;scr('p-dissolve',p.x+(e.team?-1:1)*-h*.1,p.y-h*.36-q*60,h,h,Math.sin(cl(q/1.5)*Math.PI)*1.2,e.team===0)}
    if(e.ty==='groggy'&&q<.75){const z=420*(.6+.5*back(q/.22))+q*60;scr('p-break',e.team?1440:480,590,z,z,1-cl((q-.4)/.35))}
    if(e.ty==='save'&&q<1){const p=PX(e.u,ts),h=C[R.units[e.u].k].h*p.s*1.5;scr('p-shield',p.x,p.y-h*.36,h*(.8+.2*eo(q*4)),h*(.8+.2*eo(q*4)),1.1*(1-cl((q-.6)/.4)))}
    if(e.ty==='fall'&&q<2){const i=R.units.findIndex(u=>u.team===e.team&&u.id===103);if(i>=0)shed(PX(i,ts),e.n,q)}
    if(e.ty==='charm'&&ts<e.until+.5)charm(e,q,ts,S);
    if(e.ty==='skill'&&e.cut&&q<.6){const p=PX(e.u,ts);ring(p.x,p.y,q/.6,900)}}}
const ring=(x,y,q,w)=>{const z=w*(.25+.9*eo(q));scr('p-shock',x,y,z,z,1-q*q)};
function nums(ts){
  for(const e of R.log){if(e.t>ts)break;if(e.ty!=='dmg'&&e.ty!=='reflect')continue;const q=ts-e.t;if(q>1.05)continue;const o=R.units[e.o],b=PX(e.o,ts),id=e.id??Math.round(e.t*20)+7,ho=C[o.k].h*b.s;
    const x=cl(b.x+[-66,70,-52,58][e.ln]+(hs(id,5)-.5)*16,e.crit?190:110,W-(e.crit?190:110)),y=b.y-ho*.62-[0,46,104,150][e.ln]-eo(q/.8)*46,z=e.crit?.55+back(q/.2)*.45:.7+back(q/.14)*.3,a=1-cl((q-.7)/.35);
    g.save();g.globalAlpha=a;g.translate(x,y);g.scale(z,z);
    if(e.ty==='reflect'){txt('반사 '+e.d.toLocaleString(),0,0,`800 34px ${SANS}`,'#bfffe0','center',8)}
    else if(e.crit){const sk=R.by[e.id]&&R.by[e.id].sp;txt(e.d.toLocaleString(),0,0,`italic 800 104px ${NUM}`,'#ffd24a','center',16,'rgba(70,12,0,.95)');txt(sk?'스킬 피해':'치명타',0,-86,`900 36px ${SERIF}`,'#fff','center',9,'rgba(70,12,0,.95)')}
    else txt(e.d.toLocaleString(),0,0,`italic 800 60px ${NUM}`,'#fff','center',11);
    g.restore()}
  for(const e of R.log){if(e.t>ts)break;if(e.ty!=='ko')continue;const q=ts-e.t;if(q>1.2||e.t>=R.end-.001)continue;const p=PX(e.u,ts);g.save();g.globalAlpha=1-cl((q-.8)/.4);g.translate(p.x,p.y-C[R.units[e.u].k].h*p.s*.45);const z=lerp(2.2,1,eo(q/.16));g.scale(z,z);g.rotate(-.08);txt('K.O.',0,30,`italic 800 128px ${NUM}`,'#fff','center',18,TD[e.team]);g.restore()}}

/* ── 스킬 이름표: 컷인이 없는 스킬은 머리 위에 짧게 알린다 ── */
function toasts(ts){for(const e of R.log){if(e.t>ts)break;if(e.ty!=='skill'||e.cut||ts-e.t>1.7)continue;const q=ts-e.t,p=PX(e.u,ts),h=C[R.units[e.u].k].h*p.s;g.save();g.globalAlpha=cl(q/.12)*(1-cl((q-1.35)/.35));g.font=`900 38px ${SERIF}`;const w=g.measureText(e.name).width+44,x=cl(p.x,w/2+16,W-w/2-16);g.translate(x,p.y-h-26-eo(q/.3)*18);const z=lerp(1.4,1,eo(q/.18));g.scale(z,z);g.fillStyle='rgba(8,8,30,.86)';g.fillRect(-w/2,-38,w,54);g.fillStyle=TC[e.team];g.fillRect(-w/2,16,w,4);txt(e.name,0,2,`900 38px ${SERIF}`,'#ffe9a8');g.restore()}}

/* ── 엘리제아: 꽃잎과 매혹 ── */
let PT;function petal(){if(PT)return PT;PT=mk(72,72);const c=PT.getContext('2d'),L=c.createLinearGradient(36,4,36,68);L.addColorStop(0,'#ffd3df');L.addColorStop(.45,'#ff6f9b');L.addColorStop(1,'#b5123f');c.fillStyle=L;c.beginPath();c.moveTo(36,68);c.bezierCurveTo(4,50,2,16,24,6);c.quadraticCurveTo(32,3,36,12);c.quadraticCurveTo(40,3,48,6);c.bezierCurveTo(70,16,68,50,36,68);c.fill();c.strokeStyle='rgba(255,235,242,.55)';c.lineWidth=1.6;c.beginPath();c.moveTo(36,62);c.quadraticCurveTo(31,38,36,18);c.stroke();return PT}
const leaf=(x,y,z,r,f,a)=>{if(a<=0)return;g.save();g.globalAlpha=cl(a);g.translate(x,y);g.rotate(r);g.scale(Math.cos(f)*.85+.15*Math.sign(Math.cos(f)||1),1);g.drawImage(petal(),-z/2,-z/2,z,z);g.restore()};
function petals(p,h,n,T,front){ // 모은 꽃잎만큼 몸을 감아 돈다
  const m=n<=0?0:4+Math.round(n/1000*56);for(let j=0;j<m;j++){const w=T*(.9+hs(j,2)*.7)+j*2.399,y0=hs(j,3),r=h*(.34+.20*hs(j,4)),s=Math.sin(w);if((s>0)!==!!front)continue;leaf(p.x+Math.cos(w)*r,p.y-h*(.06+.92*((y0+T*.05)%1))+s*r*.22,(15+14*hs(j,5))*(1+.28*s),w*1.3+j,T*3+j,front?.95:.6)}
  if(front&&n>=1000)add(()=>orb(soft('#ff4f8f'),p.x,p.y-h*.45,h*.7,.4+.12*Math.sin(T*8)))}
function shed(p,n,q){const m=8+Math.round(n/1000*70),h=360*p.s;for(let j=0;j<m;j++){const a=hs(j,11)*TAU,v=120+330*hs(j,12),x=p.x+Math.cos(a)*v*eo(q*1.4)+Math.sin(q*4+j)*18,y0=p.y-h*(.2+.7*hs(j,13)),y=Math.min(p.y+30*hs(j,14),y0-120*Math.sin(cl(q*1.5)*Math.PI*.5)*hs(j,15)+520*q*q*(.5+hs(j,16)*.6));leaf(x,y,20+16*hs(j,17),q*4+j,q*6+j,1-cl((q-1.4)/.6))}}
function charm(e,q,ts,S){ // 매혹: 꽃잎 바람이 상대에게 번진다. 거울 방패가 있으면 튕겨 되돌아온다
  const a=PX(e.u,ts),ha=C[R.units[e.u].k].h*a.s,out=cl((ts-e.until)/.5),live=1-out,rf=e.by>=0,to=rf?e.team:1-e.team,M=rf?PX(e.by,ts):null,hm=rf?C[R.units[e.by].k].h*M.s:0,ct=rf?.95:.35;
  add(()=>{orb(soft('#ff4f8f'),a.x,a.y-ha*.5,ha*(.45+.3*eo(q*2)),.42*live);if(q<.7){const k=eo(q/.7),d=R.units[e.u].team?-1:1;orb(soft('#ff5f98'),a.x+d*620*k,a.y-ha*.45,240+260*k,.5*(1-q/.7),170+150*k)}});
  const fly=(x0,y0,x1,y1,s,d,sd)=>{for(let j=0;j<30;j++){const z=cl((q-s-hs(j,sd)*.22)/d);if(z<=0||z>=1)continue;const k=eio(z);leaf(lerp(x0,x1+(hs(j,sd+1)-.5)*300,k),lerp(y0,y1+(hs(j,sd+2)-.5)*220,k)-Math.sin(z*Math.PI)*(60+170*hs(j,sd+3)),24+18*hs(j,sd+4),z*7+j,z*9+j,Math.sin(z*Math.PI)*1.6)}};
  if(rf){fly(a.x,a.y-ha*.5,M.x,M.y-hm*.5,0,.42,21);if(q>.32&&q<1.15){const t=R.units[e.by].team;guard(M.x+(t?-1:1)*hm*.16,M.y-hm*.5,hm*1.5,t?-1:1,(q-.32)/.83);add(()=>orb(glow('#ffc0dc'),M.x,M.y-hm*.5,260*(1-cl((q-.32)/.3)),1))}fly(M.x,M.y-hm*.5,a.x,a.y-ha*.5,.5,.5,41)}
  R.units.forEach((u,i)=>{if(u.team!==to||S.ko[i]>=0)return;const p=PX(i,ts),h=C[u.k].h*p.s,v=cl((q-ct)/.3)*live;if(v<=0)return;if(!rf)fly(a.x,a.y-ha*.5,p.x,p.y-h*.5,0,.55,51+i*7);
    add(()=>{orb(soft('#e8266f'),p.x,p.y-h*.45,h*.55,(.26+.08*Math.sin(ts*9+i))*v);orb(soft('#ff3f86'),p.x,p.y,h*.55,.8*v,h*.13)});for(let j=0;j<7;j++){const w=ts*2.2+j*.9+i;leaf(p.x+Math.cos(w)*h*.36,p.y-h*(.12+.8*((hs(j,i+3)+ts*.22)%1)),19,w,ts*5+j,v)}})}

/* ── 위쪽 정보 ── */
function hud(S,T,q){
  const a=q.k==='intro'?cl((T-3.9-HOLD)/.5):q.k==='res'?1-cl(q.q0/.4):q.k==='last'?1-cl(q.q0/.3)+cl((q.q0-4.3)/.4):1;if(a<=0)return;g.save();g.globalAlpha=a;g.translate(0,(1-a)*-40);
  const gr=g.createLinearGradient(0,0,0,250);gr.addColorStop(0,'rgba(5,8,28,.92)');gr.addColorStop(1,'rgba(5,8,28,0)');g.fillStyle=gr;g.fillRect(0,0,W,250);
  for(const t of[0,1]){g.save();if(t){g.translate(W,0);g.scale(-1,1)}const x=70,y=82,w=730,h=34,k=16,bar=(v,c)=>{if(v<=0)return;const l=w*(1-v);g.beginPath();g.moveTo(x+l,y);g.lineTo(x+w,y);g.lineTo(x+w-k,y+h);g.lineTo(x+l-k,y+h);g.fillStyle=c;g.fill()};
    bar(1,'rgba(255,255,255,.16)');bar(S.pct[t][1],'#fff');const L=g.createLinearGradient(0,y,0,y+h);L.addColorStop(0,TC[t]);L.addColorStop(1,TD[t]);bar(S.pct[t][0],S.rage[t]>=0?'#ff3148':L);
    for(let j=0;j<PVP.RULE.groggyCrits;j++){const px=x+w-k*2-8-j*29,py=y+h+27;g.beginPath();g.moveTo(px,py-12);g.lineTo(px+12,py);g.lineTo(px,py+12);g.lineTo(px-12,py);g.closePath();g.fillStyle=j<S.gauge[t]?'#ffd24a':'rgba(255,255,255,.24)';g.fill()}
    g.restore();const X=v=>t?W-v:v,al=t?'right':'left',ar=t?'left':'right';
    const nf=`900 ${fit(MAN[t],54,300,SERIF)}px ${SERIF}`;txt(MAN[t],X(60),66,nf,'#fff',al);g.font=nf;const nw=g.measureText(MAN[t]).width;txt(NAME[t],X(60+nw+20),64,`800 ${fit(NAME[t],34,540-nw,SANS)}px ${SANS}`,t?'#ffb0a6':'#a9d6ff',al);
    const v=S.pct[t][0];txt((v>0?Math.max(1,Math.round(v*100)):0)+'%',X(794),66,`italic 800 46px ${NUM}`,'#fff',ar);
    const wk=q.k!=='intro'&&S.weak[t]>0&&S.tsN<S.weak[t]&&S.tsN>=S.gr[t]&&S.gr[t]>0;txt(wk?'약점 노출':'그로기',X(764-PVP.RULE.groggyCrits*29),y+h+37,`${wk?800:700} 28px ${SANS}`,wk?'#ff9d5c':'#e6ebfa',ar);
    if(R.units.some((u,i)=>u.team===t&&u.id===103&&S.ko[i]<0)){const X0=X(66);leaf(X0,y+h+72,30,.3,0,1);txt('꽃잎 '+S.pet[t].toLocaleString()+(S.pet[t]>=1000?' · 만개':''),X(90),y+h+82,`700 28px ${SANS}`,'#ffb3cb',al)}
    const al5=R.units.filter((u,i)=>u.team===t&&S.ko[i]<0).length;txt('남은 편린 '+al5,X(54),y+h+37,`700 28px ${SANS}`,'#e6ebfa',al)}
  txt(lbl(),960,52,`900 38px ${SERIF}`,'#fff');txt(M.score.join(' : '),960,122,`italic 800 76px ${NUM}`,'#ffd36b');{const lf=Math.max(0,Math.ceil(PVP.RULE.limit-S.tsN));txt('남은 시간 '+lf+'초',960,170,`800 ${lf<=20?42:34}px ${SANS}`,lf<=20?'#ff8a7a':'#fff')}g.restore()}

/* ── 큰 알림: 그로기, 광폭화 ── */
function banner(ts){let L=null;for(const e of R.log){if(e.t>ts)break;if((e.ty==='groggy'||e.ty==='rage')&&ts-e.t<1.3)L=e}if(!L)return;const q=ts-L.t,a=1-cl((q-.95)/.35),t=L.team,x=t?1440:480;
  g.save();g.globalAlpha=a;const z=lerp(1.7,1,eo(q/.18));g.translate(x,300);g.scale(z,z);txt(L.ty==='rage'?'광폭화':'그로기',0,0,`900 104px ${SERIF}`,L.ty==='rage'?'#ff4d5e':'#ffd24a','center',18);txt(L.ty==='rage'?'팀 체력 30% 이하 · 피해 +20%':'치명타 8번 누적 · 2.5초 동안 공격 불가',0,48,`700 29px ${SANS}`,'#fff','center',9);g.restore()}

/* ── 컷인 ── */
function cutin(e,q){
  const c=SKC[e.k],d=e.team?-1:1,i=eo(q/.2),o=eio((q-CUT+.24)/.24),a=i*(1-o);
  g.fillStyle=`rgba(4,5,20,${.74*a})`;g.fillRect(0,0,W,H);
  const y0=610,hh=250*a,sl=90*d;g.save();const off=-d*(1-i)*W+d*o*W*.6;g.translate(off,0);
  const band=()=>{g.beginPath();g.moveTo(-1200,y0-hh+sl);g.lineTo(W+1200,y0-hh-sl);g.lineTo(W+1200,y0+hh-sl);g.lineTo(-1200,y0+hh+sl);g.closePath()};
  g.save();band();g.clip();const L=g.createLinearGradient(e.team?W:0,0,e.team?0:W,0);L.addColorStop(0,rgba(c,1));L.addColorStop(.42,rgba(c,.5));L.addColorStop(1,'#0a0a24');g.fillStyle='#0a0a24';g.fillRect(-1200,0,W+2400,H);const art=IMG['cut-'+C[e.k].el];
  if(art){g.save();if(e.team){g.translate(W,0);g.scale(-1,1)}g.translate(W/2,y0);g.rotate(-Math.atan(180/(W+2400)));const aw=W*1.12,ah=560;g.drawImage(art,-aw/2+30-q*30,-ah/2,aw,ah);g.restore()}
  else{g.fillStyle=L;g.fillRect(-1200,0,W+2400,H)}
  g.globalCompositeOperation='lighter';for(let j=0;j<46;j++){const y=y0-330+hs(j,1)*660,l=260+hs(j,2)*760,sp=2600+hs(j,3)*3800,x=((hs(j,4)*3400+q*sp)%3400)-800;g.fillStyle=`rgba(255,255,255,${.05+hs(j,5)*.16})`;g.fillRect(d>0?x:W-x-l,y,l,2+hs(j,6)*5)}
  orb(soft('#ffffff'),e.team?1430:490,y0-20,560,.42);g.restore();
  const edge=s=>{g.lineWidth=7;g.strokeStyle='#fff';g.beginPath();g.moveTo(-1200,y0+s*hh+sl);g.lineTo(W+1200,y0+s*hh-sl);g.stroke()};edge(-1);   // 위쪽 선은 인물보다 먼저 그려 뒤로 지나가게 한다
  // 인물: 띠 위로는 튀어나오고 아래는 띠에 잘린다
  g.save();g.beginPath();g.moveTo(-1200,-200);g.lineTo(W+1200,-200);g.lineTo(W+1200,y0+hh-sl);g.lineTo(-1200,y0+hh+sl);g.closePath();g.clip();
  const im=IMG[e.k],ph=1010,pw=im.width*ph/im.height,px=(e.team?1430:490)+d*(-70+q*34),py=y0-ph*.47;g.translate(px,py);const fl=flip(e.k,e.team);if(fl)g.scale(-1,1);
  g.globalAlpha=.4;g.drawImage(im,-pw/2-60*d*(fl?-1:1),0,pw,ph);g.globalAlpha=1;g.drawImage(im,-pw/2,0,pw,ph);g.restore();
  edge(1);
  g.restore();
  const tq=q-.2;if(tq<=0||a<=0)return;g.save();g.globalAlpha=1-o;const x=e.team?660:1260,u=C[e.k];
  g.translate(x,y0);g.rotate(-d*.04);
  g.save();g.globalAlpha*=eo(tq/.2);txt(u.e+' '+u.n,0,-112,`700 46px ${SANS}`,'#fff','center',8);g.restore();
  const s1=e.name,px1=fit(s1,176,930,SERIF),z=lerp(1.9,1,eo((tq-.08)/.2));if(tq>.08){g.save();g.globalAlpha*=cl((tq-.08)/.1);g.scale(z,z);txt(s1,0,px1*.36-18,`900 ${px1}px ${SERIF}`,'#fff','center',20,'rgba(8,4,26,.9)');g.restore()}
  if(tq>.42){const z2=lerp(2.4,1,eo((tq-.42)/.16));g.save();g.globalAlpha*=cl((tq-.42)/.08);g.translate(0,142);g.save();g.scale(z2,z2);txt('발동!',0,0,`900 84px ${SERIF}`,'#ffe27a','center',14,'rgba(60,10,0,.9)');g.restore();txt(e.eff,0,64,`700 38px ${SANS}`,'#fff','center',9);g.restore()}
  g.restore();
  if(q<.12){g.fillStyle=`rgba(255,255,255,${(1-q/.12)*.8})`;g.fillRect(0,0,W,H)}}

/* ── 시작과 끝 ── */
function intro(T){
  if(T<.7){g.fillStyle=`rgba(3,5,18,${1-T/.7})`;g.fillRect(0,0,W,H)}
  const a=cl((T-1)/.35)*(1-cl((T-3.5-HOLD)/.35));if(a>0){g.save();g.globalAlpha=a;if(IMG.vs){const z=1.06-.04*cl((T-1)/2.5);g.drawImage(IMG.vs,960-960*z,540-540*z,W*z,H*z)}
    for(const t of[0,1]){const d=t?1:-1,x=960+d*lerp(900,520,eo((T-1)/.5));txt(NAME[t],x,330,`900 ${fit(NAME[t],72,640,SERIF)}px ${SERIF}`,'#fff','center',14,TD[t]);txt(MAN[t],x,500,`900 ${fit(MAN[t],156,700,SERIF)}px ${SERIF}`,'#fff','center',22,TD[t]);
      R.units.filter(u=>u.team===t).forEach((u,j)=>{const k=eo((T-1.7-j*.1)/.35),z=140,X=x-5*z/2+j*z,Y=590+(1-k)*40;if(k<=0)return;g.save();g.globalAlpha=a*k;g.fillStyle=t?'rgba(74,26,44,.82)':'rgba(22,48,95,.82)';g.fillRect(X+4,Y,z-8,z-8);face(u.id,X+4,Y,z-8);txt(C[u.k].n,X+z/2,Y+z+26,`700 ${fit(C[u.k].n,24,z-4,SANS)}px ${SANS}`,'#fff','center',6);g.restore()})}
    if(T>1.4){const z=lerp(3,1,eo((T-1.4)/.22));g.save();g.translate(960,470);g.scale(z,z);txt('VS',-6,24,`italic 800 210px ${NUM}`,'#ffd36b','center',22,'rgba(50,20,0,.95)');g.restore()}
    txt(lbl(),960,292,`900 60px ${SERIF}`,'#ffe9b8','center',12);g.restore()}
  if(T>3.95+HOLD){const q=T-3.95-HOLD,z=lerp(2.4,1,eo(q/.2));g.save();g.globalAlpha=1-cl((q-.75)/.3);g.translate(960,540);g.scale(z,z);txt('전투 개시',0,40,`900 170px ${SERIF}`,'#fff','center',24);g.restore()}}
function result(q,S){
  const t=R.win,a=eo(q/.5),d=t?-1:1;g.save();g.globalAlpha=a;if(IMG.victory)g.drawImage(IMG.victory,0,0,W,H);g.fillStyle='rgba(6,8,30,.34)';g.fillRect(0,0,W,H);g.restore();
  add(()=>orb(soft(TC[t]),t?1420:500,600,900,.5*a));
  let mv=0;R.units.forEach((u,i)=>{if(u.team===t&&(R.units[mv].team!==t||R.stats[i].dmg>R.stats[mv].dmg))mv=i});const k=R.units[mv].k,im=IMG[k],h=900,w=Math.min(im.width*h/im.height,860);
  g.save();g.globalAlpha=a;g.translate((t?1420:500)-d*(1-a)*300,150);if(flip(k,t))g.scale(-1,1);g.drawImage(im,-w/2,0,w,w*im.height/im.width);g.restore();
  const x=t?640:1280;g.save();g.globalAlpha=cl((q-.3)/.3);txt(lbl(),x,262,`900 46px ${SERIF}`,'#ffe9b8');txt(NAME[t],x,340,`900 62px ${SERIF}`,'#fff','center',12,TD[t]);
  const z=lerp(1.8,1,eo((q-.3)/.25));g.save();g.translate(x,470);g.scale(z,z);txt(MAN[t]+' 승리',0,24,`900 ${fit(MAN[t]+' 승리',136,1080,SERIF)}px ${SERIF}`,'#fff','center',20,TD[t]);g.restore();g.restore();
  if(q>.9){g.save();g.globalAlpha=cl((q-.9)/.3);if(R.judge){txt('시간 종료 · 판정승',x,560,`800 46px ${SANS}`,'#ffe9b8','center',8);txt('남은 편린 '+R.alive[0]+' : '+R.alive[1]+(R.alive[0]===R.alive[1]?'  ·  남은 체력 합계 '+R.pc.map(v=>Math.round(v*100)+'%').join(' : '):''),x,612,`700 32px ${SANS}`,'#fff','center',6)}txt(M.score.map((v,i)=>v+(i===t)).join(' : '),x,R.judge?716:672,`italic 800 ${R.judge?110:190}px ${NUM}`,'#ffd36b');
    {const v=M.score.map((v,i)=>v+(i===t)),f=!M.last?'':v[0]===v[1]?'최종 결과 무승부':NAME[v[0]>v[1]?0:1]+' 최종 승리';if(f)txt(f,x,980,`900 60px ${SERIF}`,'#ffe9b8','center',10)}
    txt('가장 많은 피해를 준 편린',x,772,`600 32px ${SANS}`,'#d5dcf2');txt(C[k].n+'  '+Math.round(R.stats[mv].dmg).toLocaleString(),x,830,`800 50px ${SANS}`,'#fff');g.restore()}}

/* ── 전투 기록: 누가 얼마나 때리고, 동료를 얼마나 도왔는가 ── */
const guardOf=x=>x.take+x.block+x.heal;   // 버틴 양 = 받아낸 피해 + 막아 준 피해 + 회복
const best=(r,f)=>r.stats.reduce((m,x,i)=>f(x)>f(r.stats[m])?i:m,0);
const TOP=[['최다 피해',x=>x.dmg],['최고 조력자',x=>x.sup],['가장 많이 버틴 편린',guardOf]];
function face(id,x,y,z){const im=IMG.faces,q=C[PVP.KEY[id]].q,w=im?im.width/12:0;if(im)g.drawImage(im,q%12*w,(q/12|0)*w,w,w,x,y,z,z)}
function record(q){const a=cl(q/.4);g.save();g.globalAlpha=a;g.fillStyle='rgba(7,9,32,.975)';g.fillRect(0,0,W,H);
  txt(lbl()+' 전투 기록',960,84,`900 60px ${SERIF}`,'#fff','center',0);
  TOP.forEach(([n,f],j)=>{const i=best(R,f),u=R.units[i],x=360+j*600,k=eo((q-.2-j*.12)/.4);g.save();g.globalAlpha=a*k;g.fillStyle=u.team?'#4a1a2c':'#16305f';g.fillRect(x-270,124,540,124);face(u.id,x-262,128,116);txt(n,x-130,170,`700 28px ${SANS}`,'#ffd98a','left');txt(C[u.k].n,x-130,204,`800 ${fit(C[u.k].n,32,200,SANS)}px ${SANS}`,'#fff','left');txt(Math.round(f(R.stats[i])).toLocaleString(),x-130,238,`italic 800 34px ${NUM}`,'#fff','left');g.restore()});
  const md=Math.max(...R.stats.map(x=>x.dmg),1),ms=Math.max(...R.stats.map(x=>x.sup),1);
  for(const t of[0,1]){const x0=t?990:60,L=R.units.map((u,i)=>i).filter(i=>R.units[i].team===t).sort((a,b)=>R.stats[b].dmg+R.stats[b].sup-R.stats[a].dmg-R.stats[a].sup);
    txt(MAN[t],x0,312,`900 46px ${SERIF}`,'#fff','left');g.font=`900 46px ${SERIF}`;txt(NAME[t],x0+g.measureText(MAN[t]).width+18,311,`800 32px ${SANS}`,TC[t],'left');txt(R.win===t?'승리':'패배',x0+870,312,`800 32px ${SANS}`,R.win===t?'#ffd36b':'#aab3d0','right');
    L.forEach((i,j)=>{const y=336+j*138,u=R.units[i],v=R.stats[i],k=eo((q-.5-j*.08)/.7),dead=R.log.some(e=>e.ty==='ko'&&e.u===i);g.globalAlpha=a*cl((q-.35-j*.08)/.25);g.fillStyle='rgba(255,255,255,.055)';g.fillRect(x0,y,870,126);face(u.id,x0+5,y+5,116);
      txt(C[u.k].n,x0+136,y+36,`800 ${fit(C[u.k].n,30,300,SANS)}px ${SANS}`,'#fff','left');if(dead)txt('쓰러짐',x0+858,y+35,`600 24px ${SANS}`,'#aab3d0','right');
      [[v.dmg,md,TC[t],'피해'],[v.sup,ms,'#ffcf5c','강화']].forEach(([n,m,c,l],z)=>{const Y=y+52+z*36;txt(l,x0+136,Y+22,`600 24px ${SANS}`,'#d5dcf2','left');g.fillStyle='rgba(255,255,255,.10)';g.fillRect(x0+196,Y,500,26);g.fillStyle=c;g.fillRect(x0+196,Y,500*n/m*k,26);txt(Math.round(n*k).toLocaleString(),x0+858,Y+25,`italic 800 34px ${NUM}`,'#fff','right')})})}
  g.globalAlpha=a;txt('강화 = 내 버프와 디버프 덕분에 동료가 더 넣은 피해',960,1062,`600 28px ${SANS}`,'#ffe2a0','center');g.restore()}

/* ── 최후의 편린 ── */
let BM;function beam(){if(BM)return BM;BM=mk(640,1080);const g=BM.getContext('2d'),x=320,y=974,L=g.createLinearGradient(0,0,0,y);L.addColorStop(0,'rgba(255,226,150,.34)');L.addColorStop(1,'rgba(255,214,130,.10)');g.globalCompositeOperation='lighter';g.fillStyle=L;g.globalAlpha=.075;
  for(let j=1;j<=26;j++){const w=j/26*1.12;g.beginPath();g.moveTo(x-46*w,0);g.lineTo(x+46*w,0);g.lineTo(x+265*w,y);g.ellipse(x,y,265*w,62*w,0,0,Math.PI);g.lineTo(x-265*w,y);g.closePath();g.fill()}return BM}
function spot(t,a,T){if(a<=0)return;const[x,y]=FP[t],f=1+.03*Math.sin(T*9+t);add(()=>{g.globalAlpha=cl(a*f*.8);g.drawImage(beam(),x-320,-60);g.globalAlpha=1;orb(soft('#ffd98a'),x,y,330,.95*a*f,84)})}   // 위에서 내려오는 빛기둥
function gold(T,lq){add(()=>{for(const t of[0,1]){if(t&&lq<1.8||lq<.55)continue;const[x,y]=FP[t];for(let j=0;j<44;j++){const v=.16+.22*hs(j,t+3),a=(T*v+hs(j,t+1))%1,r=60+190*hs(j,t+5),w=j*2.4+T*(.5+hs(j,8)),X=x+Math.cos(w)*r,Y=y+Math.sin(w)*r*.2-a*560,z=(2.5+5*hs(j,t+9))*(1-a*.5);orb(glow('#ffd36b'),X,Y,z*2.1,Math.sin(a*Math.PI)*(.65+.35*Math.sin(T*8+j)))}}})}
function lastTitle(q){if(q<.3)return;const w=t=>{const i=R.units.findIndex((u,i)=>u.team===t&&state(LA.at).ko[i]<0);return C[R.units[i].k]};
  for(const t of[0,1]){const s=t?1.95:.72,a=cl((q-s)/.15)*(1-cl((q-(t?2.95:1.7))/.12));if(a>0){const u=w(t);g.save();g.globalAlpha=a;const x=t?510:1410,z=lerp(1.35,1,eo((q-s)/.25));g.translate(x,560);g.scale(z,z);txt(NAME[t],0,-120,`900 50px ${SERIF}`,TC[t],'center',10);txt(u.n,0,30,`900 ${fit(u.n,150,760,SERIF)}px ${SERIF}`,'#fff','center',20,'rgba(6,6,20,.9)');txt(u.e,0,96,`700 38px ${SANS}`,'#ffe9b8','center',8);g.restore()}}
  if(q>3.3){const a=1-cl((q-4.55)/.3),z=lerp(1.9,1,eo((q-3.3)/.22));g.save();g.globalAlpha=a;g.translate(960,300);g.scale(z,z);txt('최후의 편린',0,40,`900 160px ${SERIF}`,'#ffe6a3','center',26,'rgba(40,18,0,.95)');g.restore()}}
function revTitle(q){const a=1-cl((q-1.6)/.4),z=lerp(2.8,1,eo(q/.17));g.save();g.globalAlpha=a;g.translate(960,400);g.rotate(-.05);g.scale(z,z);txt('역전!',0,60,`900 250px ${SERIF}`,'#fff','center',38,TD[R.win]);g.restore();if(q>.3){g.save();g.globalAlpha=a*cl((q-.3)/.12);txt(NAME[R.win],960,560,`900 66px ${SERIF}`,'#ffe27a','center',14);g.restore()}if(q<.14){g.fillStyle=`rgba(255,255,255,${(1-q/.14)*.85})`;g.fillRect(0,0,W,H)}}

/* ── 한 장면 그리기 ── */
function draw(T){
  const {s,q,ts}=at(T);s.q0=s.q1=q;if(s.k==='mo'&&s.e.sc){g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;MP.draw(s.e.sc,q);return}const S=state(ts);g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;
  const lq=LA&&LA.T!=null&&T>=LA.T?T-LA.T:-1,LK=s.k==='last';FN=lq>.45?1:0;   // lq: 최후의 편린이 시작된 뒤 흐른 시간
  let sx=0,sy=0,zm=1.015,cx=960,cy=640,ox=960,oy=640;if(s.k!=='cut'&&!LK)for(const e of R.log){if(e.t>ts)break;const w=ts-e.t;if(e.ty==='dmg'&&e.crit&&w<.3){sx+=Math.sin(w*90)*13*(1-w/.3);sy+=Math.cos(w*77)*9*(1-w/.3);if(FN)zm+=.05*(1-w/.3)}if(e.ty==='ko'&&w<.4){sx+=Math.sin(w*70)*18*(1-w/.4);zm+=.02*(1-w/.4)}}
  if(s.k==='slow')zm+=.09*eo(q/.5);if(s.k==='intro')zm+=.1*(1-eio(T/4));
  if(FN){if(LK){const k=lq<1.8?0:1,p=FP[k],w=eio((lq-3)/.55),u=R.units.findIndex((u,i)=>u.team===k&&S.ko[i]<0),hh=C[R.units[u].k].h*1.12*1.42,z=lerp(Math.min(2.3,950/hh)+.14*(lq<1.8?(lq-.5):(lq-1.8)),1.02,w);zm=z;cx=lerp(cl(p[0],960/z,W-960/z),960,w);cy=lerp(914-hh*.5,640,w);oy=lerp(560,640,w)}else{const w=cl((ts-LA.at)/Math.max(1,R.end-LA.at));zm+=.02+.07*w;cy=oy=720}}
  const rq=RV&&RV.T!=null?T-RV.T:-9;   // 역전 순간까지 남은(음수) 시간
  if(rq>-1.56&&rq<0&&s.k==='run')zm+=.07*eio((rq+1.56)/1.56);else if(rq>=0&&rq<.5)zm+=.12*(1-eo(rq/.5));
  g.fillStyle='#03040f';g.fillRect(0,0,W,H);g.save();g.translate(ox+sx,oy+sy);g.scale(zm,zm);g.translate(-cx,-cy);
  g.drawImage(FN&&IMG.final?IMG.final:IMG.arena,-20,-12,W+40,H+24);{const L=g.createLinearGradient(0,380,0,H),f=FN?.35:1;L.addColorStop(0,`rgba(8,10,40,${.3*f})`);L.addColorStop(.3,`rgba(8,10,40,${.58*f})`);L.addColorStop(1,`rgba(8,10,40,${.62*f})`);g.fillStyle=L;g.fillRect(-60,-60,W+120,H+120)}
  if(!FN)add(()=>{orb(soft(TD[0]),200,820,900,.42,520);orb(soft(TD[1]),1720,820,900,.42,520)});
  const dim=()=>{const k=lq<.45?eio(lq/.35):.86*(1-eio((lq-3)/.6));if(k>0){g.fillStyle=`rgba(2,3,12,${k})`;g.fillRect(-60,-60,W+120,H+120)}};if(LK&&lq>=.45)dim();   // 조명이 꺼진다
  if(FN)for(const t of[0,1])spot(t,LK?(t?cl((lq-1.8)/.08):cl((lq-.55)/.08))*(lq<3?1.25:1):1,T);
  if(!(LK&&lq>.3&&lq<.55)){for(const i of R.order)unit(i,ts,S,T,s);if(FN)gold(T,LK?lq:9);if(!LK){fx(ts,S);R.order.forEach(i=>plate(i,S,T,s,ts));nums(ts);if(s.k!=='cut')toasts(ts)}else R.order.forEach(i=>plate(i,S,T,s,ts))}if(LK&&lq<.45)dim();
  if(rq>=0&&rq<.7){const p=PX(R.units.findIndex((u,i)=>u.team!==R.win&&S.hitT[i]===Math.max(...S.hitT)),ts)||PX(0,ts);ring(p.x,p.y-60,rq/.7,1500)}
  g.restore();
  if(!FN)add(()=>{for(let j=0;j<26;j++){const a=(T*(.03+hs(j,2)*.05)+hs(j,1))%1;orb(glow('#ffe9b0'),hs(j,3)*W+Math.sin(T*.6+j)*40,H-a*H*.9,3+hs(j,4)*5,Math.sin(a*Math.PI)*.6)}});
  if(rq>-1.56&&rq<1.9&&s.k!=='cut'&&s.k!=='res'&&!LK){const a=rq<0?.55*eio((rq+1.56)/1.2):1-eio((rq-1.1)/.7),z=1.12+.05*Math.sin(Math.floor(T*14)*2.4);scr('p-focus',960,540,W*z,H*z,a*.8,Math.floor(T*14)%2)}
  if(!LK)banner(ts);hud(S,T,s);if(LK)lastTitle(lq);if(rq>=0&&rq<2.1&&s.k!=='slow'&&s.k!=='res'&&!LK)revTitle(rq);
  if(s.k==='cut')cutin(s.e,q);if(s.k==='intro')intro(T);
  if(s.k==='slow'&&!R.judge){ring(960,760,q/1.2,2100);const w=eo(q/.16);if(q<.15){g.fillStyle=`rgba(255,255,255,${1-q/.15})`;g.fillRect(0,0,W,H)}g.save();g.translate(960,560);const z=lerp(2.6,1,w);g.scale(z,z);g.rotate(-.05);txt('K.O.',0,130,`italic 800 430px ${NUM}`,'#fff','center',40,TD[1-R.win]);g.restore()}
  if(s.k==='slow'&&R.judge){const z=lerp(2,1,eo(q/.2));g.save();g.translate(960,560);g.scale(z,z);txt('시간 종료',0,60,`900 220px ${SERIF}`,'#fff','center',34);g.restore()}
  if(s.k==='res'){if(q<WINS)result(q,S);if(q>WINS-.4)record(q-WINS+.4)}}

/* ── 소리 ── 효과음과 배경음악은 중계 화면에서만 난다 */
let AC=null,SFX,MUS,MST,vol=1,BUF={},mute=false,round=-1,cur=null,hitN=0;
const FILES=['hit','mag1','mag2','mag3','crit','start','groggy','cutin','ko','final','rage','buff','debuff','reflect','vs','bgm-show1','bgm-show2','bgm-justice','bgm-vic1','bgm-vic2'];
const BGM={get fight(){return M.m},show:['bgm-show1','bgm-show2'],just:['bgm-justice'],win:['bgm-vic1','bgm-vic2']};   // 두 곡이면 경기마다 번갈아 나온다
async function audio(){if(AC){AC.resume();return}try{AC=new(window.AudioContext||webkitAudioContext)();SFX=AC.createGain();MUS=AC.createGain();SFX.gain.value=.9;MUS.gain.value=.5;MST=AC.createGain();MST.gain.value=vol;SFX.connect(MST);MUS.connect(MST);MST.connect(AC.destination);
  grab(fightNow());await Promise.all(FILES.map(grab))}catch(e){}}
const fightNow=()=>BGM.fight[Math.max(0,round)%BGM.fight.length],got={},ALLF=[...new Set(Object.values(SONG).flat())];
// 전투 음악은 길어서 이번 경기에 쓸 곡만 그때 받는다
async function grab(n){if(got[n]||!AC)return;got[n]=1;try{const b=await AC.decodeAudioData(await(await fetch('snd/'+n+'.mp3')).arrayBuffer());if(ALLF.includes(n)&&n!==fightNow()){got[n]=0;return}BUF[n]=b;if(cur&&cur.want===n){const w=cur;cur=null;w.key==='just'?justice(1):music(w.key,w.at)}}catch(e){got[n]=0}}
function play(n,v,p=1){(window.__snd||(window.__snd=[])).push([+T.toFixed(2),n]);if(mute||!AC||!BUF[n])return;const s=AC.createBufferSource(),k=AC.createGain();s.buffer=BUF[n];s.playbackRate.value=p;k.gain.value=v;s.connect(k).connect(SFX);s.start()}
function quiet(f=.4){if(cur&&cur.src){const t=AC.currentTime;cur.g.gain.cancelScheduledValues(t);cur.g.gain.setValueAtTime(cur.g.gain.value,t);cur.g.gain.linearRampToValueAtTime(0,t+f);cur.src.stop(t+f+.05)}cur=null}
const PEAK=12.76;   // bgm-justice.mp3 안에서 하이라이트가 터지는 위치(원곡 55.26초, 파일은 원곡 42.5초부터)
const jpos=()=>PEAK+(T-RV.T)/rate;
function justice(f){const p=jpos();music('just',T,Math.max(0,p),f)}
function music(key,at=T,off=0,fade=0){const out=key==='just'&&cur&&cur.key==='fight'?Math.max(.25,fade*.8):.25;(window.__snd||(window.__snd=[])).push([+T.toFixed(2),'♪'+key]);quiet(out);const L=BGM[key],n=L[Math.max(0,round)%L.length];if(!AC||!BUF[n]){cur={want:n,key,at};return}
  const src=AC.createBufferSource(),g0=AC.createGain();src.buffer=BUF[n];src.connect(g0).connect(MUS);src.start(0,Math.max(0,Math.min(src.buffer.duration-1,off+(T-at)/rate)));if(fade){const n=AC.currentTime;g0.gain.setValueAtTime(0,n);g0.gain.linearRampToValueAtTime(1,n+fade)}cur={src,g:g0,key}}
const duck=v=>{if(AC&&MUS&&!mute)MUS.gain.setTargetAtTime(v,AC.currentTime,.08)};
function sounds(a,b){const A=at(a),B=at(b);if(a<1&&b>=1)play('vs',.9);if(a<3.5+HOLD&&b>=3.5+HOLD)quiet(.5);if(a<3.95+HOLD&&b>=3.95+HOLD){play('start',.9);music('fight',3.95+HOLD)}
  if(B.s!==A.s){if(A.s.k==='cut'&&B.s.k!=='cut'){duck(.5);play('buff',.7)}if(B.s.k==='cut'){duck(.22);play('cutin',1)}if(B.s.k==='slow'){if(!cur||cur.key!=='just')quiet(.15);play('final',1)}if(B.s.k==='res'&&(!cur||cur.key!=='just'))music('win');
    if(B.s.k==='last'){play('ko',.9,.55);if(!RV||RV.T-PEAK>LA.T+LAST)duck(.1)}if(A.s.k==='last'&&B.s.k!=='last')duck(.5);if(B.s.k==='rev')play('final',.95)}
  // 역전 음악: 원곡 43초부터 서서히 들어와 역전 순간에 하이라이트가 터진다
  if(RV&&RV.T!=null&&b>=INTRO-.3&&b<RV.T+1&&B.ts>=RV.c&&jpos()>=.5&&(!cur||cur.key!=='just'))justice(Math.min(4,Math.max(.3,PEAK-jpos()-1)));
  if(LA&&LA.T!=null)for(const[d,n,v,p]of[[.55,'cutin',.6,1.1],[1.8,'cutin',.6,1.1],[3.3,'vs',.95,1]])if(a<LA.T+d&&b>=LA.T+d)play(n,v,p);
  if(a<END-2.2&&b>=END-2.2)quiet(2);
  if(B.s.k==='mo'){const x=A.s===B.s?A.q:-1;for(const[t,n,v]of B.s.e.snd)if(t>x&&t<=B.q)play(n,v)}
  for(const e of R.log){if(e.t<=A.ts||e.t>B.ts)continue;
    if(e.ty==='dmg'){if(e.more)continue;if(e.crit)play('crit',.6);else if(C[R.units[R.by[e.id].u].k].atk==='M')play('mag'+(hitN++%3+1),.38*(.88+hs(e.id,2)*.24),.95+hs(e.id)*.1);else play('hit',.3,.94+hs(e.id)*.12)}
    if(e.ty==='reflect'&&hs(e.t*20)<.5)play('reflect',.35);if(e.ty==='groggy')play('groggy',.6);if(e.ty==='charm'){play('debuff',.75,1.15);if(e.by>=0)play('reflect',.9,.85)}if(e.ty==='fall'&&e.n>150)play('debuff',.5,.8);if(e.ty==='save')play('buff',.8);if(e.ty==='ko'&&e.t<R.end)play('ko',.8)}}

/* ── 조작 ── */
let T=0,on=false,rate=1,last=0;
function frame(n){const raw=(n-last)/1000,dt=Math.min(.05,raw);last=n;if(on){watch(raw);const p=T;T=Math.min(END,T+dt*rate);sounds(p,T);draw(T);if(T>=END-RESULT&&p<END-RESULT)tell('result',{id:M.id,win:R.win});if(T>=END){on=false;tell('end',{id:M.id})}}requestAnimationFrame(frame)}
const start=()=>{T=0;on=true;const F=fightNow();for(const n of ALLF)if(n!==F){delete BUF[n];got[n]=0}grab(F);if(!mute&&MUS)MUS.gain.value=.5;music('show',0);tell('start',{id:M.id})};
let busy=0;   // 경기마다 처음 보여 줄 전투
/* ── 느린 컴퓨터 대비 ── 화면 크기를 줄여 그려 보고, 그래도 느리면 고유 모션을 끈다. 전투와 승패에는 영향이 없다 */
const setT=g.setTransform.bind(g);let Q=1;g.setTransform=(a,b,c,d,e,f)=>setT(a*Q,b*Q,c*Q,d*Q,e*Q,f*Q);
function quality(q){if(q===Q)return;Q=q;cv.width=W*q;cv.height=H*q;g.setTransform(1,0,0,1,0,0);if(MP)MP.q=q}
let wn=0,wt=0;function watch(raw){const m=at(T).s.k==='mo';if(m&&raw<1){wn++;wt+=raw}else if(!m){if(wn>30){const v=wt/wn;if(v>.055){if(Q>.7)quality(2/3);else{moFast=false;tell('motion',{slow:true})}}}wn=wt=0}}
const tick=()=>new Promise(r=>{let d=0;const f=()=>{if(!d){d=1;r(performance.now())}};requestAnimationFrame(f);setTimeout(f,500)});
const med=a=>a.sort((x,y)=>x-y)[a.length>>1]||0,cover=v=>{const c=$('cov');if(c)c.hidden=!v};
// 시작하기 전에 장면을 몇 장씩 미리 그려 본다: 그림이 그래픽 카드에 올라가 경기 중에 끊기지 않고, 이 컴퓨터가 얼마나 빠른지도 알 수 있다
let tested=false;async function warm(my){const go=async(m,n)=>{const a=[];let p=await tick();for(let i=0;i<n;i++){g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;MP.draw(m.sc,m.d*(i+.5)/n);const t=await tick();if(my!==busy)return a;a.push(t-p);p=t}return a};
  for(const m of MO){await go(m,14);if(my!==busy)return;if(document.hidden)continue;if(tested)continue;let v=med(await go(m,9));if(my!==busy)return;if(v>40&&Q===1){quality(2/3);await go(m,6);v=med(await go(m,9))}if(v>60){moFast=false;return}}
  tested=true}
async function ready_(my){if(!MO.length)return;try{await MP.build(MO.map(m=>m.id));if(my!==busy)return;MO.forEach(m=>{m.sc=MP.scene(m.id,m.team,m.fk,IMG[m.fk],C[m.fk].h,flip(m.fk,m.ft),m.nm)});await warm(my)}catch(e){console.warn('고유 모션을 준비하지 못해 전투만 재생합니다',e);moSkip=true}
  if(my===busy&&!moOn()){quality(1);build()}if(my===busy){moSkip=false;if(!moFast)tell('motion',{slow:true})}}
// 이번 경기에 나오는 편린의 그림만 그때 받는다
const pics=ks=>Promise.all(ks.filter(k=>!IMG[k]).map(k=>load(k,'img/'+k+'.webp?v=2')));
// 바깥 화면(중계 창)과 주고받는 말. 같은 사이트에서 온 것만 듣는다
const tell=(type,o={})=>{if(parent!==window)parent.postMessage({pvp:type,...o},location.origin)};
async function begin(b){const my=++busy;on=false;quiet(.3);
  M={id:b.id,n:b.name,m:SONG[b.name]||SONG.선봉,score:b.score,squads:b.squads,last:!!b.last};seed=b.seed;round=b.seq||0;for(const t of[0,1]){NAME[t]=b.guilds[t];WHO[t]=b.name+' · '+b.who[t];MAN[t]=b.who[t]}
  document.fonts.load('900 60px "Noto Serif KR"',b.guilds.join('')+b.who.join('')+'최종승리').catch(()=>{});document.fonts.load('700 30px "Pretendard Variable"',b.guilds.join('')+b.who.join('')).catch(()=>{});
  build();audio();await Promise.all([ready,pics(R.units.map(u=>u.k))]);if(my!==busy)return;R.units.forEach(spr);if(MO.length){cover(true);try{await ready_(my)}finally{if(my===busy)cover(false)}if(my!==busy)return}T=0;draw(0);start()}
const act={load:d=>begin(d.bout),audio:()=>audio(),
  pics:d=>ready.then(()=>pics([...new Set(d.ids.map(i=>PVP.KEY[i]).filter(Boolean))])).then(()=>{if(moOn())return MP.fetch([...new Set(d.ids)])}).catch(()=>{}),
  motion:d=>{moWant=!!d.on;if(moWant)moFast=true},   // 다음 경기부터 적용된다
  pause:()=>{if(!M.squads||T>=END)return;on=!on;if(AC)on?AC.resume():AC.suspend();tell(on?'play':'pause')},
  skip:()=>{if(M.squads&&T<END-RESULT){const p=T;T=END-RESULT-.01;quiet(.2);sounds(p>T?T:T-.01,T);if(!on){on=true;if(AC)AC.resume()}}else if(M.squads&&T<END)T=END-.01},
  stop:()=>{busy++;on=false;quiet(.4);cover(false)},
  rate:d=>{rate=d.rate;if(cur&&cur.key==='just')justice(.05)},
  vol:d=>{vol=Math.max(0,Math.min(1,+d.vol||0));if(MST)MST.gain.setTargetAtTime(vol,AC.currentTime,.05)},
  mute:d=>{mute=!!d.mute;if(MUS)MUS.gain.value=mute?0:.5}};
addEventListener('message',e=>{if(e.origin===location.origin&&e.data&&act[e.data.pvpDo])act[e.data.pvpDo](e.data)});

/* ── 시작 ── */
const EL6=['fire','dark','light','water','earth','wind'];
const need=[['arena','img/arenaB.webp'],...EL6.flatMap(e=>[['el-'+e,'img/el-'+e+'.webp'],['fx-'+e.toUpperCase(),'img/fx-'+e+'.webp'],['cut-'+e.toUpperCase(),'img/cut-'+e+'.webp'],['m-'+e,'img/m-'+e+'.webp']]),...['buff','vs','final','victory','faces',...Object.keys(VM).filter(k=>!EL6.includes(k)).map(k=>'v-'+k),...['heal','break','dissolve','shock','focus','shield'].map(k=>'p-'+k)].map(k=>[k,'img/'+k+'.webp'+(k==='faces'?'?v=2':'')])];
const ALLT='선봉차봉부장대장길드중견전투개시승리발동치명타그로기광폭화최종결과무승부'+Object.values(C).map(c=>c.n+c.e).join('')+PVP.SAYT+'매혹반사약점노출시간종료판정승최후의역전!';
const fonts=Promise.race([Promise.all([document.fonts.load('900 60px "Noto Serif KR"',ALLT),document.fonts.load('italic 800 60px "Barlow Condensed"','0123456789:K.O.VS%,'),document.fonts.load('700 30px "Pretendard Variable"',ALLT+'학생남은편린공명력팀체력피해이하누적잠시공격불가반사가장많은를준확률회복')]).catch(()=>{}),new Promise(r=>setTimeout(r,4000))]);
const ready=Promise.all([...need.map(([k,u])=>load(k,u)),fonts]);
ready.then(()=>{if(MP){const E={};for(const e of EL6){E['fx-'+e]=IMG['fx-'+e.toUpperCase()];E['m-'+e]=IMG['m-'+e]}MP.init(cv,g,IMG.arena,E);document.fonts.load('900 60px "Pretendard Variable"',MP.text).catch(()=>{})}window.__draw=t=>{T=t;on=false;draw(t)};window.__tl=()=>({TL,END,R,RV,LA,MO,Q,moFast});last=performance.now();requestAnimationFrame(frame);tell('ready')});
}
