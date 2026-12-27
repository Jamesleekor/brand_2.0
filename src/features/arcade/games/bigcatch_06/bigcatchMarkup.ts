import { ART, UI_DIR } from './bigcatchAssets';

/** 게임 화면은 웹앱의 다른 스타일과 섞이지 않도록 Shadow DOM 안에 그린다. 아래는 그 안에서만 쓰는 스타일과 뼈대다. */
export const BIGCATCH_CSS = `:host{all:initial;position:fixed;inset:0;z-index:2147482000;display:block;color-scheme:light;--ink:#12324d;--soft:#47657d;--paper:#fffaf0;--sun:#ffc93c;--coral:#d8482e;--sea:#1583ad;--deep:#0c4468;--up:#cf2f2f;--dn:#1f63c9}
*{box-sizing:border-box;min-width:0}
#app{position:absolute;inset:0;background:var(--deep);color:var(--ink);font:500 16px/1.5 "Noto Sans KR",system-ui,sans-serif;word-break:keep-all;overflow:hidden;-webkit-tap-highlight-color:transparent}
h1,h2,h3,.jua{font-family:Jua,"Noto Sans KR",sans-serif;font-weight:400;line-height:1.1;margin:0}
button{font:inherit;color:inherit;cursor:pointer;border:0;min-height:44px;touch-action:manipulation}
button:focus-visible,summary:focus-visible{outline:3px solid var(--sea);outline-offset:2px}
button:disabled{opacity:.45;cursor:default}
.hide{display:none!important}
.go{background:var(--sun);color:#3b2500;border-radius:14px;padding:8px 24px;font-family:Jua,sans-serif;font-size:22px;box-shadow:0 4px 0 #c08a10}
.go:active{transform:translateY(3px);box-shadow:0 1px 0 #c08a10}
.sub{background:#d9ecf4;border-radius:14px;padding:8px 18px;font-weight:700}
.up{color:var(--up)}.dn{color:var(--dn)}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}


#stage{position:fixed;inset:0;user-select:none;-webkit-user-select:none}
canvas#cv{display:block;width:100%;height:100%;touch-action:none;cursor:pointer}
#top{position:absolute;left:0;right:0;top:0;display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;padding:12px 16px;pointer-events:none;z-index:2}
.pill{background:rgba(255,250,240,.94);border-radius:22px;padding:6px 16px;font-family:Jua,sans-serif;font-size:18px;min-height:44px;display:flex;align-items:center;gap:8px;white-space:nowrap}
.pill b{font-weight:400;font-size:22px;color:var(--coral)}#pWhere{margin-right:auto;background:var(--deep);color:#fff}
#bHome,#bExit{pointer-events:auto;background:var(--coral);color:#fff;border-radius:22px;padding:6px 18px;font-family:Jua,sans-serif;font-size:18px}
#say{position:absolute;left:50%;transform:translateX(-50%);bottom:28px;background:rgba(12,50,77,.88);color:#fff;border-radius:16px;padding:9px 22px;font-size:19px;font-weight:700;text-align:center;pointer-events:none;max-width:calc(100% - 32px);width:max-content}
#mini{position:absolute;left:50%;top:20%;transform:translateX(-50%);background:var(--paper);border-radius:20px;padding:10px 24px 10px 12px;display:grid;grid-template-columns:130px auto;gap:0 14px;align-items:center;box-shadow:0 10px 30px rgba(0,30,60,.35);animation:pop .25s cubic-bezier(.2,1.6,.4,1)}
#mini img{height:92px;width:130px;object-fit:contain;grid-row:1/3}#mini b{font:400 28px/1.1 Jua,sans-serif;align-self:end}#mini span{font-size:18px;font-weight:700;color:var(--coral);align-self:start;white-space:nowrap}
@keyframes pop{from{transform:translateX(-50%) scale(.6);opacity:0}}
@media(max-width:640px){#top{padding:8px 10px;gap:6px}.pill{font-size:16px;min-height:38px;padding:3px 12px}.pill b{font-size:19px}#say{font-size:17px}#pWhere{margin-right:0}#bHome{font-size:16px;min-height:38px}}


#port{position:fixed;inset:68px 0 0;display:grid;grid-template-columns:minmax(200px,.62fr) minmax(0,1.35fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:12px 16px;padding:0 16px 14px;max-width:1400px;margin:auto}
#mate{position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
#talk{background:var(--paper);border-radius:18px;padding:10px 16px;font-weight:700;position:relative;margin-bottom:12px}#talk::after{content:'';position:absolute;left:50%;bottom:-11px;border:12px solid transparent;border-top-color:var(--paper);border-bottom:0;margin-left:-12px}
#mateI{flex:0 1 auto;min-height:0;max-height:calc(100% - 90px);max-width:100%;object-fit:contain;filter:drop-shadow(0 8px 8px rgba(40,20,10,.35))}
#seas{display:grid;gap:10px;grid-template-rows:auto repeat(3,minmax(0,1fr))}#seas h2,#board h2{font-size:24px;color:#fff;background:var(--deep);border-radius:22px;padding:8px 20px;justify-self:start;min-height:42px;display:flex;align-items:center}#seas h2 .go{font-size:18px;min-height:36px;padding:4px 16px;margin-right:-12px}
.sea{display:grid;grid-template-columns:minmax(90px,26%) minmax(0,1fr) auto;gap:4px 14px;background:var(--paper);border-radius:18px;overflow:hidden;align-items:center;padding-right:14px}
.sea>img{width:100%;height:100%;object-fit:cover;object-position:28% 40%;min-height:96px}
.sea h3{font-size:23px}.sea p{margin:2px 0;font-size:15px;color:var(--soft)}.sea p b{color:var(--ink)}
.chips{display:flex;flex-wrap:wrap;gap:5px;max-height:58px;overflow:hidden}.chips span{background:#e3f1f6;border-radius:8px;padding:1px 8px;font-size:14px;font-weight:700;white-space:nowrap}
#board{display:grid;grid-template-rows:auto minmax(0,1fr);gap:10px}
#bd{background:#23405a;color:#fff;border-radius:18px;padding:12px 14px;overflow:auto;border:6px solid #b98657}
#news{margin:0 0 8px;padding:0 0 8px;list-style:none;border-bottom:2px dashed rgba(255,255,255,.3);font-size:15px}#news li{padding:1px 0}
.pr{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:8px;align-items:center;padding:3px 0;font-weight:700}.pr img{width:44px;height:30px;object-fit:contain}.pr small{color:#bcd3e4;font-size:13px;display:block;font-weight:500;line-height:1.2}
.pr b{font-variant-numeric:tabular-nums;font-size:18px;white-space:nowrap}#bd .up{color:#ff9c8f}#bd .dn{color:#93c5ff}
#gear{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:10px;justify-content:center}#gear button{background:rgba(255,250,240,.95);border-radius:16px;padding:6px 18px;font-family:Jua,sans-serif;font-size:18px;min-height:50px}#gear small{font:500 13px/1.1 "Noto Sans KR",sans-serif;color:var(--soft);display:block}#gear #bRank{background:var(--coral);color:#fff}
@media(max-width:860px){#port{inset:104px 0 0;display:block;overflow:auto;padding:0 10px 16px}#mate{flex-direction:row;gap:12px;justify-content:flex-start;margin-bottom:10px}#talk{margin:0;order:2;flex:1}#talk::after{display:none}#mateI{height:110px;max-height:110px}#seas{grid-template-rows:none;margin-bottom:14px}.sea{grid-template-columns:78px minmax(0,1fr);padding:0 10px 0 0}.sea>img{grid-row:1/3}.sea .go{margin-bottom:8px;justify-self:start}.sea>div{padding-top:8px}#bd{max-height:none}#gear{margin-top:14px}#gear button{flex:1 1 30%;padding:6px 8px;font-size:17px}}

.ic{width:34px;height:34px;object-fit:contain;flex:none}.pill .ic{margin:-4px 0 -4px -8px}#gear button:has(.ic){display:flex;align-items:center;gap:8px;text-align:left}#gear .ic{width:38px;height:38px}#seas h2 .ic,#board h2 .ic{margin:-6px 8px -6px -8px}.chips i{font-style:normal}
.lock>img{filter:grayscale(1) brightness(.6);opacity:.5}.need{font-weight:700;color:var(--soft);font-size:15px}
.rod.gp{grid-template-columns:minmax(0,1fr) auto}.rod.gp>img{grid-column:1/-1;width:100%;height:64px;object-fit:contain;object-position:left}.rod.gp>div{grid-column:1}.rod.bt{grid-template-columns:150px minmax(0,1fr) auto}.rod.bt>img{grid-column:1;height:96px;object-position:center}.rod.bt>div{grid-column:2}
@media(max-width:560px){.rod.bt{grid-template-columns:96px minmax(0,1fr)}.rod.bt>button{grid-column:1/-1}}
@media(min-width:861px){
#port{grid-template-columns:minmax(130px,.42fr) minmax(0,1.75fr) minmax(250px,.72fr)}
#seas{grid-template-rows:auto minmax(0,1fr)}
#map{position:relative;align-self:start;justify-self:center;width:min(100%,calc((100vh - 214px)*1.777));aspect-ratio:16/9;background:url(${ART}/bg/BG-Voyage-Map.webp) center/100% 100%;border-radius:18px;container-type:inline-size;filter:drop-shadow(0 8px 14px rgba(40,20,10,.4))}
.sea{position:absolute;display:block;background:none;overflow:visible;padding:0;text-align:center;width:29%;top:15.5%}.sea.z1{left:4%}.sea.z2{left:35.6%}.sea.z3{left:66.6%}.sea>img{display:none}
.inf{background:rgba(255,250,240,.9);border-radius:16px;padding:1.1cqw 1cqw 2.9cqw}.sea .go{position:relative;margin-top:-1.9cqw;font-size:clamp(17px,2.7cqw,26px);padding:4px 26px;min-height:44px}
.sea h3{font-size:clamp(18px,3cqw,30px)}.sea p{font-size:clamp(13px,1.8cqw,18px);margin:.2cqw 0;line-height:1.35}.sea .chips{justify-content:center;max-height:none;margin-top:.5cqw}.sea .chips span{font-size:clamp(13px,1.6cqw,16px);padding:0 7px}
.sea .go:disabled{opacity:1;background:#cfc6b2;color:#6b6250;box-shadow:none}
}
@media(max-width:860px){#map{display:grid;gap:10px}}


#reveal{position:fixed;inset:0;display:grid;place-items:center;overflow:hidden;background:rgba(8,30,66,.94);color:#fff;text-align:center;z-index:5;cursor:pointer}
#rays{position:absolute;left:50%;top:44%;width:240vmax;height:240vmax;margin:-120vmax;opacity:0;background:repeating-conic-gradient(var(--c) 0 7deg,transparent 7deg 18deg);-webkit-mask:radial-gradient(circle,#000 6%,transparent 38%);mask:radial-gradient(circle,#000 6%,transparent 38%)}
#card{position:relative;padding:16px;width:min(620px,100%)}
#gradeT{font-family:Jua,sans-serif;font-size:clamp(28px,6vw,44px);color:var(--c);min-height:1.2em;opacity:0}
#pic{position:relative;height:min(34vh,290px);display:grid;grid-template-rows:100%;place-items:center}
#pic::before{content:'';position:absolute;left:50%;top:50%;width:min(56vh,460px);height:min(56vh,460px);transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(150,225,255,.75),rgba(90,180,230,.3) 45%,transparent 68%)}
#pic img{position:relative}
#pic img{height:100%;max-width:100%;object-fit:contain;filter:brightness(0)}
#nameT{font-size:clamp(36px,8vw,60px);opacity:0}
#sizeT{font-size:clamp(30px,6vw,46px);color:var(--sun);font-variant-numeric:tabular-nums;opacity:0}
#factT{font-size:18px;opacity:0;margin:6px 0 0}#factT small{display:block;font-size:15px;color:#c9dcee}
#stamps{display:flex;justify-content:center;gap:10px;min-height:48px;margin:8px 0}
#stamps span{font-family:Jua,sans-serif;font-size:24px;border-radius:12px;padding:5px 16px;background:var(--coral);animation:stamp .35s both cubic-bezier(.2,1.6,.4,1)}#stamps span.n{background:var(--sea)}
@keyframes stamp{from{transform:scale(2.6) rotate(-14deg);opacity:0}to{transform:scale(1) rotate(-3deg);opacity:1}}
#okB{opacity:0}
#reveal.s1 #pic{animation:leap .9s cubic-bezier(.2,.9,.3,1)}
@keyframes leap{0%{transform:translateY(60vh) rotate(-35deg) scale(.5)}70%{transform:translateY(-26px) rotate(6deg) scale(1.08)}100%{transform:none}}
#reveal.s2 #gradeT{opacity:1;animation:stamp .4s both}
#reveal.s2 #rays{opacity:.42;animation:spin 40s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
#reveal.s2 #pic{animation:shake .5s}
@keyframes shake{20%{transform:translateX(-12px)}45%{transform:translateX(11px)}70%{transform:translateX(-6px)}}
#reveal.s3 #pic img{filter:none;transition:filter .35s}
#reveal.s3 #nameT{opacity:1;animation:stamp .35s both}
#reveal.s3 #sizeT{opacity:1}
#reveal.s4 #factT,#reveal.s4 #okB{opacity:1;transition:opacity .3s}
.veil{position:fixed;inset:0;background:rgba(6,26,48,.62);display:grid;place-items:center;padding:14px;overflow:auto;z-index:6}
.sheet{width:min(720px,100%);background:var(--paper);border-radius:22px;padding:clamp(16px,3vw,28px)}
.sheet h1{font-size:clamp(36px,7vw,52px)}.sheet h2{font-size:32px}.sheet>p{margin:6px 0 14px;color:var(--soft)}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px}
.steps{display:grid;gap:10px;margin:0}.steps div{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;align-items:start}
.steps dt{font-family:Jua,sans-serif;font-size:21px;color:var(--coral)}.steps dd{margin:0}
.bl{background:#2f9be0;color:#fff;border-radius:6px;padding:0 7px;font-weight:700}.ye{background:var(--sun);border-radius:6px;padding:0 7px;font-weight:700}
details{margin-top:16px;border-top:2px solid #e8dcc0;padding-top:8px}summary{cursor:pointer;font-weight:700;min-height:32px}
.veil{position:fixed;inset:0;background:rgba(6,26,48,.62);display:grid;place-items:center;padding:14px;overflow:auto;z-index:6}
.sheet{width:min(720px,100%);background:var(--paper);border-radius:22px;padding:clamp(16px,3vw,28px)}
.sheet h1{font-size:clamp(36px,7vw,52px)}.sheet h2{font-size:32px}.sheet>p{margin:6px 0 14px;color:var(--soft)}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px}
.steps{display:grid;gap:10px;margin:0}.steps div{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;align-items:start}
.steps dt{font-family:Jua,sans-serif;font-size:21px;color:var(--coral)}.steps dd{margin:0}
.bl{background:#2f9be0;color:#fff;border-radius:6px;padding:0 7px;font-weight:700}.ye{background:var(--sun);border-radius:6px;padding:0 7px;font-weight:700}
details{margin-top:16px;border-top:2px solid #e8dcc0;padding-top:8px}summary{cursor:pointer;font-weight:700;min-height:32px}
.rods{display:grid;gap:10px;margin-top:12px}
.rod{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 14px;align-items:center;background:#fff;border-radius:16px;padding:12px 16px;border:3px solid transparent}.rod.on{border-color:var(--sea)}.rod>img{height:104px;width:80px;object-fit:contain}.rod>div{grid-column:2}.rod.np>div{grid-column:1/3}
.rod h3{font-size:22px}.rod p{margin:2px 0 6px;font-size:15px;color:var(--soft)}
.tags{display:flex;flex-wrap:wrap;gap:6px}.tags span{background:#e3f1f6;border-radius:8px;padding:2px 9px;font-size:14px;font-weight:700}
.zone{margin:18px 0 8px;font-size:22px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px}
.fc{position:relative;background:#dff0f6;border-radius:14px;padding:10px 8px;text-align:center;font-size:14px;color:var(--soft);min-height:148px}
.fc img{height:60px;max-width:100%;object-fit:contain;display:block;margin:0 auto 4px}
.fc b{display:block;color:var(--ink);font-size:16px}.fc strong{display:block;font-size:18px;color:var(--coral)}
.fc.no img{filter:brightness(0);opacity:.28}.fc.r{background:#e6ddf8}.fc.L{background:#ffe7a3}
.fc em{position:absolute;top:7px;left:7px;background:var(--coral);color:#fff;font:700 13px/1 "Noto Sans KR",sans-serif;border-radius:8px;padding:4px 6px}
#one{background:#fff;border-radius:14px;padding:10px 16px;margin:10px 0;min-height:48px;position:sticky;top:0;z-index:1}
#col .sheet,#pack .sheet{width:min(1060px,100%)}
#rList div,#sList div{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;border-top:2px solid #eee2c8;padding:5px 0}#rList b,#sList b{font-variant-numeric:tabular-nums}
.big{font-size:66px;color:var(--coral)}


#pack{align-items:start}#pack .sheet{padding-bottom:0}
#pGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px}
.pf{background:#e4eff4;border-radius:14px;padding:8px;text-align:center;border:4px solid transparent;position:relative}.pf[aria-pressed=true]{background:#fff3cd;border-color:var(--sun)}.pf.r{box-shadow:inset 0 0 0 2px #b99cf0}
.pf img{height:50px;max-width:100%;object-fit:contain;display:block;margin:auto}.pf b{display:block;font-size:16px}.pf span{display:flex;justify-content:space-between;font-weight:700;font-size:16px;padding:0 6px}.pf span i{font-style:normal;color:var(--coral)}
.pf[aria-pressed=true]::after{content:'실음';position:absolute;top:5px;right:5px;background:var(--coral);color:#fff;font:700 13px/1 "Noto Sans KR",sans-serif;border-radius:8px;padding:4px 6px}
#pBar{position:sticky;bottom:-14px;background:var(--paper);padding:12px 0 28px;margin-top:12px;border-top:2px solid #e8dcc0;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px 18px;align-items:center}
#hold{height:30px;border-radius:15px;background:#d5e3ea;position:relative;overflow:hidden}#hold i{position:absolute;inset:0;background:var(--sea);transform-origin:left;transition:transform .2s}#hold b{position:absolute;inset:0;display:grid;place-items:center;font-variant-numeric:tabular-nums;color:var(--ink);text-shadow:0 0 4px #fff,0 0 4px #fff}
#pSum{font-size:26px;color:var(--coral);white-space:nowrap}
@media(max-width:640px){#pGrid{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.pf{padding:5px 2px}.pf b{font-size:14px}.pf span{font-size:14px;padding:0 2px}#pBar{grid-template-columns:minmax(0,1fr) auto}#hold{grid-column:1/-1}}
.why{background:#e3f1f6;border-radius:14px;padding:12px 16px;margin-top:14px}


#rSea{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:8px 0 12px}#rSea button{display:grid;gap:4px;padding:0 0 8px;overflow:hidden;background:linear-gradient(#fffef8,#fbf0d6);border:3px solid #b98a4a;border-radius:14px;color:#3a2a18;font:500 15px/1.3 "Noto Sans KR",sans-serif}#rSea img{width:100%;height:74px;object-fit:cover}#rSea b{font:400 20px/1.2 Jua,sans-serif}#rSea button[aria-pressed=true]{border-color:#e8492f;box-shadow:0 0 0 3px #ffb52e;background:linear-gradient(#fff8d2,#ffdf7e)}
@media(max-width:560px){#rSea b{font-size:16px}#rSea .md{display:table;margin:2px auto 0}#rSea img{height:52px}}
/* 재질: 나무 보드, 양피지, 금테 단추, 이름표 (img/ui) */
.go,.sub,#bHome,#bExit,#gear button{background:none;box-shadow:none;border:0 solid transparent;border-image:url(${UI_DIR}/btn-gold.webp) 0 60 0 60 fill/0 28px/0 stretch;border-radius:22px;padding:4px 26px 9px;min-height:50px;font-family:Jua,sans-serif;font-weight:400;font-size:20px;color:#4a2300;text-shadow:0 1px 0 rgba(255,255,255,.55);transition:filter .12s}
.go{font-size:23px;min-height:54px}
.md{font-style:normal;font-size:.62em;color:#fff;border-radius:9px;padding:2px 9px 3px;vertical-align:.14em;white-space:nowrap;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.55),0 0 0 1.5px #3a2110}.m1{background:#1b9f8d}.m2{background:#e0611f}.m3{background:#7a2fc0}
.sub{border-image-source:url(${UI_DIR}/btn-blue.webp)}#bHome,#bExit,#gear #bRank{border-image-source:url(${UI_DIR}/btn-red.webp)}
#gear button{border-image-source:url(${UI_DIR}/btn-blue.webp);font-size:19px;padding:4px 24px 9px;min-height:58px;line-height:1.1}#gear #bHelp{border-image-source:url(${UI_DIR}/btn-teal.webp)}
.sub,#bHome,#bExit,#gear button{color:#fff;-webkit-text-stroke:3px rgba(6,28,58,.85);paint-order:stroke fill;text-shadow:none}#bHome,#gear #bRank{-webkit-text-stroke-color:rgba(80,12,6,.9)}.sub:disabled{-webkit-text-stroke:0}#gear small{-webkit-text-stroke:2.5px rgba(6,28,58,.85)}#gear #bRank{background:none;color:#fff}
#gear small{color:#e3f4ff;font:700 13px/1.15 "Noto Sans KR",sans-serif;margin-top:2px}
.go:hover,.sub:hover,#gear button:hover,#bHome:hover,#bExit:hover{filter:brightness(1.08)}
.go:active,.sub:active,#gear button:active,#bHome:active,#bExit:active{transform:translateY(2px);filter:brightness(.92);box-shadow:none}
.go:disabled,.sub:disabled,.sea .go:disabled{opacity:1;background:none;border-image-source:url(${UI_DIR}/btn-gray.webp);color:#4b4435;text-shadow:none;filter:none}
#sorts .sub[aria-pressed=true]{border-image-source:url(${UI_DIR}/btn-teal.webp)}
.pill,#pWhere,#seas h2,#board h2,#say{background:none;border:0 solid transparent;border-image:url(${UI_DIR}/plaque.webp) 0 68 0 68 fill/0 30px/0 stretch;border-radius:0;color:#fff;padding:4px 32px;min-height:50px;text-shadow:0 2px 2px rgba(0,10,30,.6)}
.pill b{color:#ffdb6b}.pill .ic{margin:-4px 0 -4px -4px}#seas h2,#board h2{font-size:23px;padding:2px 34px}
#say{padding:10px 40px;font-family:Jua,sans-serif;font-weight:400;font-size:21px}
#mini,.sheet,.inf{background:none;border:14px solid transparent;border-image:url(${UI_DIR}/paper.webp) 72 fill/36px stretch;border-radius:0}
.sheet{padding:clamp(8px,2vw,20px)}#mini{padding:0 12px 0 0}.inf{border-width:7px;border-image-width:24px}#pack .sheet{padding-bottom:0}
#talk{background:linear-gradient(#fffaf0,#f7e6c0);border:3px solid #4a2c14;box-shadow:inset 0 0 0 2px #e2b45a,0 4px 8px rgba(40,20,5,.35)}#talk::after{bottom:-15px;border-top-color:#4a2c14}
#bd{background:none;border:20px solid transparent;border-image:url(${UI_DIR}/board.webp) 88 fill/44px stretch;border-radius:0;padding:2px 4px;scrollbar-width:thin;scrollbar-color:#d4a24a transparent}
#news{margin-bottom:5px;padding-bottom:4px;font-size:14px;line-height:1.35;border-bottom:2px solid rgba(243,205,114,.45)}
#tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-bottom:6px;position:sticky;top:-2px;z-index:1}
#tabs button{background:linear-gradient(#254b7a,#17335a);border:2px solid #0a1a30;box-shadow:inset 0 0 0 1px rgba(243,205,114,.45);border-radius:10px 10px 4px 4px;color:#cfe2f5;font-family:Jua,sans-serif;font-size:16px;line-height:1.1;padding:3px 2px;min-height:44px}
#tabs small{display:block;font:500 12px/1.2 "Noto Sans KR",sans-serif;margin-top:2px}
#tabs button[aria-selected=true]{background:linear-gradient(#ffe99a,#f6b93a 60%,#dc8c1e);color:#432000;border-color:#3a1d08;box-shadow:inset 0 0 0 1.5px #fff6cf}
#prs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 4px}#prs p{grid-column:1/-1;margin:1px 0 0;font-size:12px;line-height:1.3;color:#cfe2f5}
.pr{grid-template-columns:34px minmax(0,1fr) auto;grid-template-rows:auto auto;gap:0 5px;padding:1px 6px 1px 4px;background:rgba(6,20,42,.5);border-radius:8px;box-shadow:inset 0 0 0 1px rgba(140,190,240,.2);line-height:1.15}
.pr img{width:34px;height:28px;grid-row:1/3}.pr span{grid-column:2/4;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pr b{font-size:14px;grid-column:3;grid-row:2}.pr small{grid-column:2;grid-row:2;font-size:12px;white-space:nowrap}
.rod,.fc,.pf,#one,.why{background:linear-gradient(#fffef8,#fbf0d6);border:2px solid #b98a4a;box-shadow:inset 0 0 0 2px rgba(255,255,255,.8),0 2px 4px rgba(80,45,10,.2)}
.rod.on{border:3px solid #2f97dc;background:linear-gradient(#f3fbff,#d5ecf9)}.fc.r{background:linear-gradient(#fbf6ff,#dccdf6);border-color:#8a65c4}.fc.L{background:linear-gradient(#fffbe0,#ffd976);border-color:#b9791f}.fc.no{background:linear-gradient(#e9e3d3,#d3c9b1);border-color:#a39678}
.pf.r{background:linear-gradient(#fbf6ff,#dccdf6);border-color:#8a65c4}.pf[aria-pressed=true]{background:linear-gradient(#fff8d2,#ffdf7e);border-color:#d8821a;box-shadow:inset 0 0 0 2px #fff,0 0 0 2px #ffb52e}
.sheet>p,.rod p,.fc,.sea p{color:#5b4a35}.chips span,.tags span{background:#fffdf4;box-shadow:0 0 0 1px #c9a266}
#pBar{background:linear-gradient(#f8e8c3,#f3dcab);border-top:3px solid #b98a4a;margin:12px -8px 0;padding:12px 10px 16px;bottom:-14px}
#hold{height:36px;border-radius:18px;background:linear-gradient(#0a1a30,#1d3f66);border:3px solid #d4902c;box-shadow:0 0 0 2px #2a140a,inset 0 2px 5px rgba(0,0,0,.6)}#hold i{background:linear-gradient(#a9ecff,#36a7ee 45%,#1259ac)}#hold b{color:#fff;text-shadow:0 0 3px #04101f,0 0 3px #04101f,0 1px 2px #04101f}
#pkW{background:#fff3c9;border:2px solid #e0a83c;border-radius:12px;padding:6px 14px;color:#5b3200!important;font-weight:700}
#pB2{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end}
.sea .go{min-height:50px;padding:2px 28px 7px}.cta{font-size:24px;min-height:60px;padding:4px 40px 10px}
@media(min-width:861px){#port{grid-template-columns:minmax(130px,.4fr) minmax(0,1.62fr) minmax(300px,.86fr)}
.cta{position:absolute;left:50%;bottom:4%;transform:translateX(-50%);white-space:nowrap}.cta:active{transform:translate(-50%,2px)!important}
.sea .go{margin-top:-1.4cqw}.inf{padding:.3cqw .2cqw 1.8cqw}.sea.here .inf{filter:drop-shadow(0 0 7px #ffd23f) drop-shadow(0 0 3px #ffd23f)}}
@media(min-width:861px) and (max-width:1180px){.sea .chips{display:none}#prs{grid-template-columns:minmax(0,1fr)}.cta{font-size:20px;padding:2px 28px 8px;min-height:50px;bottom:3%}}
@media(max-width:860px){.cta{order:-1;width:100%}.pill,#pWhere{padding:2px 22px;min-height:42px;border-image-width:0 22px}#say{font-size:18px;padding:8px 32px}
.sea{background:linear-gradient(#fffef8,#f7e6c0);border:3px solid #6b3f18;box-shadow:inset 0 0 0 2px #e2b45a}.inf{border:0;border-image:none}#gear button{padding:4px 12px 9px;font-size:17px}#bHome,#bExit{padding:2px 20px 7px;min-height:42px}}
@media(max-width:640px){#pBar{grid-template-columns:minmax(0,1fr) auto}#mini{grid-template-columns:96px auto}#mini img{width:96px}}

/* 웹앱에서 더한 것 */
#toast{position:absolute;left:50%;top:84px;transform:translateX(-50%);z-index:9;background:#7d1f12;color:#fff;border:3px solid #ffd9a0;border-radius:16px;padding:10px 22px;font-weight:700;font-size:18px;text-align:center;max-width:calc(100% - 32px);box-shadow:0 8px 24px rgba(0,20,40,.45)}
#load{position:absolute;inset:0;z-index:8;display:grid;place-content:center;justify-items:center;gap:14px;background:var(--deep);color:#fff;font-family:Jua,"Noto Sans KR",sans-serif;font-size:26px;text-align:center;padding:20px}
.fc i{display:block;font-style:normal;font-weight:700;font-size:13px;color:#8a4a00}
.note{background:#fff3c9;border:2px solid #e0a83c;border-radius:12px;padding:8px 14px;color:#5b3200;font-weight:700;margin:10px 0 0}
#stamps span.p{background:#b9791f}`;

export const BIGCATCH_HTML = `<div id="app"><div id="stage"><canvas id="cv" aria-label="낚시 화면. 길게 눌러 던지고, 바늘이 칸에 들어올 때 누르세요."></canvas>
  <div id="top"><div class="pill" id="pWhere"></div><div class="pill" id="p1"></div><div class="pill" id="p2"></div><div class="pill" id="p3"></div><button id="bHome" class="hide">항구에 들르기</button><button id="bExit" class="hide">나가기</button></div>
  <div id="mini" class="hide"><img id="mI" alt=""><b id="mN"></b><span id="mS"></span></div>
  <div id="say" class="hide" role="status"></div>
</div>

<div id="port"><div id="mate"><div id="talk"></div><img id="mateI" alt=""></div><div id="seas"></div><div id="board"><h2><img class="ic" alt="" src="${ART}/icon/ICON-3-Market.webp">오늘의 시세</h2><div id="bd"><ul id="news"></ul><div id="tabs" role="tablist"></div><div id="prs"></div></div></div>
  <div id="gear"><button id="bNav">항해사<small id="gN"></small></button><button id="bBoat">배<small id="gB"></small></button><button id="bRod">낚싯대<small id="gR"></small></button><button id="bCol"><img class="ic" alt="" src="${ART}/icon/ICON-5-Fish-Book.webp"><span>어종 도감<small id="gC"></small></span></button><button id="bRank"><img class="ic" alt="" src="${ART}/icon/ICON-6-Trophy.webp">공인 도전</button><button id="bHelp">도움말</button></div></div>

<div id="reveal" class="hide"><div id="rays"></div><div id="card"><div id="gradeT"></div><div id="pic"><img id="picI" alt=""></div><div id="nameT" class="jua"></div><div id="sizeT" class="jua"></div><div id="stamps"></div><p id="factT"></p><button class="go" id="okB">계속하기</button></div></div>
<div class="veil hide" id="help"><div class="sheet"><h1>월척의 바다</h1><p>좋은 선장은 잘 낚고, 더 잘 골라 싣습니다.</p><dl class="steps">
  <div><dt>시세 보기</dt><dd>우리 반이 지난 장날에 많이 판 어종은 싸지고, 적게 판 어종은 비싸져요. 시세를 보고 어느 바다로 나갈지 정하세요.</dd></div>
  <div><dt>낚시</dt><dd>길게 눌러 던지고, <b>느낌표</b>가 뜨면 누르세요. 바늘이 <span class="bl">파란 칸</span>에 있을 때 누르면 끌려오고, <span class="ye">노란 칸</span>은 두 배예요. 떡밥은 30개예요.</dd></div>
  <div><dt>바다</dt><dd>햇살 연안은 이지, 노을 바다는 하드, 달빛 심해는 익스트림이에요. 어려운 바다일수록 비싼 물고기가 살지만 놓치기 쉬워요. 좋은 낚싯대가 큰 힘이 돼요.</dd></div>
  <div><dt>짐 싣기</dt><dd>배에 실을 수 있는 무게가 정해져 있어요. 마법 어창이 큰 물고기를 줄여 싣지만, 모두 실을 수는 없어요.</dd></div>
  <div><dt>도감 점수</dt><dd>이번 달에 낚은 어종마다 점수를 한 번씩 받아요. 같은 어종은 가장 큰 한 마리만 세고, 크게 낚을수록 점수가 올라가요. 이 점수로 이번 달 순위를 정하고, 다음 달에는 새로 시작해요. 도감은 그대로 남아요.</dd></div>
  <div><dt>판매</dt><dd>실은 물고기를 어시장에 팔면 골드를 벌고, 그날 항해가 끝나요. 그 전에는 항구에 들러 다른 바다로 옮겨도 돼요. 바다에 새로 들어갈 때마다 출항료를 내요. 전설의 물고기는 팔 수 없고 도감에 이름을 남겨요.</dd></div></dl>
  <p class="note" style="word-break:keep-all">도움 준 사람들 : 부희주, 이태우, 한서현</p><div class="row"><button class="go" data-x="help">알겠어요</button></div>
  </div></div>
<div class="veil hide" id="shop"><div class="sheet"><h2 id="shH"></h2><p id="shP"></p><div class="rods" id="rods"></div><div class="row"><button class="go" data-x="shop">닫기</button></div></div></div>
<div class="veil hide" id="col"><div class="sheet"><h2>어종 도감</h2><p id="colT"></p><div id="one" role="status">카드를 누르면 설명이 나와요.</div><div id="cards"></div><div class="row"><button class="go" data-x="col">닫기</button></div></div></div>

<div class="veil hide" id="pack"><div class="sheet"><h2>무엇을 실을까요?</h2><p id="pkP"></p><p id="pkW"></p><div class="row" style="margin-top:0" id="sorts"></div><div id="pGrid"></div><div id="pBar"><div id="hold"><i></i><b></b></div><div id="pSum" class="jua"></div><button class="go" id="bSell">어시장에 팔기</button><div id="pB2"><button class="sub" id="bMore">더 낚으러 가기</button><button class="sub" id="bBack">항구로</button></div></div></div></div>
<div class="veil hide" id="sold"><div class="sheet"><h2>오늘의 장부</h2><div id="sBig" class="jua big"></div><div id="sList"></div><div id="sWhy" class="why"></div><div class="row"><button class="go" data-x="sold">항구로</button></div></div></div>

<div class="veil hide" id="rank"><div class="sheet"><h2>공인 도전</h2><p>바다 한 곳을 골라 떡밥 15개로 도전해요. 낚은 물고기의 점수를 모두 더해 순위를 정해요.</p><div id="rSea"></div><dl class="steps"><div><dt>바다</dt><dd>한 번 고르면 끝날 때까지 바꿀 수 없어요. 쉬운 바다에서 많이 낚을지, 어려운 바다에서 큰 점수를 노릴지 정하세요.</dd></div><div><dt>조건</dt><dd>모두 샛별 낚싯대를 써요. 항해사 능력은 적용되지 않아요.</dd></div><div><dt>기회</dt><dd>공인 도전은 단 한 번이에요. 창이 닫혀도 이어서 할 수 있지만, 던져 놓은 떡밥은 쓴 것으로 계산해요.</dd></div><div><dt>점수</dt><dd>낚기 어려운 물고기일수록 점수가 높아요. 햇살 연안 15마리, 노을 바다 10마리, 달빛 심해 3마리가 평균 점수로 비슷해요.</dd></div><div><dt>동점</dt><dd>합계가 같으면 물고기를 더 크게 낚은 사람이 앞서요. 노란 칸을 많이 맞히고 빨리 끌어올릴수록 커져요.</dd></div></dl><p id="rBest" class="note"></p><div class="row"><button class="go" id="rGo"></button><button class="sub" data-x="rank">나중에</button></div></div></div>
<div class="veil hide" id="rEnd"><div class="sheet"><h2 id="rH"></h2><div id="rBig" class="jua big"></div><p id="rSub"></p><div id="rList"></div><div class="row"><button class="go" id="rDone">항구로</button></div></div></div>
<div class="veil hide" id="net"><div class="sheet"><h2>연결이 잠시 끊겼어요</h2><p id="netP"></p><div class="row"><button class="go" id="netB">다시 보내기</button></div></div></div>
<div id="toast" class="hide" role="alert"></div><div id="load">바다로 가는 중이에요…</div></div>`;
