/* ─────────────────────────────────────────────────────────
   PVP_LEAGUE_V1_20261227 — PVP 전투 계산기 — 편린 스킬 확정표(2026-12-26) 기준
   2027-01-01 PVP 조정: 마르셀라(마법소녀)·나르타스(탐욕의 별)·라피네아·루시페라 하향. 레이드(PVE) 수치는 그대로다
   PVP.simulate(씨앗, 편성 2개) → 전투 기록(로그). 화면은 이 기록을 재생만 한다.
   PVP.winrate(편성 2개, 판 수) → 승률. 같은 계산기를 기록 없이 돌린다.
   편성: [[편린 번호, 칸 1~9], …] (1~3 앞줄, 4~6 가운데 줄, 7~9 뒷줄)
   ───────────────────────────────────────────────────────── */
(function (root) {
const C=root.PVP_C||require('./data.js');
const RULE={limit:120,interval:1.9,critBase:.12,critMul:1.6,adv:1.2,dis:.9,selfCap:2,groggyCrits:8,groggySec:2.5,weakSec:5,groggyVuln:.2,buffRole:.08,debRole:.1,
  hp:1e5,weight:17000,weightPow:1.5,weightMin:.7,weightMax:6};   // 경기 체급: 기준 체력 = 10만 ÷ (17,000 ÷ 두 팀 공명력 합의 평균)^1.5
const ELI={pw:5200,p:12,pc:30,per:.0006,max:1000,cy:8,du:2.5,vu:.2,sup:.75,th:.1};   // 미니 엘리제아 PVP 확정값
const CH={},KEY={};for(const k in C){const c=C[k];KEY[c.id]=k;CH[c.id]={id:c.id,n:c.n,pe:c.el,se:c.se,pw:c.id===103?ELI.pw:c.pw,cr:c.cr,col:c.col||[],ph:c.atk==='P',r:{MAIN:0,SUB:1,BUFF:2,DEBUFF:3,GUARD:4}[c.role]}}
const EN={EARTH:0,WATER:1,FIRE:2,WIND:3,LIGHT:4,DARK:5},EL={EARTH:1.05,WATER:1.03,LIGHT:1,DARK:1,WIND:.97,FIRE:.95};
const rel=(i,j)=>i<4&&j<4?((i+1)%4===j?1:(j+1)%4===i?-1:0):(i>3&&j>3&&i!==j?1:0);
const RC=[1.1,1,.9,.9,.6],HR=[.85,.95,1.05,1.1,1.1];   // 공격 계수 / 체력의 역할 계수 (앞줄 수호자는 1.3)
function rng(s){s>>>=0;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* 켜질 때 화면에 알리는 스킬: [이름, 설명, 컷인 우선순위, 계속 유지되는가] */
const SAY={unseal:['봉인 해제','공명력 +120%',100,1],draw:['단 한 번의 발검','공명력 +150%',95,1],wings:['버리지 않는 날개','팀 체력 5% 회복 · 공명력 +40%',90,1],lily:['단 한 번의 일격','공명력의 40배 피해',99,0],alek:['파괴의 일격','공명력의 8배 피해',78,0],pearl:['진주 던지기','공명력의 10배 피해',72,0],
 trans:['변신 완료!','공명력 +50% · 치명타 확률 +10%',86,1],first:['첫 음','공명력 +70%',74,1],mirac:['늦게 피는 기적','스쿼드 모두 +20%',76,1],steal:['힘 훔치기','공명력 +40%',68,1],rag18:['결속의 광폭화 돌파','스쿼드 모두 +25%',50,1],rag34:['결속의 광폭화 돌파','스쿼드 모두 +28.8%',52,1],ragS:['회장의 지시','공명력 +75%',75,1],exec:['마무리 일격','공명력 +57.5%',54,1],
 pray:['마지막 기도','쓰러질 동료가 버텨 냄',66,0],meri:['바구니 속 준비물','스쿼드 모두 +8%',48,0],encore:['앙코르','상대가 받는 피해 +25%',64,0],groS:['그로기 사냥꾼','공명력 +105%',62,0],gro31:['결속의 그로기 사냥꾼','스쿼드 모두 +30%',46,0],gro8:['결속의 약점 저격','스쿼드 모두 +20%',44,0],gro28:['결속의 약점 저격','스쿼드 모두 +23%',45,0],
 charm:['매혹','상대가 받는 피해 +20% · 주는 피해 -25%',97,0],mirror:['거울 방패','엘리제아의 매혹을 되돌려 준다',98,0],petal:['천 개의 마음','꽃잎 1,000장 · 모든 공격이 치명타',96,1]};
/* 강화 중첩 규칙(2026-12-26 확정): 같은 스킬은 '받는 편린마다' 가장 센 것 하나만, 이름이 다른 스킬은 서로 곱한다 */
const NQ={1:'응원가',67:'응원가',69:'합 맞추기',70:'물결의 응원가',71:'화염의 응원가',15:'전열 지휘',85:'전열 지휘',26:'집중 포화',83:'집중 포화',98:'집중 포화',55:'집중 포화',46:'핏빛 각성',48:'핏빛 각성',38:'결속의 날 세우기',82:'끝없는 탐욕',104:'꼭두각시 실',11:'화염의 공명',30:'포위의 응원가',23:'가로의 응원가',64:'세 갈래 천기'};
const AK=new Set(['st','dm','cnt5','rag','gro','ramp','drum','door','meri','council','judge','parf','stage','mirac','wsq','verd']);
function prep(sq){const u=sq.map(([id,s])=>{const c=CH[id],r=(s-1)/3|0;return{c,id,s,r,k:(s-1)%3,e:EN[c.pe],pw:c.pw,cr:.12+c.cr/1000*.3,mx:1e5*(c.r===4&&r===0?1.3:HR[c.r])*(c.ph?1.08:.95)*EL[c.pe]*(1+.1*Math.min(1,c.pw/4441))}});
 const n=u.length,sk=[],has=i=>u.some(x=>x.id===i),W=(f)=>Float64Array.from(u,f),aff=(a,b)=>a===b?1:(a.c.pe===b.c.pe?1.3:1)*(a.c.col.some(x=>b.c.col.includes(x))?1.3:1);
 const adj=(a,b)=>Math.abs(a.r-b.r)+Math.abs(a.k-b.k)===1,occ=(r,k)=>u.some(o=>o.r===r&&o.k===k);
 u.forEach((x,i)=>{const P=(t,v,o)=>sk.push(Object.assign({t,i,v,w:null},o)),ad=(v,c)=>P('st',v,{w:W(o=>o!==x&&adj(o,x)&&(!c||o.c.pe===c)?v*aff(x,o):0)}),sqd=(v,b)=>W(o=>v*(b?aff(x,o):1)),me=v=>W(o=>o===x?v:0),front=v=>P('st',v,{w:W(o=>o.k===x.k&&o.r===x.r-1?v*aff(x,o):0)}),back=v=>P('st',v,{w:W(o=>x.r===2&&o.r===0?v*aff(x,o):0)}),lr=()=>P('st',-.06,{w:W(o=>o.r===x.r&&Math.abs(o.k-x.k)===1?-.06:0)});
 switch(x.id){
 case 6:{const m=u.filter(o=>o!==x).sort((a,b)=>b.pw-a.pw)[0];if(m&&!u.some(o=>adj(o,x)))P('bor',.5,{from:[u.indexOf(m)]});break}
 case 17:P('cnt5',.018,{w:sqd(.018),q:'M5'});break;case 18:P('rag',.25,{w:sqd(.25),q:'M7'});break;case 34:P('rag',.288,{w:sqd(.288),q:'M7'});break;
 case 31:P('gro',.3,{w:sqd(.3),q:'M4'});break;case 24:P('exec',.575);break;case 91:P('pearl',10);break;case 22:if(x.s===5)P('self',.375);x.cast=6;break;
 case 97:if(u.filter(o=>adj(o,x)).length===1)P('self',.45);break;case 100:if(new Set(u.map(o=>o.c.pe)).size>=4)P('self',.5);break;case 48:P('self',.39);lr();break;
 case 53:P('lily',40);break;case 72:P(has(67)?'self':'ragS',.75);break;case 73:P('first',.7);break;case 74:P('groS',1.05);break;
 case 46:P('self',.45);lr();P('alek',8);break;
 case 80:P('self',.1+.1*u.filter(o=>o!==x&&(o.c.pe==='DARK'||o.c.se==='DARK')).length);P('wings',0);P('wsq',.15,{w:sqd(.15)});break;
 case 81:{let e=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)if((a||b)&&x.r+a>=0&&x.r+a<3&&x.k+b>=0&&x.k+b<3&&!occ(x.r+a,x.k+b))e++;P('self',.09*e);P('unseal',5,{at:has(105)?.6:.5});break}
 case 82:P('steal',.06);P('st',.1,{w:W(o=>o.c.ph?0:.1)});break;case 105:P('draw',1.5,{at:has(81)?.6:.5});P('verd',.3,{w:sqd(.3)});break;
 case 3:P('ember',.2);break;case 93:P('ember',.9);break;case 5:P('combo',.8,{q:'S2'});break;case 7:P('combo',.9,{q:'S2'});break;case 50:P('combo',.8,{q:'S2'});break;case 62:P('combo',.9,{q:'S2'});break;
 case 33:P('cdm',.4);break;case 38:P('st',.04,{w:sqd(.04)});P('crit',.05);break;case 8:P('gro',.2,{w:sqd(.2),q:'S5'});break;case 28:P('gro',.23,{w:sqd(.23),q:'S5'});break;
 case 35:if(x.r===0)P('ramp',.184,{w:sqd(.184),q:'S4'});break;case 32:P('flower',.4);break;case 87:P('self',.156);P('critS',.03);break;case 47:P('gap',.5);break;case 58:P('rapina',.25);break;case 59:P('liju',.015);break;
 case 78:if(x.r===0)P('rampS',.45);P('trans',.1);break;
 case 104:if(x.r===0){const f=[];u.forEach((o,j)=>{if((o.r===0&&Math.abs(o.k-x.k)===1)||(o.k===x.k&&o.r===1))f.push(j)});P('bor',.23,{from:f});P('st',-.05,{w:W((o,j)=>f.includes(j)?-.05:0)})}P('encore',.25);break;
 case 1:ad(.08);break;case 15:back(.10);break;case 85:back(.115);break;case 11:if(u.filter(o=>o.c.pe==='FIRE').length>=3)P('st',.12,{w:W(o=>o.c.pe==='FIRE'?.12*aff(x,o):0)});break;
 case 26:front(.2);break;case 83:front(.23);break;case 98:front(.26);break;
 case 20:P('drum',.23,{w:sqd(.23,1),d:2+[23,30,36].filter(has).length,q:'Bs'});break;case 36:P('drum',.2,{w:sqd(.2,1),d:2,q:'B2'});break;case 60:P('drum',.3,{w:sqd(.3,1),d:2,q:'B2'});P('cnt5',.02,{w:sqd(.02,1),q:'SG'});break;
 case 4:P('ramp',.092,{w:sqd(.092,1),q:'B6'});break;case 88:P('ramp',.12,{w:sqd(.12,1),q:'B6'});break;case 68:P('ramp',.135,{w:sqd(.135,1),q:'B6'});break;
 case 30:P('st',.055,{w:W(o=>o!==x&&Math.max(Math.abs(o.r-x.r),Math.abs(o.k-x.k))===1?.055*aff(x,o):0)});break;case 10:P('door',.25,{w:sqd(.25,1)});break;case 23:P('st',.147,{w:W(o=>o.r===x.r&&Math.abs(o.k-x.k)===1?.147*aff(x,o):0)});break;
 case 64:if(x.r===0)P('crit',.06);else P('st',.2,{w:W(o=>x.r===1?(o!==x&&o.r===1?.25*aff(x,o):0):(o.r===0?.18*aff(x,o):0))});break;
 case 69:ad(.06*u.filter(o=>adj(o,x)).length);break;case 70:ad(.146,'WATER');break;case 71:ad(.21,'FIRE');break;case 57:P('meri',.08,{w:sqd(.08,1)});break;case 55:front(.3);P('parf',.06,{w:sqd(.06)});break;case 67:ad(.12);P('council',.03,{w:sqd(.03,1)});break;
 case 2:P('mark',.08,{q:'D1'});break;case 49:P('mark',.22,{q:'D1'});break;case 84:P('expo',.2,{q:'D5'});break;case 75:P('expo',.24,{q:'D5'});break;case 19:P('paint',0);break;case 21:P('crack',.15,{q:'D3'});break;case 99:case 51:P('crack',.195,{q:'D3'});break;
 case 37:P('seal',.4,{q:'D4'});break;case 94:P('seal',.45,{q:'D4'});break;case 56:P('seal',.55,{q:'D4'});break;case 12:P('dm',.115,{w:W(o=>o.c.pe==='WATER'?.115:0)});break;case 63:P('dm',.15,{w:W(o=>o.c.pe==='DARK'?.15:0)});P('comp',.05);break;
 case 89:P('judge',.02,{w:W(o=>o.c.pe==='LIGHT'?.02:0)});break;case 95:P('rec',0);break;case 54:P('flaw',.01);break;
 case 86:P('song',.045,{q:'G2'});break;case 9:P('song',.05,{q:'G2'});break;case 90:P('song',.055,{q:'G2'});break;case 52:P('song',.065,{q:'G2'});break;
 case 16:P('pray',.05,{q:'G3'});break;case 29:P('pray',.058,{q:'G3'});break;case 77:P('pray',.075,{q:'G3'});P('mirac',.2,{w:sqd(.2),at:has(49)?15:23});break;
 case 27:P('oath',.04,{q:'G1'});break;case 25:P('oath',.046,{q:'G1'});break;case 76:P('oath',.052,{q:'G1'});break;case 65:P('oath',.06,{q:'G1'});P('stage',.04,{w:sqd(.04)});break;
 case 13:P('thorn',.1);break;case 96:P('thorn',.15);break;case 66:P('thorn',.2);break;case 79:P('thorn',.1);P('head',.12);break;case 14:P('calm',.115,{q:'G5'});break;case 92:P('calm',.13,{q:'G5'});break;
 case 103:x.el=1;break}});
 for(const k of sk)if(k.t==='st'&&!k.q)k.q=NQ[u[k.i].id];sk.sort((a,b)=>b.v-a.v);return{u,n,sk,sum:u.reduce((a,x)=>a+x.pw,0),mx:u.reduce((a,x)=>a+x.mx,0),pf:[]}}
function G(P,mask){if(P.pf[mask])return P.pf[mask];const s={},l=[],a=[],n=P.n,g={l,a,st:new Float64Array(n).fill(1),dm:new Float64Array(n).fill(1),sta:P.u.map(()=>[]),self:new Float64Array(n),bor:new Float64Array(n),thorn:new Float64Array(n),cdm:new Float64Array(n),crit:0,critL:[],src:{},combo:0,crack:0,seal:0,oath:0,calm:0,song:0,pray:0,mark:0,expo:0,paint:0,rec:0,flaw:0,ev:[],top:-1,eli:-1,buf:0,deb:0,bufL:[],debL:[]},gp={};let deal=0;
 for(let i=0;i<n;i++)if(mask>>i&1){const r=P.u[i].c.r;if(r<2)deal=1;if(r===2)g.bufL.push(i);if(r===3)g.debL.push(i);if(P.u[i].el)g.eli=i;if(g.top<0||P.u[i].pw>P.u[g.top].pw)g.top=i}g.buf=g.bufL.length&&deal;g.deb=g.debL.length&&deal;
 for(const k of P.sk){if(!(mask>>k.i&1))continue;
  if(AK.has(k.t)){const key=k.t+(k.q||k.i),o=gp[key]||(gp[key]={t:k.t,k,w:new Float64Array(n),src:new Int8Array(n)});for(let j=0;j<n;j++)if(Math.abs(k.w[j])>Math.abs(o.w[j])){o.w[j]=k.w[j];o.src[j]=k.i}continue}
  if(k.q){if(s[k.q])continue;s[k.q]=1}switch(k.t){case'self':g.self[k.i]+=k.v;break;case'bor':for(const j of k.from)if(mask>>j&1)g.bor[k.i]+=k.v*P.u[j].pw;break;case'thorn':g.thorn[k.i]+=k.v;break;case'cdm':g.cdm[k.i]=k.v;break;case'crit':g.crit+=k.v;g.critL.push([k.v,k.i]);break;
  case'combo':case'crack':case'seal':case'oath':case'calm':case'song':case'pray':case'mark':case'expo':case'flaw':g[k.t]=k.v;g.src[k.t]=k.i;break;case'paint':case'rec':g[k.t]=1;break;
  case'pearl':case'lily':case'alek':case'ember':case'flower':case'wings':case'unseal':case'draw':g.ev.push(k);if(k.t==='wings'||k.t==='unseal'||k.t==='draw')l.push(k);break;default:l.push(k)}}
 for(const key in gp){const o=gp[key];if(o.t==='st'||o.t==='dm'){for(let j=0;j<n;j++)if(o.w[j]){g[o.t][j]*=1+o.w[j];g.sta[j].push([1+o.w[j],o.src[j]])}}else a.push(o)}
 return P.pf[mask]=g}

function battle(A,B,seed,W){   // W: 기록을 담을 배열(없으면 승패만)
 const rand=rng(seed),kk=Math.max(RULE.weightMin,Math.min(RULE.weightMax,Math.pow(RULE.weight/((A.sum+B.sum)/2),RULE.weightPow)));
 const mk=(P,q)=>({q,P,hp:Float64Array.from(P.u,x=>x.mx/kk),mx:P.mx/kk,tot:P.mx/kk,next:P.u.map(x=>x.cast?x.cast:.5+rand()*1.7),cnt:0,ga:0,gu:-1,ex:-1,gn:0,mask:(1<<P.n)-1,al:P.n,g:null,pr:0,wi:0,un:0,dr:0,li:0,fl:0,liju:0,gap:0,pet:0,sd:{},S:P.u.map(()=>({dmg:0,sup:0,take:0,block:0,heal:0,ko:0}))});
 const T=[mk(A,0),mk(B,1)],U=(m,i)=>(m.q?A.n:0)+i;T[0].g=G(A,T[0].mask);T[1].g=G(B,T[1].mask);let t=0,id=0;
 const log=W?(ty,o)=>W.push(Object.assign({ty,t},o)):()=>{};
 const say=(m,i,k,key=k)=>{if(!W||m.sd[k])return;m.sd[k]=1;const s=SAY[key]||SAY[k];log('skill',{team:m.q,u:U(m,i),k:KEY[m.P.u[i].id],key:k,name:s[0],eff:s[1],w:s[2],on:s[3]})};
 const pick=(m,k)=>{let br=9,bd=9,b=-1;for(let i=0;i<m.P.n;i++)if(m.hp[i]>0){const u=m.P.u[i],d=Math.abs(u.k-k);if(u.r<br||(u.r===br&&(d<bd||(d===bd&&m.hp[i]<m.hp[b])))){br=u.r;bd=d;b=i}}return b};
 const hurt=(m,i,d,by)=>{if(i<0||m.hp[i]<=0)return 0;
  if(d>=m.hp[i]&&m.g.pray&&!m.pr){m.pr=1;const h=m.g.pray*m.P.u[i].mx/kk,lost=Math.max(0,m.hp[i]-h);m.S[m.g.src.pray].block+=h;m.S[i].take+=lost;if(by)by.dmg+=lost;m.tot+=Math.min(h,m.hp[i])-m.hp[i];m.hp[i]=Math.min(h,m.hp[i]);if(W){log('hp',{u:U(m,i),hp:m.hp[i]});log('save',{u:U(m,i)});const j=m.P.u.findIndex((x,z)=>m.hp[z]>0&&(x.id===16||x.id===29||x.id===77));if(j>=0)say(m,j,'pray')}return lost}
  const r=Math.min(m.hp[i],d);m.hp[i]-=r;m.tot-=r;const dead=m.hp[i]<.1;m.S[i].take+=r;if(by)by.dmg+=r;if(dead){if(by)by.ko++;m.tot-=m.hp[i];m.hp[i]=0;m.al--;m.mask&=~(1<<i);m.g=G(m.P,m.mask)}
  if(W){log('hp',{u:U(m,i),hp:m.hp[i]});if(dead)log('ko',{u:U(m,i),team:m.q})}return r};
 const heal=(m,i,h,by)=>{const X=m.P.u[i].mx/kk,H=Math.min(X-m.hp[i],h);m.hp[i]+=H;m.tot+=H;m.S[by].heal+=H;if(W&&H>0)log('hp',{u:U(m,i),hp:m.hp[i],heal:1})};
 const shot=(m,b,f,o,d,crit,o2)=>{if(!W)return;const n=id++,fly=m.P.u[b].c.ph?.2:.34;W.push(Object.assign({ty:'atk',t:Math.max(0,t-fly),hit:t,id:n,u:U(m,b),o:U(f,o),crit},o2));log('dmg',{id:n,o:U(f,o),d:Math.round(d),crit})};
 const dir=(m,f,k,v,big)=>{const o=pick(f,m.P.u[k.i].k);if(o<0)return;const d=v*m.P.u[k.i].pw*(1-f.g.oath*(1-m.g.seal));shot(m,k.i,f,o,d,big?true:false,{sp:1});const r=hurt(f,o,d,m.S[k.i]),z=1-f.g.oath*(1-m.g.seal);if(W&&z<1)f.S[f.g.src.oath].block+=r*(1/z-1)};
 const mir=f=>{for(let i=0;i<f.P.n;i++)if(f.hp[i]>0&&(f.P.u[i].id===13||f.P.u[i].id===79))return 1;return 0},ot=m=>T[1-m.q];
 const chr=m=>m.g.eli>=0&&(t%ELI.cy)>=ELI.cy-ELI.du&&!(t<m.gu||t<m.ex),ch=m=>(chr(m)&&!mir(ot(m)))||(chr(ot(m))&&mir(m)===1);
 for(;;){let q=0,b=-1,mn=1e9;for(let a=0;a<2;a++)for(let i=0;i<T[a].P.n;i++)if(T[a].hp[i]>0&&T[a].next[i]<mn){mn=T[a].next[i];q=a;b=i}
  if(mn>RULE.limit){t=RULE.limit;break}t=mn;const m=T[q],f=T[1-q],P=m.P,x=P.u[b];if(t<m.gu){m.next[b]=m.gu+(x.cast?x.cast:rand()*.5);continue}m.next[b]=t+(x.cast?x.cast:RULE.interval*(.88+rand()*.24));
  const g=m.g,h=f.g,pm=m.tot/m.mx,pf=f.tot/f.mx,gr=t<f.gu,ex=gr||t<f.ex,CN=m.cnt,F=f.cnt;let self=g.self[b],ally=g.st[b],mul=g.dm[b],cr=x.cr+g.crit,vb=1,bor=g.bor[b];const Q=W?g.sta[b].slice():null;
  for(const o of g.a){const w=o.w[b],k=o.k;if(!w)continue;let v=0;switch(o.t){
   case'cnt5':v=w*Math.min(10,CN/5|0);break;case'rag':if(pf<=.4){v=w;say(m,k.i,'rag'+P.u[k.i].id)}break;case'gro':if(ex){v=w;say(m,k.i,'gro'+P.u[k.i].id)}break;case'ramp':v=w*Math.min(1,t/15);break;case'drum':if(t%6<k.d)v=w;break;case'door':if((t/3|0)%3===x.r)v=w;break;
   case'meri':if(f.al<f.P.n){v=w*(f.P.n-f.al);say(m,k.i,'meri')}break;case'council':v=w*Math.min(8,t/5|0);break;case'judge':v=w*Math.min(10,F/4|0);break;case'parf':if(g.top===b)v=w*Math.min(10,t/4|0);break;case'stage':v=w*Math.min(8,(1-pm)*10|0);break;case'mirac':if(t>=k.at){v=w;say(m,k.i,'mirac')}break;
   case'verd':if(pf<=.5)v=w;break;case'wsq':if(m.wi)v=w}
   if(v){if(o.t==='drum'||o.t==='verd')mul*=1+v;else ally*=1+v;if(Q)Q.push([1+v,o.src[b]])}}
  for(const k of g.l){const me=k.i===b;switch(k.t){
   case'encore':if(t>=f.gu&&t<f.gu+2.5&&f.gu>0){vb*=1.25;if(Q)Q.push([1.25,k.i]);if(me)self+=.5;say(m,k.i,'encore')}break;case'wings':if(m.wi&&me)self+=.4;break;
   default:if(me)switch(k.t){case'exec':if(pf<=.3){self+=k.v;say(m,b,'exec')}break;case'ragS':if(pf<=.4){self+=k.v;say(m,b,'ragS')}break;case'groS':if(ex){self+=k.v;say(m,b,'groS')}break;case'first':self+=t<5?-.5:.7;if(t>=5)say(m,b,'first');break;case'steal':self+=.04*Math.min(10,F/4|0);if(F>=40)say(m,b,'steal');break;case'unseal':if(m.un)self+=1.2;break;case'draw':if(m.dr)self+=1.5;break;
    case'critS':cr+=k.v;break;case'gap':if(m.gap){cr+=.5;m.gap=0}break;case'rapina':self+=.25*Math.min(5,f.gn);break;case'liju':cr+=m.liju;break;case'rampS':self+=.45*Math.min(1,t/15);break;case'trans':self+=.05*Math.min(10,t/2.5|0);if(t>=25){cr+=.1;say(m,b,'trans')}break;case'comp':self+=Math.min(1,Math.pow(1.05,t/2.5|0)-1);break;case'head':self+=.12*Math.min(9,(1-pf)*10|0);break}}}
  const cm_=ch(m),cf_=ch(f);
  if(x.el){if(x.s===5)for(let j=0;j<P.n;j++)if(j!==b&&m.hp[j]>0)bor+=ELI.th*P.u[j].pw;self+=ELI.per*m.pet;if(m.pet>=ELI.max)cr=1}
  let d0=(x.pw*(1+Math.min(RULE.selfCap,Math.max(-.9,self)))*ally+bor)*RC[x.c.r];
  const vul=(v,i)=>{if(v){vb*=1+v;if(Q&&i>=0)Q.push([1+v,i])}};if(t%5<1.5)vul(g.mark,g.src.mark);if(ex)vul(g.expo,g.src.expo);if(gr)vul(RULE.groggyVuln,-1);vul(.01*Math.min(8,CN/5|0)*(g.flaw?1:0),g.src.flaw);if(cm_)vul(ELI.vu,g.eli>=0&&chr(m)?g.eli:P.u.findIndex((u,i)=>m.hp[i]>0&&(u.id===13||u.id===79)));
  if(Q){for(const[v,i]of g.critL)Q.push([(1+.6*Math.min(1,cr))/(1+.6*Math.max(0,Math.min(1,cr)-v)),i]);if(g.buf)for(const i of g.bufL)Q.push([Math.pow(1+RULE.buffRole,1/g.bufL.length),i])}
  if(g.buf)d0*=1+RULE.buffRole;if(h.deb)d0*=1-RULE.debRole;const oa=1-h.oath*(1-g.seal);d0*=mul*vb*oa;if(cf_)d0*=ELI.sup;
  const crit=rand()<cr;let cm=1,cb=1;if(crit)cm=RULE.critMul*(1+g.cdm[b])*(1-h.calm);if(x.id===59)m.liju=crit?0:m.liju+.015;m.cnt++;if(g.combo&&m.cnt%10===0){cb=1+g.combo;if(Q)Q.push([cb,g.src.combo])}f.gap=1;
  const tg=[pick(f,x.k)];if(x.cast){const r=f.P.u[tg[0]].r;for(let i=0;i<f.P.n;i++)if(i!==tg[0]&&f.hp[i]>0&&f.P.u[i].r===r)tg.push(i);cm*=1.5}
  for(const o of tg){const y=f.P.u[o],R=rel(x.e,y.e);let a=R>0?(g.rec?1.3:RULE.adv):R<0?RULE.dis:1;if(g.eli>=0&&cm_)a=g.rec?1.3:RULE.adv;if(g.paint&&x.e===2&&a<1.1)a=1.1;const d=d0*cm*a*(.94+rand()*.12);
   shot(m,b,f,o,d,crit,x.cast?{sp:1}:null);if(W&&cb>1){const n=W[W.length-1].id;W.push({ty:'dmg',t:t+.14,id:n,o:U(f,o),d:Math.round(d*(cb-1)),crit:false,more:1})}
   const th=h.thorn[o];const rr=hurt(f,o,d*cb,m.S[b]);
   if(W&&rr>0){let ln=0;for(const[v,i]of Q)if(v>1)ln+=Math.log(v);if(ln>0){const ex_=rr*(1-Math.exp(-ln));for(const[v,i]of Q)if(v>1&&i!==b)m.S[i].sup+=ex_*Math.log(v)/ln}
    const D=[];if(oa<1)D.push([oa,[h.src.oath]]);if(h.deb)D.push([1-RULE.debRole,h.debL]);if(crit&&h.calm)D.push([1-h.calm,[h.src.calm]]);if(cf_)D.push([ELI.sup,[h.eli>=0&&chr(f)?h.eli:Math.max(0,f.P.u.findIndex((u,i)=>f.hp[i]>0&&(u.id===13||u.id===79)))]]);
    let dl=0;for(const[v]of D)dl-=Math.log(v);if(dl>0){const sv=rr*(Math.exp(dl)-1);for(const[v,w]of D)for(const i of w)f.S[i].block+=sv*-Math.log(v)/dl/w.length}}
   if(th){if(W)log('reflect',{u:U(f,o),o:U(m,b),d:Math.round(d*cb*th)});hurt(m,b,d*cb*th,f.S[o])}}
  if(g.eli>=0){const v=m.pet;m.pet=Math.min(ELI.max,m.pet+(crit?ELI.pc:ELI.p));if(W&&m.pet!==v){log('petal',{team:m.q,n:m.pet});if(m.pet>=ELI.max)say(m,g.eli,'petal')}}
  if(crit){m.fl=Math.min(10,m.fl+1);if(!gr){f.ga+=1+g.crack;log('gauge',{team:f.q,n:f.ga});if(f.ga>=RULE.groggyCrits){f.ga=0;f.gu=t+RULE.groggySec;f.ex=f.gu+RULE.weakSec;f.gn++;
    if(W){log('groggy',{team:f.q,until:f.gu});W.push({ty:'gauge',t:f.gu,team:f.q,n:0},{ty:'weak',t:f.gu,team:f.q,until:f.ex});if(f.pet)log('fall',{team:f.q,n:f.pet})}f.pet=0}}}
  for(const k of g.ev){if(!(m.mask>>k.i&1))continue;if(k.t==='pearl'&&m.cnt%45===0){say(m,k.i,'pearl');dir(m,f,k,10,1)}else if(k.t==='alek'&&m.cnt%40===0){say(m,k.i,'alek');dir(m,f,k,8,1)}else if(k.t==='lily'&&!m.li&&f.tot/f.mx<=.3){m.li=1;say(m,k.i,'lily');dir(m,f,k,40,1)}}
  if(f.al&&m.cnt%10===0){for(const k of f.g.ev){if(k.t==='ember')dir(f,m,k,k.v);else if(k.t==='flower'){if(f.fl)dir(f,m,k,.4*f.fl);f.fl=0}}
   if(f.g.song){let j=-1,z=2;for(let i=0;i<f.P.n;i++)if(f.hp[i]>0){const r=f.hp[i]/f.P.u[i].mx;if(r<z){z=r;j=i}}if(j>=0)heal(f,j,f.P.u[j].mx/kk*f.g.song*(1-g.seal),f.g.src.song)}}
  for(let a=0;a<2;a++){const w=T[a],z=T[1-a];if(!w.al)continue;const p=w.tot/w.mx;for(const k of w.g.ev){if(k.t==='unseal'){if(!w.un&&p<=k.at){w.un=1;say(w,k.i,'unseal')}}else if(k.t==='draw'){if(!w.dr&&z.tot/z.mx<=k.at){w.dr=1;say(w,k.i,'draw')}}else if(k.t==='wings'&&!w.wi&&p<=.6){w.wi=1;say(w,k.i,'wings');for(let i=0;i<w.P.n;i++)if(w.hp[i]>0)heal(w,i,w.P.u[i].mx/kk*.05*(1-z.g.seal),k.i)}}}
  if(!T[0].al||!T[1].al)break}
 const pc=m=>{let z=0;for(let i=0;i<m.P.n;i++)z+=m.hp[i]/m.P.u[i].mx*kk;return z},dp=(T[0].al-T[1].al)||pc(T[0])-pc(T[1]);
 return{win:dp>=0?0:1,draw:dp===0,t,kk,left:[T[0].tot/T[0].mx,T[1].tot/T[1].mx],alive:[T[0].al,T[1].al],pc:[pc(T[0]),pc(T[1])],judge:T[0].al>0&&T[1].al>0,stats:T.flatMap(m=>m.S)}}

function simulate(seed,teams){
 const P=teams.map(prep),log=[],r=battle(P[0],P[1],seed,log);
 const units=P.flatMap((p,team)=>p.u.map(x=>({k:KEY[x.id],id:x.id,team,slot:x.s,r:x.r,c:x.k,max:x.mx/r.kk})));
 // 매혹이 켜지는 구간: 그로기·약점 노출이면 안 켜지고, 상대의 거울 방패가 살아 있으면 되돌아온다
 for(const q of[0,1]){const e=units.findIndex(u=>u.team===q&&u.id===103);if(e<0)continue;const die=i=>{const k=log.find(x=>x.ty==='ko'&&x.u===i);return k?k.t:1e9},gro=log.filter(x=>x.ty==='groggy'&&x.team===q);let first=1;
  for(let s=ELI.cy-ELI.du;s<Math.min(r.t,die(e));s+=ELI.cy){if(gro.some(x=>s>=x.t&&s<x.until+RULE.weakSec))continue;const cut=gro.find(x=>x.t>s),m=units.findIndex((u,i)=>u.team!==q&&(u.id===13||u.id===79)&&die(i)>s),until=Math.min(s+ELI.du,cut?cut.t:1e9,die(e),r.t);
   log.push({ty:'charm',t:s,team:q,u:e,until,by:m});if(first){first=0;const K=m>=0?'mirror':'charm',v=SAY[K],i=m>=0?m:e;log.push({ty:'skill',t:s,team:units[i].team,u:i,k:units[i].k,key:K,name:v[0],eff:v[1],w:v[2],on:0})}}}
 log.sort((a,b)=>a.t-b.t);
 // 컷인은 한 팀에 3번까지, 서로 2.5초 이상 떨어지게 중요한 것부터 고른다. 나머지는 머리 위 글자로만 알린다
 const S=log.filter(e=>e.ty==='skill'),n=[0,0];S.slice().sort((a,b)=>b.w-a.w).forEach(e=>{if(n[e.team]<(e.w>=60?3:1)&&e.t<r.t-.4&&!S.some(o=>o.cut&&Math.abs(o.t-e.t)<2.5)){e.cut=1;n[e.team]++}});
 return Object.assign({log,end:r.t,units},r)}
function winrate(teams,n=300,seed=1){const A=prep(teams[0]),B=prep(teams[1]);let w=0,t=0,j=0;for(let i=0;i<n;i++){const s=i&1,r=s?battle(B,A,seed+i):battle(A,B,seed+i);w+=r.draw?.5:(r.win===0)!==!!s?1:0;t+=r.t;j+=r.judge?1:0}return{win:w/n,time:t/n,judge:j/n}}
root.PVP={SAYT:Object.values(SAY).map(v=>v[0]).join(''),simulate,winrate,prep,battle,C,CH,KEY,RULE,ELI};
if(typeof module!=='undefined')module.exports=root.PVP;
})(typeof window==='undefined'?globalThis:window);
