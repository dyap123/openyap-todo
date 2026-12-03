/* Buddy pixel engine (window.OYPixel) — the 8-bit site-buddy sprite, extracted from the
 * Command Center's loading scenes so this app carries only what ui-buddy.js needs: the chibi
 * project-engineer sprite (16×19 pixels: big hard hat with a visor band, hi-vis vest, a small
 * jet pack, stubby limbs, chunky boots), the drawing sheet he chases, the chase itself
 * (lunge, catch, or about one in four a faceplant, never twice running) and ONE shared
 * requestAnimationFrame loop that runs only while something ticks. Frames step (16 fps run
 * cycle) and positions snap to the pixel grid; nothing is tweened. Original art. */
(function(){
'use strict';
const NS=['http:','','www.w3.org','2000','svg'].join('/');   // the SVG namespace
const f=n=>Math.round(n*100)/100;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rnd=Math.random;
function reduced(){
  try{ return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){ return false; }
}
function el(tag,a,p){ const e=document.createElementNS(NS,tag); if(a)for(const k in a)e.setAttribute(k,a[k]); if(p)p.appendChild(e); return e; }
function S(e,a){ for(const k in a)e.setAttribute(k,a[k]); }
const PAL={K:'#1A1C2C',Y:'#FACC15',y:'#C99A0A',V:'#22D3EE',w:'#E0FBFF',A:'#94A3B8',R:'#EF4444',S:'#E8B98F',O:'#F97316',o:'#C2410C',
  W:'#F1F5F9',B:'#5B7FC2',b:'#3F5A8F',D:'#3B342F',G:'#64748B',J:'#F5A524',P:'#1D4ED8',L:'#BFDBFE',F:'#FFE08A'};
const SH=19;
const BODY=["....KKKKKKK.....","...KYYYYYYYK....","..KYYYYYYYYYK...","..KYYWYYYYYYK...",".KyyyyyyyyyyyyK.",
  "..KSSSKVVVVVK...","..KSSSSVVVVVK...","..KSSSSSSSSSK...","..KSSSSSSKSSK...","...KKSSSSSKK....",
  "...KOOOOOOOK....",".GGKoOWOOOOK....",".AGKWWWWWWWK....",".GGKoOWOOOOK....","...KGGJGGGGK...."];
const LEGS={
 run1:["....BBBBBB......","...BbB..BBB.....","..DDD....DDD....","..DD.....DDDD..."],
 run2:["....BBBBBB......",".....BbBB.......",".....DDDD.......",".....DDDD......."],
 stand:["....BBBBBB......","....Bb..BB......","...DDD..DDD.....","...DDD..DDDD...."],
 wide:["....BBBBBB......","...Bb....BB.....","..DDD....DDD....","..DDD....DDDD..."],
 crouch:["................","....BBBBBB......","..DDD...DDD.....","..DDD...DDDD...."],
 tuck:["....BBBBBB......","...DDD..DDD.....","................","................"],
 // sitting (body lowered 3 rows): legs out in front, boots swinging between the two frames
 sit:["................","................","............DD..","...BBBBBBBBBDD.."],
 sit2:["................","................","................","...BBBBBBBBBBDD."]};
const swapB=r=>r.replace(/[Bb]/g,c=>c==='B'?'b':'B');
LEGS.run3=LEGS.run1.map(swapB); LEGS.run4=LEGS.run2.map(swapB);
const ARMS={a:[[12,11,'o'],[13,10,'S']],b:[[12,12,'o'],[13,13,'S']],reach:[[12,11,'o'],[13,11,'S'],[14,11,'S']],
 up:[[12,10,'o'],[13,9,'S'],[13,8,'S'],[0,10,'o'],[0,9,'S'],[0,8,'S']],chest:[[12,12,'o'],[13,12,'S'],[14,12,'S']],
 wave:[[12,10,'o'],[13,9,'S'],[14,8,'S']],read:[[12,12,'o'],[13,12,'S'],[13,11,'S']],thumb:[[12,11,'o'],[13,11,'S'],[14,11,'S'],[14,10,'S']]};
/* Hard hat off (the hat toss): hair where the hat was. */
const HAIR=["................","................","....KKKKKKK.....","...KDDDDDDDK....","..KDDDDDDDDDK..."];
const PAPER=[["KKKKKK..","KPLLPPK.","KPPPPPPK","KPLLLPPK","KPPPPLPK","KPLLPLPK","KKKKKKKK"],
             ["........","KKKKKKKK","KPLLPPPK","KPPPPPPK","KPLLLPPK","KPLLPLPK","KKKKKKKK"]];
function pixRows(parent,rows,dy){
  rows.forEach((r,y)=>{ let x=0; while(x<r.length){ const c=r[x]; if(c==='.'){x++;continue;} let e=x; while(e<r.length&&r[e]===c)e++;
    el('rect',{x,y:y+(dy||0),width:e-x,height:1,fill:PAL[c]},parent); x=e; } });
}
function pixPts(parent,pts){ for(const [x,y,c] of pts)el('rect',{x,y,width:1,height:1,fill:PAL[c]},parent); }
const snap=(v,px)=>Math.round(v/px)*px;
/* The sprite: o = {legs, arm, bodyDy, flame (-1 off / 0 / 1), rot, lift, shine}. */
function makePix(parent,px){
  const outer=el('g',{'shape-rendering':'crispEdges'},parent), g=el('g',{},outer);
  const flame=[0,1].map(i=>{ const fg=el('g',{display:'none'},g);
    pixPts(fg,i?[[1,14,'J'],[2,14,'F'],[1,15,'R'],[2,15,'J'],[1,16,'R']]:[[1,14,'F'],[2,14,'J'],[2,15,'R']]); return fg; });
  const body=el('g',{},g), hat=el('g',{},body), hair=el('g',{display:'none'},body);
  pixRows(hat,BODY.slice(0,5)); pixRows(hair,HAIR); pixRows(body,BODY.slice(5),5);
  const shine=el('rect',{x:7,y:5,width:1,height:1,fill:PAL.w},body);
  const blink=el('g',{display:'none'},body); pixPts(blink,[[6,5,'S'],[5,6,'K'],[6,6,'K']]);   // the eye closes
  const legs={}; for(const k in LEGS){ legs[k]=el('g',{display:'none'},g); pixRows(legs[k],LEGS[k],15); }
  const arms={}; for(const k in ARMS){ arms[k]=el('g',{display:'none'},body); pixPts(arms[k],ARMS[k]); }
  const cur={legs:null,arm:null,flame:-1,tf:'',bt:'',blink:false,hat:true};
  function show(map,key,prop){ if(cur[prop]===key)return; if(cur[prop]!=null&&map[cur[prop]])map[cur[prop]].setAttribute('display','none');
    if(key!=null&&map[key])map[key].setAttribute('display','inline'); cur[prop]=key; }
  return {g:outer,inner:g,px,
    set(o){ show(legs,o.legs,'legs'); show(arms,o.arm,'arm');
      const h=o.hat!==false; if(h!==cur.hat){ cur.hat=h; hat.setAttribute('display',h?'inline':'none'); hair.setAttribute('display',h?'none':'inline'); }
      if(!!o.blink!==cur.blink){ cur.blink=!!o.blink; blink.setAttribute('display',cur.blink?'inline':'none'); }
      if(cur.flame!==o.flame){ flame.forEach((fg,i)=>fg.setAttribute('display',i===o.flame?'inline':'none')); cur.flame=o.flame; }
      const bt='translate(0 '+(o.bodyDy||0)+')'; if(bt!==cur.bt){ body.setAttribute('transform',bt); cur.bt=bt; }
      const tf=(o.lift?'translate(0 '+o.lift+') ':'')+(o.rot?'rotate('+o.rot+' 8 '+SH+')':''); if(tf!==cur.tf){ g.setAttribute('transform',tf); cur.tf=tf; }
      if(o.shine!=null)S(shine,{x:7+clamp(o.shine,0,4),opacity:(o.shine>=0&&o.shine<=4)?1:0}); },
    at(x,y,flip){ const X=snap(x,px),Y=snap(y,px);
      outer.setAttribute('transform',flip?'translate('+f(X+16*px)+' '+f(Y)+') scale('+(-px)+' '+px+')':'translate('+f(X)+' '+f(Y)+') scale('+px+')'); }};
}
function makePaper(parent,px){
  const outer=el('g',{'shape-rendering':'crispEdges'},parent);
  const fr=PAPER.map((rows,i)=>{ const g=el('g',{display:i?'none':'inline'},outer); pixRows(g,rows); return g; });
  let c=0;
  const p={g:outer,x:null,y:null,
    frame(i){ i=((i%2)+2)%2; if(i===c)return; fr[c].setAttribute('display','none'); fr[i].setAttribute('display','inline'); c=i; },
    at(x,y){ outer.setAttribute('transform','translate('+f(snap(x,px))+' '+f(snap(y,px))+') scale('+px+')'); },
    follow(tx,ty,dt,rate){ if(p.x==null||dt===0){p.x=tx;p.y=ty;} else { const k=Math.min(1,dt*(rate||10)); p.x+=(tx-p.x)*k; p.y+=(ty-p.y)*k; } p.at(p.x,p.y); }};
  return p;
}
const runF=t=>Math.floor(t*16)%4;
const runPose=t=>{ const F=runF(t); return {legs:['run1','run2','run3','run4'][F],arm:F<2?'a':'b',bodyDy:0,flame:-1,shine:(Math.floor(t*6)%14)-4}; };

/* THE CHASE. faceplant() forces the next cycle to be a trip. */
let forceTok=0;
const CH_LEN={trip:1.7,catch:1.2,lunge:.45};
function Chaser(){ this.next=1.4+rnd()*1.4; this.state=null; this.u=0; this.last=null; this.tok=forceTok; }
Chaser.prototype.step=function(dt,t,can){
  if(!this.state){
    const forced=this.tok!==forceTok;
    if(can&&(t>=this.next||forced)){ let k; const r=rnd();
      if(forced){ this.tok=forceTok; k='trip'; }
      else k=(this.last!=='trip'&&r<.31)?'trip':(r<.64?'catch':'lunge');
      this.state=k; this.last=k; this.u=0; } }
  else { this.u+=dt; if(this.u>=CH_LEN[this.state]){ this.state=null; this.next=t+1.6+rnd()*1.6; } }
};
function chasePose(c,t,dt){
  const base=runPose(t);
  if(c.state==='trip'){ const u=c.u;
    if(u<.1)return {o:Object.assign({},base,{legs:'run2',arm:'reach'}),dx:1,paper:'chase'};
    if(u<.2)return {o:{legs:'tuck',arm:'up',rot:35,lift:-2,flame:-1},dx:3,stop:1,paper:'flee'};
    if(u<1.05)return {o:{legs:Math.floor(u*16)%2?'run1':'run3',arm:'b',rot:90,lift:-6,flame:-1},dx:4,stop:1,paper:'flee',puff:u-dt<.2};
    if(u<1.18)return {o:{legs:'tuck',arm:'up',rot:40,lift:-3,flame:-1},dx:2,stop:1,paper:'flee'};
    const k=Math.floor((u-1.18)*12);
    return {o:{legs:'stand',arm:k%2?'a':'b',flame:-1},dx:u<1.5?(k%2?1:-1):0,stop:1,paper:'flee'}; }
  if(c.state==='catch'){ const u=c.u;
    if(u<.22)return {o:Object.assign({},base,{arm:'reach'}),dx:1,paper:'hand'};
    if(u<.9)return {o:Object.assign({},base,{arm:'up'}),dx:0,paper:'held'};
    return {o:Object.assign({},base,{arm:'b'}),dx:0,paper:'flee'}; }
  if(c.state==='lunge')return {o:Object.assign({},base,{arm:'reach'}),dx:1,paper:'dodge'};
  return {o:base,dx:0,paper:'chase'};
}
function paperTarget(mode,X,Y,px,dir,ax,ay,pw){
  const col=c=>dir>0?X+c*px:X+(16-c)*px-pw;
  if(mode==='hand')return [col(14),Y+8*px];
  if(mode==='held')return [col(4.5),Y-pw*.9];
  if(mode==='flee')return [ax+dir*14*px/2,ay-6];
  if(mode==='dodge')return [ax+dir*6,ay-4];
  return [ax,ay];
}
const ticks=new Set(); let raf=0, last=0;
function frame(ts){
  raf=0; if(!ticks.size){ last=0; return; }
  const dt=last?clamp((ts-last)/1000,0,.05):0; last=ts;
  for(const fn of [...ticks]){ try{ fn(dt); }catch(e){ ticks.delete(fn); console.warn('[pixel]',e); } }
  if(ticks.size)raf=requestAnimationFrame(frame); else last=0;
}
function tick(fn){ ticks.add(fn); if(!raf&&typeof requestAnimationFrame==='function')raf=requestAnimationFrame(frame); return ()=>ticks.delete(fn); }

window.OYPixel={el,PAL,SH,pixRows,HAT:BODY.slice(0,5),makePix,makePaper,Chaser,chasePose,paperTarget,runF,tick,reduced,faceplant(){ forceTok++; },_ticks:()=>ticks.size};
})();
