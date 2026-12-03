/* Site buddy: an 8-bit project engineer (buddy-pixel.js) who lives along the bottom edge of
 * the app while it is on — he roams a quiet stretch, sits down for a while (legs swinging,
 * blinking, sometimes reading the drawing), chases the drawing or faceplants, then wanders to
 * another quiet stretch — and says a construction one-liner when clicked. Ported from the
 * Command Center's site buddy.
 *
 * RULES (tests/buddy.test.cjs pins the logic):
 *  - The wrapper and the bubble are pointer-events:none, always. Only the sprite itself (and
 *    the bubble's close button) take the pointer, so he never blocks the page.
 *  - He settles only where nothing under him can be pressed (a canvas, iframe, modal, menu, map
 *    panel, button, link, field, clickable row; a plain read-only table is fine) and where
 *    people rarely click (a coarse grid of presses, decayed, kept in memory and in localStorage
 *    oym_buddy_heat). If the ground under him turns pressable or busy he WALKS to the nearest
 *    quiet stretch; with none left he sits in the less-clicked bottom corner.
 *  - Always on screen while on. Hidden only when the tab is hidden (the loop pauses), on
 *    screens under 700 px, and when Settings ▸ Site buddy is off (localStorage oym_buddy = '0';
 *    absent means on). Sheets, dialogs and the sign-in gate simply cover him. Reduced motion:
 *    he sits still, still clickable.
 *  - Pointer near: he stops, turns to face it and waves; hovered, he stays put. Click: a hop
 *    and a speech bubble (never the same line twice running; click again for the next); it
 *    goes after ~5 s, on Escape or its close button, and never runs past either screen edge.
 *  - Tiny CPU: full frame rate only while he moves; idle sitting steps at 8 fps; nothing while
 *    the tab is hidden.
 * Needs window.OYPixel (buddy-pixel.js, loaded deferred before this file). Original art. */
(function(){
'use strict';
const KEY='oym_buddy', HEAT_KEY='oym_buddy_heat';
const COLS=12, ROWS=8, HALF_LIFE=30*60*1000;
const PX=3, SW=16*PX, SHH=19*PX, IDLE_MS=125;    // idle sitting steps at 8 fps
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
   and the sign-in gate. He stays put (under them) while one is open; they cover him. */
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
/* Quiet bottom-row cells: under one decayed click and no busier than the row's median. */
function quietCells(h){
  const row=h.slice((ROWS-1)*COLS,ROWS*COLS), med=[...row].sort((a,b)=>a-b)[Math.floor(COLS/2)];
  return row.map(v=>v<1&&v<=med);
}
/* A lane = a run of at least two quiet bottom-row cells, {c0,c1} inclusive columns. */
function lanes(h){
  const q=quietCells(h), out=[]; let s=-1;
  for(let c=0;c<=COLS;c++){ if(c<COLS&&q[c]){ if(s<0)s=c; } else { if(s>=0&&c-s>=2)out.push({c0:s,c1:c-1}); s=-1; } }
  return out;
}
function pickLane(h,rnd,not){
  const all=lanes(h), ls=not?all.filter(l=>!(l.c0===not.c0&&l.c1===not.c1)):all;
  if(!ls.length)return not&&all.length?all[0]:null;
  return ls[Math.floor((rnd||Math.random)()*ls.length)%ls.length];
}
/* The quiet lane closest to column c (where he is), or null. */
function laneNear(h,c){
  let best=null,bd=1e9;
  for(const l of lanes(h)){ const d=c<l.c0?l.c0-c:c>l.c1?c-l.c1:0; if(d<bd){ bd=d; best=l; } }
  return best;
}
/* No quiet lane: the less-clicked bottom corner, 0 (left) or COLS-1 (right); ties go left. */
function corner(h){ const b=(ROWS-1)*COLS; return h[b+COLS-1]<h[b]?COLS-1:0; }
/* What he does next in a lane: sit a while, chase the drawing, or wander to another lane. */
function nextActivity(r){ return r<.45?'sit':r<.8?'chase':'wander'; }
function nextLine(prev,rnd){ let i=Math.floor((rnd||Math.random)()*LINES.length)%LINES.length; if(i===prev)i=(i+1)%LINES.length; return i; }
/* He stays on screen whenever he is on: only off, a hidden tab or a narrow screen hide him.
   An open modal simply covers him (he sits under it); reduced motion makes him sit still.
   env: {enabled, hidden, width} */
function canShow(env){ return !!env.enabled&&!env.hidden&&env.width>=700; }
/* The loop: full frame rate while he moves, IDLE_MS steps while he sits idle, nothing while
   the tab is hidden. */
function loopDelay(st){ return st.hidden?-1:st.sitting&&!st.near&&!st.hovered&&!st.bubble&&!st.hop?IDLE_MS:0; }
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
const B={heat:null,root:null,hit:null,pe:null,paper:null,bubble:null,text:null,visible:false,running:false,raf:0,to:0,bt:0,last:0,
  line:-1,hovered:false,ptr:null,saveT:0,s:null};
const now=()=>(window.performance&&performance.now)?performance.now():Date.now();
function heat(){
  if(!B.heat){ B.heat=heatNew(); try{ const v=JSON.parse(localStorage.getItem(HEAT_KEY)||'null'); if(v&&Array.isArray(v.h)&&v.h.length===COLS*ROWS)B.heat={t:+v.t||0,h:v.h.map(n=>+n||0)}; }catch(_){} }
  return heatDecay(B.heat,Date.now());
}
function saveHeat(force){
  const t=Date.now(); if(!force&&t-B.saveT<30000)return; B.saveT=t;
  try{ const st=heat(); localStorage.setItem(HEAT_KEY,JSON.stringify({t:st.t,h:st.h.map(v=>Math.round(v*100)/100)})); }catch(_){}
}
function reducedNow(){ const P=window.OYPixel; return P?P.reduced():true; }
function overlayOpen(){ for(const n of document.querySelectorAll(OPEN)){ if(n.getClientRects().length)return true; } return false; }
function env(){ return {enabled:enabled(),hidden:document.hidden,width:window.innerWidth}; }
/* Is the strip from x0 to x1 at his height free of anything pressable? Samples a few points. */
function clearAt(x0,x1){
  const y0=window.innerHeight-6-SHH, ys=[y0+6,y0+SHH/2,y0+SHH-4];
  for(let x=x0;x<=x1;x+=Math.max(24,(x1-x0)/6))for(const y of ys){
    const stack=document.elementsFromPoint?document.elementsFromPoint(x,y):[];
    const top=stack.find(n=>!(B.root&&B.root.contains(n)));
    if(isBlocking(top))return false;
  }
  return true;
}
const cw=()=>window.innerWidth/COLS;
function laneBox(l){ const x0=l.c0*cw()+8, x1=Math.max(x0,(l.c1+1)*cw()-SW-8); return {x0,x1,l}; }
function cornerBox(c){ const x=c===0?8:window.innerWidth-SW-8; return {x0:x,x1:x,corner:true}; }
/* Where to go: a quiet lane (another one when wandering, else the nearest), else a corner. */
/* Click heat with the pressable bottom cells marked busy, so lanes only cover free ground. */
function groundHeat(){
  const h=heat().h.slice(), base=(ROWS-1)*COLS, w=cw();
  for(let c=0;c<COLS;c++)if(!clearAt(c*w+4,(c+1)*w-4))h[base+c]=99;
  return h;
}
function destination(wander){
  const h=groundHeat(), s=B.s, col=Math.floor((s?s.x+SW/2:0)/cw());
  const l=wander?pickLane(h,Math.random,s&&s.box.l):laneNear(h,col);
  return l?laneBox(l):cornerBox(corner(h));
}
function walkTo(box){
  const s=B.s; s.next=box; s.tx=Math.min(box.x1,Math.max(box.x0,box.x0+Math.random()*(box.x1-box.x0)));
  s.act='walk'; s.dir=s.tx<s.x?-1:1;
}
function startActivity(){
  const s=B.s;
  if(s.box.corner){ s.act='sit'; s.actT=6; s.read=Math.random()<.4; return; }
  const a=nextActivity(Math.random());
  if(a==='wander'){ walkTo(destination(true)); return; }
  s.act=a; s.actT=a==='sit'?3.5+Math.random()*4.5:4+Math.random()*3; s.read=a==='sit'&&Math.random()<.4;
  if(a==='chase'){ s.ch=new window.OYPixel.Chaser(); }
}
function build(){
  if(B.root&&B.root.isConnected)return true;
  const P=window.OYPixel; if(!P||!document.body)return false;
  const wrap=document.createElement('div'); wrap.innerHTML=markup(); B.root=wrap.firstChild; document.body.appendChild(B.root);
  B.hit=B.root.querySelector('.oyb-hit'); B.bubble=B.root.querySelector('.oyb-bubble'); B.text=B.root.querySelector('.oyb-text');
  B.pe=P.makePix(B.hit.querySelector('svg'),PX); B.paper=P.makePaper(B.root.querySelector('.oyb-paper'),2);
  B.hit.addEventListener('click',onClick);
  B.hit.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); onClick(); } else if(e.key==='Escape'&&!B.bubble.hidden){ e.preventDefault(); bubbleHide(); } });
  B.hit.addEventListener('pointerenter',()=>{ B.hovered=true; wake(); });
  B.hit.addEventListener('pointerleave',()=>{ B.hovered=false; });
  B.root.querySelector('.oyb-x').addEventListener('click',e=>{ e.stopPropagation(); bubbleHide(); });
  return true;
}
function bubbleShow(text,ms){
  B.text.textContent=text; B.bubble.hidden=false; clearTimeout(B.bt); B.bt=setTimeout(bubbleHide,ms||5000);
  if(!B.running)place(B.s.x);                         // still frame (reduced motion): position it now
}
function bubbleHide(){ clearTimeout(B.bt); if(B.bubble)B.bubble.hidden=true; }
function onClick(){
  if(!B.visible)return;
  B.line=nextLine(B.line); bubbleShow(LINES[B.line],5000);
  if(B.running){ B.s.hop=0; wake(); }
}
function nearPtr(){ const s=B.s; if(!B.ptr||!s)return false; return Math.hypot(B.ptr.x-(s.x+SW/2),B.ptr.y-(window.innerHeight-6-SHH/2))<110; }
function onPtr(e){ B.ptr={x:e.clientX,y:e.clientY}; if(B.to&&nearPtr())wake(); }
/* Draw position and keep the bubble on screen: it leans the way he faces, never past an edge. */
function place(x){
  const rx=Math.round(x); B.root.style.transform='translate('+rx+'px,0)';
  if(!B.bubble.hidden){ const bw=B.bubble.offsetWidth, s=B.s; let L=s&&s.dir<0?SW-bw+12:12;
    L=Math.min(L,window.innerWidth-8-rx-bw); L=Math.max(L,8-rx); B.bubble.style.left=Math.round(L)+'px'; }
}
const SIT=(s,arm)=>({legs:Math.floor(s.t*2)%2?'sit2':'sit',arm:arm||(s.read?'read':'b'),bodyDy:3,flame:-1,blink:(s.t%3.7)<.14});
function show(){
  if(B.visible||!canShow(env())||!build())return;
  B.visible=true; B.root.style.display=''; B.hit.tabIndex=0; bubbleHide();
  const box=destination(false);
  B.s={t:0,x:box.x0+(box.x1-box.x0)/2,dir:Math.random()<.5?1:-1,box,act:'sit',actT:2+Math.random()*3,read:false,ch:null,hop:-1,check:1,tx:0,next:null};
  void B.root.offsetWidth; B.root.style.opacity='1';
  document.addEventListener('pointermove',onPtr,{passive:true});
  start();
}
function hide(){
  if(!B.root)return;
  B.visible=false; pause();
  document.removeEventListener('pointermove',onPtr);
  bubbleHide(); B.hit.removeAttribute('tabindex'); B.hit.blur&&B.hit.blur(); B.hovered=false;
  B.root.style.opacity='0'; B.root.style.display='none';
}
/* Reduced motion: a still sitting frame, still clickable. Otherwise the loop. */
function start(){
  if(!B.visible||B.running)return;
  if(reducedNow()){ const s=B.s; B.pe.set(SIT(Object.assign({},s,{t:0}),'b')); B.pe.at(0,0,s.dir<0); B.paper.g.setAttribute('display','none'); place(s.x); return; }
  B.running=true; B.last=0; B.raf=requestAnimationFrame(step);
}
function pause(){ B.running=false; cancelAnimationFrame(B.raf); clearTimeout(B.to); B.raf=0; B.to=0; }
function wake(){ if(!B.running||B.raf)return; clearTimeout(B.to); B.to=0; B.raf=requestAnimationFrame(step); }
function step(){
  B.raf=0; B.to=0; if(!B.running)return;
  const t=now(), dt=B.last?Math.min(.25,Math.max(0,(t-B.last)/1000)):0; B.last=t;
  try{ frame(dt); }catch(e){ console.warn('[buddy]',e); hide(); return; }
  const s=B.s, d=loopDelay({hidden:document.hidden,sitting:s.act==='sit',near:nearPtr(),hovered:B.hovered,bubble:!B.bubble.hidden,hop:s.hop>=0});
  if(d<0){ pause(); return; }
  if(d>0)B.to=setTimeout(step,d); else B.raf=requestAnimationFrame(step);
}
/* Once a second: if the ground under him became pressable or busy, walk (never jump) to the
   nearest quiet lane, or the least-clicked corner. Not while a modal covers him. */
function recheck(){
  const s=B.s; if(s.act==='walk'||overlayOpen())return;
  const h=heat().h, col=Math.min(COLS-1,Math.floor((s.x+SW/2)/cw()));
  const quiet=quietCells(h)[col]&&clearAt(s.x,s.x+SW);
  if(s.box.corner){ const l=laneNear(groundHeat(),col); if(l)walkTo(laneBox(l)); return; }
  if(!quiet)walkTo(destination(false));
}
function frame(dt){
  const P=window.OYPixel, s=B.s; if(!B.root.isConnected){ hide(); return; }
  s.t+=dt; s.check-=dt;
  if(s.check<=0){ s.check=1; recheck(); }
  const near=nearPtr(), talk=!B.bubble.hidden;
  let o, lift=0, paper='none';
  if(s.hop>=0){ s.hop+=dt; lift=-Math.round(14*Math.sin(Math.PI*Math.min(1,s.hop/.35))/PX)*PX; if(s.hop>=.35)s.hop=-1; }
  if(near||B.hovered||talk){
    if(B.ptr)s.dir=B.ptr.x<s.x+SW/2?-1:1;
    const wave=(near||B.hovered)&&Math.floor(s.t*4)%2?'wave':'a';
    o=s.act==='sit'&&s.hop<0?SIT(s,wave):{legs:s.hop>=0?'tuck':'stand',arm:wave,flame:s.hop>=0?Math.floor(s.t*12)%2:-1};
  } else if(s.act==='walk'){
    const v=80*dt*(s.tx<s.x?-1:1); s.dir=v<0?-1:1;
    if(Math.abs(s.tx-s.x)<=Math.abs(v)){ s.x=s.tx; s.box=s.next; startActivity(); }
    else s.x+=v;
    o=P.runF?Object.assign({},runPoseOf(P,s.t)):{legs:'stand',arm:'a'}; if(P.runF(s.t)%2)lift-=PX;
  } else if(s.act==='sit'){
    s.actT-=dt; o=SIT(s); if(s.read)paper='read';
    if(s.actT<=0)startActivity();
  } else {                                    // chase the drawing up and down the lane
    s.actT-=dt; s.ch.step(dt,s.t,s.actT>.6);
    const cp=P.chasePose(s.ch,s.t,dt); o=cp.o; paper=cp.paper;
    if(!cp.stop){ s.x+=s.dir*dt*70; if(s.x>s.box.x1){ s.x=s.box.x1; s.dir=-1; } if(s.x<s.box.x0){ s.x=s.box.x0; s.dir=1; } }
    if(!cp.stop&&P.runF(s.t)%2)lift-=PX;
    if(cp.o.rot)s.x=Math.min(Math.max(s.x,s.box.x0),s.box.x1);
    if(s.actT<=0&&!s.ch.state)startActivity();
  }
  B.pe.set(Object.assign({},o,{lift:(o.lift||0)+lift/PX})); B.pe.at(0,0,s.dir<0);
  place(s.x);
  const pg=B.paper.g;
  if(paper==='none'){ pg.setAttribute('display','none'); B.paper.x=null; }
  else { pg.setAttribute('display','inline');
    if(paper==='read'){ B.paper.at(s.dir>0?10*PX:6*PX-16,10*PX); B.paper.frame(0); B.paper.x=null; }
    else { const ax=s.dir>0?SW+6:-22, ay=-8-(Math.floor(s.t*4)%2?2:0);
      const tp=P.paperTarget(paper,0,0,PX,s.dir,ax,ay,16); B.paper.follow(tp[0],tp[1],dt,paper==='held'||paper==='hand'?30:9); B.paper.frame(paper==='held'?0:Math.floor(s.t*8)%2); } }
}
function runPoseOf(P,t){ const F=P.runF(t); return {legs:['run1','run2','run3','run4'][F],arm:F<2?'a':'b',bodyDy:0,flame:-1}; }
function setEnabled(on){
  try{ if(on)localStorage.removeItem(KEY); else localStorage.setItem(KEY,'0'); }catch(_){}
  if(!on){ if(B.root){ hide(); B.root.remove(); B.root=null; } }
  else show();
}
function init(){
  if(init.done)return; init.done=true;
  // Click density: every press anywhere, by coarse region (capture, passive; no DOM work).
  document.addEventListener('pointerdown',e=>{ if(B.root&&B.root.contains(e.target))return;
    heatAdd(heat(),e.clientX,e.clientY,window.innerWidth||1,window.innerHeight||1,Date.now()); saveHeat(); },{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{ if(document.hidden){ saveHeat(true); pause(); } else if(B.visible)start(); else show(); });
  window.addEventListener('resize',()=>{ if(!canShow(env()))hide(); else if(!B.visible)show(); else if(B.s){ B.s.x=Math.min(B.s.x,window.innerWidth-SW-8); B.s.check=0; } },{passive:true});
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&B.bubble&&!B.bubble.hidden)bubbleHide(); });
  if(enabled())setTimeout(show,1200);
}
window.OYBuddy={enabled:()=>enabled(),setEnabled,show,hide,
  _:{COLS,ROWS,HALF_LIFE,IDLE_MS,LINES,BLOCK,OPEN,heatNew,heatDecay,heatAdd,cellOf,quietCells,lanes,pickLane,laneNear,corner,nextActivity,nextLine,canShow,loopDelay,isBlocking,enabled,markup,state:B}};
if(typeof document!=='undefined'&&document.addEventListener){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init); else init();
}
})();
