/* Site buddy: an 8-bit project engineer (buddy-pixel.js) who now and then scurries along the
 * bottom edge of the app — sometimes after a drawing, sometimes into a faceplant — and says a
 * construction one-liner when clicked. Ported from the Command Center's site buddy.
 *
 * RULES (tests/buddy.test.cjs pins the logic):
 *  - The wrapper and the bubble are pointer-events:none, always. Only the sprite itself (and
 *    the bubble's close button) take the pointer, so he never blocks the page.
 *  - Never over a canvas, iframe, modal, menu, map panel or anything you can press (a button,
 *    link, field, clickable row); a plain read-only table is fine. Gone while a sheet, dialog,
 *    popover, picker, map panel/tray or toast is open, while the tab is hidden, under reduced
 *    motion, on screens under 700 px, and when Settings ▸ Site buddy is off (localStorage
 *    oym_buddy = '0'; absent means on).
 *  - Click density per screen region (a coarse grid, decayed, kept in memory and in
 *    localStorage oym_buddy_heat): he only roams the bottom-edge cells people rarely click.
 *  - At most one appearance every 45–90 s, for 8–12 s. When the pointer comes near he stops,
 *    turns to face it and waves; while hovered he stays put.
 *  - Click: a hop and a speech bubble (a different line each time, never the same twice in a
 *    row); clicking again advances the line; the bubble goes after ~5 s, on Escape, or on its
 *    close button.
 *  - Tiny CPU: one frame loop (OYPixel.tick) only while he is on screen, plus one timer.
 * Needs window.OYPixel (buddy-pixel.js, loaded deferred before this file). Original art. */
(function(){
'use strict';
const KEY='oym_buddy', HEAT_KEY='oym_buddy_heat';
const COLS=12, ROWS=8, HALF_LIFE=30*60*1000;
const PX=3, SW=16*PX, SHH=19*PX;
const LINES=[
  "RFI submitted. Response due in 7 days. Or 70.",
  "Submittal came back revise and resubmit. Again.",
  "Inspector on site. Everybody look busy. Safely.",
  "It was like that when we got here.",
  "Punch list item 1 of 412: fix the punch list.",
  "Concrete doesn't dry. It cures. Big difference.",
  "Measure twice, pour once.",
  "As-built: what we built. As-designed: what we hoped.",
  "Steel's on site. The bolts are in another state.",
  "Field verify. Then field verify that.",
  "Hard hat on. Glasses on. Coffee in hand.",
  "Float belongs to the project. Allegedly.",
  "The schedule is a living document. It's resting.",
  "There's no such thing as a small change order.",
  "Rain day. The concrete is not amused.",
  "Approved as noted. The notes are four pages.",
  "Shop drawings: where the real design happens.",
  "Toolbox talk today: don't stand under the pick.",
  "Slump test passed. Our knees did not.",
  "Rebar inspection at 7. Cages tied at 6:59.",
  "Clash detected: duct vs. beam. Beam wins.",
  "The crane is booked. The wind didn't get the memo.",
  "Look-ahead says three weeks. Reality says four.",
  "Keep the laydown yard tidy. Future you says thanks.",
  "Daily report: weather good, morale better.",
  "Cylinders broke at 5,200 psi. Nice.",
  "If it isn't documented, it didn't happen.",
  "Cure the slab. Wet burlap, happy slab.",
  "Pre-pour checklist done. Pump truck 20 minutes out.",
  "Topping out soon. Somebody find the little tree.",
  "Closeout starts on day one. Supposedly."];
/* What he must never stand over, and what means "an overlay is open" in this app: the export,
   settings and category sheets (.back), the command dialog, the theme popover (.pop), the map's
   project picker, side panel and unplaced tray, the markdown menu, the food picker, a toast,
   and the sign-in gate (he is a signed-in perk; the gate sits above him anyway). */
const BLOCK='canvas,iframe,button,a[href],input,select,textarea,summary,label,[onclick],[role="button"],[role="option"],[contenteditable="true"],[draggable="true"],dialog,[role="dialog"],[role="menu"],[role="listbox"],[role="grid"],.back,.pop,.sheet,.mp-panel,.mp-tray,.mp-pick,.markdown-menu,.fit-food-panel,.toast,video';
const OPEN='.gate:not([hidden]),.back:not([hidden]),dialog[open],.pop:not([hidden]),.mp-pick,.mp-panel,.mp-tray,.markdown-menu:not([hidden]),.fit-food-panel:not([hidden]),.toast.show,[role="menu"]:not([hidden])';

/* ── pure logic (tested) ── */
function enabled(store){ try{ return (store||localStorage).getItem(KEY)!=='0'; }catch(_){ return true; } }
function heatNew(){ return {t:0,h:new Array(COLS*ROWS).fill(0)}; }
function heatDecay(st,now){
  if(st.t&&now>st.t){ const k=Math.pow(.5,(now-st.t)/HALF_LIFE); for(let i=0;i<st.h.length;i++)st.h[i]*=k; }
  st.t=now; return st;
}
function cellOf(x,y,w,h){ const c=Math.min(COLS-1,Math.max(0,Math.floor(x/w*COLS))), r=Math.min(ROWS-1,Math.max(0,Math.floor(y/h*ROWS))); return r*COLS+c; }
function heatAdd(st,x,y,w,h,now){ heatDecay(st,now); st.h[cellOf(x,y,w,h)]+=1; return st; }
/* A lane = a run of at least two quiet bottom-row cells. Quiet = under one decayed click and
   no busier than the bottom row's median. Returns {c0,c1} (inclusive columns) or null. */
function pickLane(h,rnd){
  const row=h.slice((ROWS-1)*COLS,ROWS*COLS), sorted=[...row].sort((a,b)=>a-b), med=sorted[Math.floor(COLS/2)];
  const quiet=row.map(v=>v<1&&v<=med);
  const lanes=[]; let s=-1;
  for(let c=0;c<=COLS;c++){ if(c<COLS&&quiet[c]){ if(s<0)s=c; } else { if(s>=0&&c-s>=2)lanes.push({c0:s,c1:c-1}); s=-1; } }
  if(!lanes.length)return null;
  return lanes[Math.floor((rnd||Math.random)()*lanes.length)%lanes.length];
}
function nextLine(prev,rnd){ let i=Math.floor((rnd||Math.random)()*LINES.length)%LINES.length; if(i===prev)i=(i+1)%LINES.length; return i; }
/* env: {enabled, hidden, reduced, width, modal} */
function canShow(env){ return !!env.enabled&&!env.hidden&&!env.reduced&&env.width>=700&&!env.modal; }
function isBlocking(node){ return !!(node&&node.closest&&node.closest(BLOCK)); }
function markup(){
  return '<div id="oyBuddy" aria-live="off" style="position:fixed;left:0;bottom:6px;width:'+SW+'px;height:'+SHH+'px;z-index:25;pointer-events:none;display:none;opacity:0;transition:opacity .3s ease">'
    +'<svg class="oyb-paper" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none"></svg>'
    +'<div class="oyb-hit" role="button" aria-label="Site buddy — click for a construction tip" style="position:absolute;left:0;top:0;width:'+SW+'px;height:'+SHH+'px;pointer-events:auto;cursor:pointer;-webkit-tap-highlight-color:transparent">'
    +'<svg width="'+SW+'" height="'+SHH+'" viewBox="0 0 '+SW+' '+SHH+'" aria-hidden="true" style="display:block;overflow:visible;pointer-events:none"></svg></div>'
    +'<div class="oyb-bubble" role="status" hidden style="position:absolute;bottom:'+(SHH+8)+'px;left:0;width:max-content;max-width:240px;pointer-events:none;'
    +'padding:7px 26px 7px 10px;border-radius:10px;background:var(--raise,#141821);color:var(--text,#E5E7EB);border:1px solid var(--line-2,rgba(255,255,255,.12));'
    +'box-shadow:0 6px 18px rgba(0,0,0,.35);font:500 12px/1.4 Inter,system-ui,sans-serif">'
    +'<span class="oyb-text"></span><button type="button" class="oyb-x" data-esc-close aria-label="Close tip" style="position:absolute;top:3px;right:3px;width:20px;height:20px;'
    +'border:0;border-radius:6px;background:transparent;color:inherit;opacity:.65;cursor:pointer;pointer-events:auto;font:16px/1 system-ui">×</button></div></div>';
}

/* ── runtime ── */
const B={heat:null,root:null,hit:null,pe:null,paper:null,bubble:null,text:null,timer:0,off:null,visible:false,
  line:-1,hovered:false,ptr:null,saveT:0};
function heat(){
  if(!B.heat){ B.heat=heatNew(); try{ const v=JSON.parse(localStorage.getItem(HEAT_KEY)||'null'); if(v&&Array.isArray(v.h)&&v.h.length===COLS*ROWS)B.heat={t:+v.t||0,h:v.h.map(n=>+n||0)}; }catch(_){} }
  return B.heat;
}
function saveHeat(force){
  const now=Date.now(); if(!force&&now-B.saveT<30000)return; B.saveT=now;
  try{ const st=heatDecay(heat(),now); localStorage.setItem(HEAT_KEY,JSON.stringify({t:st.t,h:st.h.map(v=>Math.round(v*100)/100)})); }catch(_){}
}
function reducedNow(){ const P=window.OYPixel; return P?P.reduced():true; }
function modalOpen(){ for(const n of document.querySelectorAll(OPEN)){ if(n.getClientRects().length)return true; } return false; }
function env(){ return {enabled:enabled(),hidden:document.hidden,reduced:reducedNow(),width:window.innerWidth,modal:modalOpen()}; }
/* Clear under the strip from x0 to x1 at his height? Samples a few points. */
function clearAt(x0,x1){
  const y0=window.innerHeight-6-SHH, ys=[y0+6,y0+SHH/2,y0+SHH-4];
  for(let x=x0;x<=x1;x+=Math.max(24,(x1-x0)/6))for(const y of ys){
    const stack=document.elementsFromPoint?document.elementsFromPoint(x,y):[];
    const top=stack.find(n=>!(B.root&&B.root.contains(n)));
    if(isBlocking(top))return false;
  }
  return true;
}
function schedule(ms){ clearTimeout(B.timer); if(!enabled())return; B.timer=setTimeout(appear,ms!=null?ms:45000+Math.random()*45000); }
function build(){
  if(B.root&&B.root.isConnected)return true;
  const P=window.OYPixel; if(!P||!document.body)return false;
  const wrap=document.createElement('div'); wrap.innerHTML=markup(); B.root=wrap.firstChild; document.body.appendChild(B.root);
  B.hit=B.root.querySelector('.oyb-hit'); B.bubble=B.root.querySelector('.oyb-bubble'); B.text=B.root.querySelector('.oyb-text');
  B.pe=P.makePix(B.hit.querySelector('svg'),PX); B.paper=P.makePaper(B.root.querySelector('.oyb-paper'),2);
  B.hit.addEventListener('click',onClick);
  B.hit.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); onClick(); } else if(e.key==='Escape'&&!B.bubble.hidden){ e.preventDefault(); bubbleHide(); } });
  B.hit.addEventListener('pointerenter',()=>{ B.hovered=true; });
  B.hit.addEventListener('pointerleave',()=>{ B.hovered=false; });
  B.root.querySelector('.oyb-x').addEventListener('click',e=>{ e.stopPropagation(); bubbleHide(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&B.bubble&&!B.bubble.hidden)bubbleHide(); });
  return true;
}
function bubbleShow(text,ms){
  B.text.textContent=text; B.bubble.hidden=false; B.s.bubbleT=ms||5;
}
function bubbleHide(){ if(B.bubble)B.bubble.hidden=true; if(B.s)B.s.bubbleT=0; }
function onClick(){
  if(!B.visible)return;
  B.line=nextLine(B.line); bubbleShow(LINES[B.line],5); B.s.hop=0; B.s.stay=Math.max(B.s.stay,6.5);
}
function onPtr(e){ B.ptr={x:e.clientX,y:e.clientY}; }
function appear(force){
  if(!force&&!canShow(env())){ schedule(20000); return; }
  if(!build()){ schedule(20000); return; }
  const lane=pickLane(heatDecay(heat(),Date.now()).h);
  if(!lane){ schedule(); return; }
  const cw=window.innerWidth/COLS, x0=lane.c0*cw+8, x1=(lane.c1+1)*cw-SW-8;
  if(x1-x0<SW||!clearAt(x0,x1+SW)){ schedule(20000); return; }
  const P=window.OYPixel;
  B.s={t:0,x:Math.random()<.5?x0:x1,x0,x1,dir:0,life:8+Math.random()*4,stay:0,hop:-1,bubbleT:0,chase:Math.random()<.55,
    ch:new P.Chaser(),check:0,quipAt:Math.random()<.35?2.5+Math.random()*3:-1,out:-1,lastF:-1};
  B.s.dir=B.s.x===x0?1:-1;
  B.visible=true; B.root.style.display=''; B.hit.tabIndex=0; bubbleHide();
  frame(0); void B.root.offsetWidth; B.root.style.opacity='1';
  document.addEventListener('pointermove',onPtr,{passive:true});
  B.off=P.tick(frame);
}
function vanish(now){
  if(!B.root)return;
  B.visible=false; if(B.off){ B.off(); B.off=null; }
  document.removeEventListener('pointermove',onPtr);
  bubbleHide(); B.hit.removeAttribute('tabindex'); B.hit.blur&&B.hit.blur(); B.hovered=false;
  B.root.style.opacity='0';
  if(now)B.root.style.display='none'; else setTimeout(()=>{ if(!B.visible&&B.root)B.root.style.display='none'; },320);
  schedule();
}
function frame(dt){
  const P=window.OYPixel, s=B.s; if(!s||!B.root.isConnected){ vanish(true); return; }
  s.t+=dt; s.check-=dt;
  if(s.check<=0){ s.check=.25; if(!canShow(env())||!clearAt(s.x,s.x+SW)){ vanish(true); return; } }
  if(s.bubbleT>0){ s.bubbleT-=dt; if(s.bubbleT<=0)bubbleHide(); }
  if(s.stay>0)s.stay-=dt;
  const cx=s.x+SW/2, cy=window.innerHeight-6-SHH/2;
  const near=B.ptr&&Math.hypot(B.ptr.x-cx,B.ptr.y-cy)<110;
  const held=near||B.hovered||s.bubbleT>0||s.stay>0;
  if(!held&&s.t>=s.life&&s.out<0){ s.out=0; vanish(); return; }
  let o, dx=0, mode='chase', lift=0;
  const F=P.runF(s.t);
  if(s.hop>=0){ s.hop+=dt; lift=-Math.round(14*Math.sin(Math.PI*Math.min(1,s.hop/.35))/PX)*PX; if(s.hop>=.35)s.hop=-1; }
  if(near||B.hovered||s.bubbleT>0){
    if(B.ptr)s.dir=B.ptr.x<cx?-1:1;
    o={legs:s.hop>=0?'tuck':'stand',arm:(near||B.hovered)&&Math.floor(s.t*4)%2?'wave':'a',flame:s.hop>=0?Math.floor(s.t*12)%2:-1};
    mode='held';
  } else {
    s.ch.step(dt,s.t,true);
    const cp=P.chasePose(s.ch,s.t,dt); o=cp.o; dx=cp.dx; mode=cp.paper;
    if(!cp.stop){ s.x+=s.dir*dt*70; if(s.x>s.x1){ s.x=s.x1; s.dir=-1; } if(s.x<s.x0){ s.x=s.x0; s.dir=1; } }
    if(!cp.stop&&F%2)lift-=PX;
  }
  if(s.quipAt>0&&s.t>=s.quipAt&&s.bubbleT<=0){ s.quipAt=-1; B.line=nextLine(B.line); bubbleShow(LINES[B.line],3); }
  B.pe.set(Object.assign({},o,{lift:(o.lift||0)+lift/PX})); B.pe.at(0,0,s.dir<0);
  const rx=Math.round(s.x+(s.dir<0?-dx:dx)*PX);
  B.root.style.transform='translate('+rx+'px,0)';
  // the drawing: ahead of him while he chases it, gone when he stops to talk
  const pg=B.paper.g;
  if(!s.chase||mode==='held'&&!s.ch.state){ pg.setAttribute('display','none'); }
  else { pg.setAttribute('display','inline');
    const ax=s.dir>0?SW+6:-22, ay=-8-(Math.floor(s.t*4)%2?2:0);
    const tp=P.paperTarget(mode,0,0,PX,s.dir,ax,ay,16); B.paper.follow(tp[0],tp[1],dt,mode==='held'||mode==='hand'?30:9); B.paper.frame(mode==='held'?0:Math.floor(s.t*8)%2); }
  // Keep the bubble on screen: it leans the way he faces, but never past either edge.
  if(!B.bubble.hidden){ const bw=B.bubble.offsetWidth; let L=s.dir<0?SW-bw+12:12;
    L=Math.min(L,window.innerWidth-8-rx-bw); L=Math.max(L,8-rx); B.bubble.style.left=Math.round(L)+'px'; }
}
function setEnabled(on){
  try{ if(on)localStorage.removeItem(KEY); else localStorage.setItem(KEY,'0'); }catch(_){}
  if(!on){ clearTimeout(B.timer); if(B.root){ vanish(true); clearTimeout(B.timer); B.root.remove(); B.root=null; } }
  else schedule();
}
function init(){
  if(init.done)return; init.done=true;
  // Click density: every press anywhere, by coarse region (capture, passive; no DOM work).
  document.addEventListener('pointerdown',e=>{ if(B.root&&B.root.contains(e.target))return;
    heatAdd(heat(),e.clientX,e.clientY,window.innerWidth||1,window.innerHeight||1,Date.now()); saveHeat(); },{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{ if(document.hidden){ saveHeat(true); if(B.visible)vanish(true); } });
  schedule();
}
window.OYBuddy={enabled:()=>enabled(),setEnabled,show:()=>appear(true),hide:()=>B.visible&&vanish(true),
  _:{COLS,ROWS,HALF_LIFE,LINES,BLOCK,heatNew,heatDecay,heatAdd,cellOf,pickLane,nextLine,canShow,isBlocking,enabled,markup,state:B}};
if(typeof document!=='undefined'&&document.addEventListener){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init); else init();
}
})();
