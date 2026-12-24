// The library courier. Local +Z is the beak, the origin is between the toes.
// Rigid groups share vertex-coloured geometry, including the individual flight
// feathers. No character textures, external model, or skeleton are fetched.
import * as T from 'three';
import {group, finish, sculpt} from './library-figures.js';

const PI = Math.PI, TAU = 2*PI, {sin,cos} = Math;
const smooth = (x,lo=0,hi=1) => T.MathUtils.smoothstep(x,lo,hi);
const approach = (x,y,k,dt) => x+(y-x)*-Math.expm1(-k*dt);
const angle = a => Math.atan2(sin(a),cos(a));
const clamp = T.MathUtils.clamp;
const cream='#fff0c5', gold='#efab48', umber='#522d27', walnut='#794331';
const rust='#b86434', tan='#d99455', teal='#167172', deepTeal='#11434c';

// A domed heart-shaped facial disk. The dark and gold contours are actual
// concentric bands on the same surface, with no stacked flat decals.
function faceDisk() {
  const p=[],colors=[],indices=[],n=56;
  const rings=[[0,cream],[.50,cream],[.78,'#ffe7b1'],[.9,'#eeb978'],[.934,'#ac6134'],[.974,'#6b3829'],[1,'#593128']];
  rings.forEach(([r,hex],row)=>{
    const col=new T.Color(hex);
    for(let j=0;j<n;j++) {
      const a=TAU*j/n, s=sin(a), c=cos(a);
      const x=.309*c*r*(1+.22*s);
      const y=r*(.233*s-.056*Math.max(s,0)**14+.014*Math.abs(c))-.012;
      const z=.316*Math.sqrt(Math.max(.04,1-(x/.35)**2-(y/.321)**2));
      p.push(x,y,z);colors.push(col.r,col.g,col.b);
      const k=row*n+j,l=row*n+(j+1)%n;
      if(row)indices.push(k-n,k,l,l,l-n,k-n);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// The tiny gilded feather on the book is Lucide's feather.svg. The path
// values and upstream licensing notices are preserved below.
function coverStamp(pack,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=192;canvas.height=224;
  const c=canvas.getContext('2d');
  c.fillStyle='#853433';c.fillRect(0,0,192,224);
  c.strokeStyle='#d49b59'; c.lineWidth=3; c.strokeRect(12,12,168,200);
  c.lineWidth=1.5;c.strokeRect(18,18,156,188);
  c.translate(34,50);c.scale(5.1,5.1);
  c.lineWidth=2;c.lineCap='round';c.lineJoin='round';c.strokeStyle='#ffe097';
  c.stroke(new Path2D('M14.086 18.412A2 2 0 0 1 12.67 19H5v-7.672a2 2 0 0 1 .586-1.414L11.75 3.75a6 6 0 1 1 8.49 8.49z M16 8 2 22 M17.488 15H9'));
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const badge=new T.Mesh(new T.PlaneGeometry(.226,.267),finish(new T.MeshLambertMaterial({map}),paint));
  badge.position.z=-.048;
  badge.rotation.y=PI;
  pack.add(badge);
}

export function makeOwl({paint=false,reduce=false}={}) {
  const base=new T.Group();
  base.name='Library owl';
  const body=group(base,'Breast',0,.33,0);
  const head=group(body,'Face',0,.373,.022);
  const plumage=finish(new T.MeshLambertMaterial({vertexColors:true}),paint);
  const {oval,part,bake,box}=sculpt(plumage);
  oval(body,rust,0,0,0,.258,.30,.228,0,0,0,24);
  oval(body,'#efcd91',0,-.028,.07,.223,.248,.192,0,0,0,22);
  oval(body,cream,0,-.035,.115,.192,.219,.157,0,0,0,20);
  for(let i=0;i<3;i++)for(let j=0;j<3-i;j++){
    const x=(j-(2-i)*.5)*.085, y=-.018-.059*i;
    const z=.115+.157*Math.sqrt(1-(x/.192)**2-((y+.035)/.219)**2);
    for(const s of [-1,1])oval(body,'#c78244',x+s*.009,y,z,.006,.017,.005,0,0,-s*.68,8);
  }

  oval(head,'#bd703b',0,0,0,.348,.292,.283,0,0,0,32);
  head.add(new T.Mesh(faceDisk(),plumage));
  const eyes=[],feet=[],wings=[];
  for(const s of [-1,1]){
    // The crown spots sit on the skull, so they remain legible from behind.
    for(let i=0;i<3;i++){
      const a=.24+.32*i;
      const x=s*.34*sin(a),z=-.28*cos(a);
      for(let j=0;j<2;j++) {
        const h=.075+.079*j-.025*i,u=Math.sqrt(1-(h/.292)**2);
        oval(head,j?'#eeaf62':'#87422e',x*u,h,z*u,.017,.029,.014,-.34,-s*a,-s*.22,8);
      }
    }
    for(let i=0;i<2;i++){
      const x=.096+.07*i;
      oval(head,'#ebac64',x*s,.205-.018*i,.172,.011,.024,.015,-.31,s*.2,-s*.33,8);
    }
    const eye=group(head,'Eye',s*.131,.014,.285);
    eye.rotation.y=s*.34;
    const lid=group(eye,'Blink');
    oval(lid,umber,0,0,.002,.089,.102,.036,0,0,0,20);
    oval(lid,'#dd8d2e',0,-.003,.012,.079,.091,.038,0,0,0,20);
    oval(lid,'#211922',0,.006,.022,.071,.082,.039,0,0,0,20);
    oval(lid,'#fff9d6',-.023,.041,.056,.018,.019,.008);
    oval(lid,'#ffc673',.021,-.02,.059,.007,.007,.004);
    eyes.push(lid);
    const feetGroup=group(base,'Talons',s*.104,.049,.034);
    for (let i=-1;i<=1;i++)oval(feetGroup,gold,i*.036,-.014,.042,.026,.035,.07,0,i*.23,0,10);
    feet.push(feetGroup);
  }
  const beak=new T.ConeGeometry(.052,.118,9).rotateX(PI-.28);
  part(head,beak,'#ce7222',0,-.067,.347);
  oval(head,gold,0,-.026,.345,.045,.038,.037);
  // A petrol-blue scarf with a brass pin and two flowing tails.
  oval(body,deepTeal,0,.154,0,.278,.085,.257,0,0,.06,24);
  oval(body,teal,0,.171,.018,.282,.073,.258,0,0,-.075,24);
  oval(body,deepTeal,-.159,.11,.214,.069,.058,.045);
  oval(body,gold,-.163,.114,.25,.031,.032,.016);
  const scarves=[];
  for(let i=0;i<2;i++){
    const scarf=group(body,'Scarf',.167,.159,-.181);
    const len=i?.223:.31;
    const col=i?'#309595':'#136467';
    box(scarf,col,0,-len/2,0,.082,len,.025);
    box(scarf,'#f1be62',0,-len+.03,0,.083,.015,.027);
    scarves.push(scarf);
  }
  const pack=group(body,'Book',-.034,-.001,-.238);
  pack.rotation.z=.12;
  box(pack,'#f0cc8b',0,0,0,.212,.25,.077);
  for(const d of [-1,1])box(pack,'#632329',0,0,.038*d,.236,.276,.018);
  box(pack,'#532124',.109,0,0,.025,.275,.092);
  box(pack,'#d14425',-.057,-.136,0,.03,.077,.009);
  coverStamp(pack,paint);
  const tail=group(body,'Tail',0,-.12,-.152);
  for(let j=-2;j<=2;j++)oval(tail,j%2?walnut:rust,j*.046,-.033,-.112,.056,.026,.153,-.28,-j*.14,0,10);

  // Rounded secondary feathers, then a fan of longer, swept primaries.
  // Each wrist can trail the elbow during a downstroke and fold for landing.
  for(const s of [-1,1]) {
    const arm=group(body,'Wing',s*.194,.059,-.008);
    arm.rotation.order='YZX';
    const wrist=group(arm,'Wrist',s*.399,0,0);
    wrist.rotation.order='YZX';
    oval(arm,rust,s*.224,0,-.01,.285,.074,.181,0,s*.12,0,18);
    for(let i=0;i<5;i++) {
      const x=.067+i*.083,z=-.153-i*.011;
      oval(arm,walnut,s*x,-.016,z,.066,.037,.161,0,-s*.23,0,10);
      oval(arm,i%2?rust:tan,s*x,.002,z+.052,.066,.043,.14,0,-s*.23,0,10);
      oval(arm,'#ffce84',s*x,.033,z-.03,.017,.012,.032,0,-s*.23,0,8);
    }
    for(let i=0;i<6;i++) {
      const a=.19+.215*i,len=.675-.039*i-.067*((i-2)/3)**2;
      const feather=(col,dist,h,w,dy,scale)=>{
        oval(wrist,col,s*(cos(a)*dist-.012),dy,.102-sin(a)*dist-i*.024,
          len*scale,h,w,0,s*a,0,12);
      };
      feather(i%2?'#603326':walnut,len*.50,.032,.072,-i*.003,.51);
      feather(i%2?'#b46433':'#ce8043',len*.389,.036,.075,.011-i*.003,.407);
      feather('#ffcc7c',len*.66,.039,.058,.01-i*.003,.048);
    }
    oval(wrist,rust,s*.132,.016,-.043,.234,.06,.14,0,s*.37,0,16);
    for(let i=0;i<3;i++)oval(wrist,'#e79751',s*(.26-.081*i),.047,-.042-i*.046,.082,.022,.04,0,s*.55,0,10);
    wings.push({s,arm,wrist});
  }
  bake();

  // The flight envelope follows actual ground speed, including collisions.
  // Height follows a damped spring so the bird lands softly on short taps.
  let clock=0,phase=0,flight=0,vy=0,spread=0,bank=0,facing=0,neck=0;
  let airTime=0,idleTime=0,flap=0,hasFlown=false,restAngle=0;
  function reset(view){
    facing=restAngle=view; neck=bank=spread=vy=flight=flap=idleTime=airTime=phase=0;
    hasFlown=false;bird.speed=bird.lift=0;
  }
  const bird={root:base,speed:0,lift:0,update,reset};
  function update(dt,{heading,seat,seatHeight,view,airborne}) {
    const speed=bird.speed;
    const flying=airborne || speed>.14;
    clock+=dt;
    idleTime=flying||seat?0:idleTime+dt;
    if(flying || seat) hasFlown=true;
    const u=smooth(seat?.k||0);
    const arc=sin(PI*u);
    const perched=seatHeight*smooth(u,0,.65);
    const target=seat ? .80*arc : flying ? 1 : 0;
    const w=target>flight?9:8;
    const dy=flight-target, e=Math.exp(-w*dt), v=vy+w*dy;
    flight=target+(dy+v*dt)*e;
    vy=(vy-w*v*dt)*e;
    const lift=clamp(flight,0,1);
    const opening=smooth(lift,.07,.60)*(seat ? 1-.84*smooth(u,.51,.90) : 1);
    spread=approach(spread,opening,22,dt);
    const moving=target>.1||lift>.32;
    airTime=moving?airTime+dt:0;

    // Faster turns on takeoff, then a gentler bank and a stabilised head.
    const toward=(seat ? seat.s.r : heading)+PI;
    const rest=!flying && !seat;
    // Turn the last few degrees in the air. Once the feet touch down,
    // the body holds still and only the head follows the reader.
    if (seat) restAngle=toward;
    if (rest && idleTime<=dt && hasFlown) {
      const diff=angle(view-facing);
      restAngle=facing+clamp(diff,-.97,.97)*lift;
    }
    const goal=rest ? restAngle : toward;
    const delta=angle(goal-facing);
    const rate=rest?4.8:9.5;
    const turn=clamp(delta*-Math.expm1(-(rest?10:13)*dt),-rate*dt,rate*dt);
    facing+=turn;
    base.rotation.y=facing;
    bank=approach(bank,reduce?0:-clamp(turn/Math.max(dt,.001)*.125,-.42,.42)*lift,7,dt);
    const glance=reduce?0:.18*sin(clock*1.7)+.08*sin(clock*2.6);
    const tracking=seat || (rest && (!hasFlown || idleTime>.35));
    let look=angle(view-facing);
    // Keep the same shoulder when orbiting just behind a resting owl.
    if (Math.abs(look)>2.65 && Math.abs(neck)>1.5) look=Math.sign(neck)*2.32;
    const targetYaw=tracking ? clamp(look,-2.32,2.32) : clamp(delta*.38,-.44,.44);
    const headTarget=targetYaw+glance*(1-lift);
    neck+=clamp((headTarget-neck)*-Math.expm1(-8*dt),-6*dt,6*dt);

    // Two or three strong strokes, followed by a quiet glide. In a turn
    // the inside wing drops with the body. No keyframe loop is restarted.
    const beat=airTime%2.14;
    const pulse=(1-smooth(beat,.73,1.08))+smooth(beat,1.94,2.14);
    const power=reduce?0:Math.max(pulse,1-smooth(speed,.12,1.2),clamp(Math.abs(vy)*.55,0,1),Math.abs(bank));
    flap=approach(flap,moving?power:0,11,dt);
    if(lift>.02 || moving) phase+=dt*TAU*(2.19+.097*Math.min(speed,5));
    else phase=0;
    const stroke=phase-.19*cos(phase);
    const beatY=reduce?0:.032*flap*cos(stroke+.35);
    const bob=reduce?0:.027*sin(clock*3.1)*lift;
    base.position.y=perched+lift*((seat ? .76 : 0)+beatY+bob);
    const breathe=reduce?0:.006*sin(clock*2.65)*(1-lift);
    body.position.y=.33+breathe;
    body.rotation.z=bank;
    body.rotation.x=lift*(.28+.034*speed)-clamp(vy*.078,-.12,.16);
    head.rotation.order='YXZ';
    head.rotation.x=-body.rotation.x*.91-(1-lift)*(seat ? .12 : .24);
    head.rotation.y=neck;
    head.rotation.z=-bank*.71+(reduce?0:(.06*sin(clock*1.5)+.041*sin(clock*.77))*(1-lift));
    const blink=clock%5.41;
    for(const eye of eyes)eye.scale.y=reduce?1:1-.965*Math.max(
      1-smooth(Math.abs(blink-2.13),.018,.108),1-smooth(Math.abs(blink-5.07),.01,.1));
    for(const foot of feet){
      foot.position.y=.049+.20*lift;
      foot.position.z=.034-.20*lift;
      foot.rotation.x=.62*lift;
    }
    tail.rotation.x=.08-.53*lift+.08*vy;
    tail.scale.x=1+lift*.28;
    for(const {s,arm,wrist} of wings) {
      const swing=flap*.62*sin(stroke);
      const tip=flap*(.43*sin(stroke-.88)-.12);
      arm.rotation.z=s*(-1.16*(1-spread)+spread*(.12+swing));
      arm.rotation.y=s*(.74*(1-spread)+.1*spread);
      arm.rotation.x=-.35*spread;
      arm.scale.set(.35+.65*spread,.92,.61+.39*spread);
      wrist.rotation.z=s*((1-spread)*.72+spread*tip);
      wrist.rotation.y=s*((1-spread)*1.21+spread*(.06+.10*flap*cos(stroke)));
    }
    for(const [i,scarf] of scarves.entries()){
      scarf.rotation.order='ZXY';
      scarf.rotation.x=.39+i*.29+lift*(.7+.17*sin(stroke-i*.8)*flap);
      scarf.rotation.z=.34+i*.39-bank*.5;
    }
    bird.lift=lift;
    return lift;
  }
  return bird;
}

/* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

Lucide feather.svg, derived from Feather
The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
