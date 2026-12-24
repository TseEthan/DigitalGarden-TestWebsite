// A small hand-built reader. Local +Z faces forward, the origin is on the floor.
import * as T from 'three';
import {group,finish,sculpt} from './library-figures.js';
const {sin,cos,PI,atan2,hypot}=Math;
const {clamp,smoothstep}=T.MathUtils;
const angle=a=>atan2(sin(a),cos(a));
const ease=(x,y,k,dt)=>x+(y-x)*-Math.expm1(-k*dt);
const skin='#d99461',light='#f3b77f',blush='#d9774f',ink='#261820',hair='#392126',curl='#562c23';
const coat='#17535b',dark='#123641',knit='#278183',scarf='#b52c22',red='#e34b29';
const brass='#ecaa46',gold='#ffda83',leather='#904020',honey='#ca762f',navy='#273045';

export function makeReader({paint=false,reduce=false}={}) {
  const root=new T.Group();
  root.name='Library reader';
  const hips=group(root,'Hips',0,.62,0);
  const torso=group(hips,'Coat');
  const head=group(torso,'Head',0,.76,.014);
  const bag=group(torso,'Book satchel',.042,.23,-.175);
  const {oval,part,box,bake}=sculpt(finish(new T.MeshLambertMaterial({vertexColors:true}),paint));
  function band(parent,col,y,r1,r2,height,depth=1,z=0){
    const g=new T.CylinderGeometry(r1,r2,height,24).scale(1,1,depth);
    part(parent,g,col,0,y,z);
  }
  function line(parent,col,points,r) {
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    part(parent,new T.TubeGeometry(curve,12,r,6,false),col,0,0,0);
  }
  // Oversized peacoat, turned hem, brass buttons and angled pockets.
  oval(hips,navy,0,.017,0,.187,.127,.14,0,0,0,18);
  band(torso,coat,.204,.189,.227,.425,.76);
  oval(torso,coat,0,.383,0,.217,.102,.153,0,0,0,20);
  band(torso,dark,.012,.226,.23,.038,.76);
  box(torso,dark,0,.202,.155,.016,.391,.017);
  for (let j=0;j<3;j++)for(const s of [-1,1])
    oval(torso,brass,s*.064,.105+j*.092,.154-.007*j,.017,.017,.012);
  for (const s of [-1,1]){
    const p=group(torso,'Pocket',s*.144,.117,.121);
    p.rotation.set(0,s*.49,s*.46);
    box(p,dark,0,0,0,.04,.115,.018);
    box(p,knit,0,.005,.006,.019,.11,.018);
    line(torso,leather,[[s*.15,.13,-.14],[s*.18,.31,.077],[s*.155,.416,.106],[s*.14,.466,-.045],[s*.135,.334,-.187]],.024);
  }
  box(bag,leather,0,0,0,.318,.30,.14,.035);
  box(bag,honey,0,.055,-.06,.323,.159,.07,.028);
  box(bag,'#6c321e',0,-.018,-.09,.049,.16,.016);
  box(bag,brass,0,-.036,-.103,.06,.054,.012);
  box(bag,leather,0,-.035,-.112,.033,.025,.006);
  box(bag,'#fff0bb',-.018,.158,0,.24,.035,.063);
  box(bag,'#78212b',-.018,.158,.035,.25,.054,.012);
  box(bag,'#78212b',-.018,.158,-.035,.25,.054,.012);
  oval(torso,skin,0,.475,0,.104,.104,.101);
  oval(torso,scarf,0,.444,0,.214,.082,.192,0,0,-.1,22);
  oval(torso,red,0,.48,0,.221,.071,.199,0,0,.09,22);
  const tie=group(torso,'Scarf',-.151,.424,-.138);
  box(tie,scarf,0,-.144,0,.093,.315,.036,.017);
  for(const y of [-.241,-.267])box(tie,gold,0,y,0,.094,.012,.037);

  // Round face, wire spectacles, freckles and a curved smile.
  oval(head,hair,0,.055,-.042,.284,.277,.253,0,0,0,28);
  oval(head,skin,0,-.012,.02,.263,.248,.234,0,0,0,32);
  oval(head,light,0,-.071,.066,.248,.189,.194,0,0,0,28);
  const eyes=[];
  for(const s of [-1,1]){
    oval(head,skin,s*.248,-.04,.026,.055,.068,.042);
    oval(head,blush,s*.262,-.037,.058,.026,.038,.012);
    oval(head,blush,s*.152,-.103,.215,.042,.019,.009,0,s*.54,0);
    for(let j=0;j<3;j++)oval(head,leather,s*(.143+j*.014),-.098-.007*(j%2),.227-.008*j,.004,.004,.004,0,0,0,8);
    const eye=group(head,'Eye',s*.108,-.018,.234);
    eye.rotation.y=s*.28;
    const blink=group(eye,'Blink');
    oval(blink,ink,0,0,0,.031,.046,.019,0,0,0,16);
    oval(blink,'#fffade',-.009,.018,.017,.009,.01,.005);
    eyes.push(blink);
    line(eye,hair,[[-.048,.082,.002],[0,.093,.005],[.042,.081,0]],.011);
    const rim=group(head,'Spectacles',s*.108,-.023,.263);
    rim.rotation.y=s*.20;
    part(rim,new T.TorusGeometry(.093,.010,8,36),ink,0,0,0);
    part(rim,new T.TorusGeometry(.093,.005,6,36),brass,0,0,.008);
    line(head,ink,[[s*.2,0,.242],[s*.246,.013,.15],[s*.268,.008,.038]],.009);
    oval(head,brass,s*.2,-.006,.247,.013,.013,.014);
    oval(head,hair,s*.23,.06,.093,.036,.105,.081,-.22,0,-s*.2);
  }
  line(head,ink,[[-.025,-.016,.277],[0,-.005,.284],[.025,-.016,.277]],.009);
  oval(head,'#e88e57',0,-.076,.252,.031,.024,.033);
  line(head,'#79322b',[[-.059,-.133,.241],[-.025,-.152,.241],[.013,-.155,.24],[.057,-.132,.24]],.008);
  // Swept fringe and curls below a ribbed watch cap.
  for(let j=0;j<8;j++){
    const a=j*PI/7;
    oval(head,j%2?hair:curl,.242*cos(a),.006+.033*sin(3*a),-.202*sin(a)-.032,.063,.096,.067,.3,0,.18,14);
  }
  for(const [x,y,r,tilt] of [[-.203,.133,.072,-.5],[-.124,.148,.103,-.65],[-.022,.172,.099,-.72],[.095,.173,.072,.42],[.177,.132,.075,.5]])
    oval(head,x<0?hair:curl,x,y,.192-.075*Math.abs(x)/.21,r,.061,.083,-.18,0,tilt,16);
  const cap=group(head,'Watch cap',0,.176,-.035);
  cap.rotation.set(-.18,0,.066);
  oval(cap,coat,0,.051,-.01,.285,.185,.261,0,0,0,26);
  band(cap,knit,.037,.294,.301,.098,.913);
  for(let i=0;i<40;i++){
    const a=i*PI/20;
    oval(cap,i%2?'#277578':'#23696e',.296*sin(a),.037,.271*cos(a),.013,.049,.009,0,a,0,8);
  }
  const patch=group(cap,'Cap label',.123,.038,.249);
  patch.rotation.y=.36;
  box(patch,honey,0,0,0,.078,.067,.018,.01);
  line(patch,gold,[[-.023,.009,.012],[0,-.009,.012],[.023,.009,.012]],.006);

  const limbs=[];
  for(const side of [-1,1]){
    const arm=group(torso,'Sleeve',side*.207,.38,0);
    oval(arm,coat,0,-.095,0,.076,.161,.081,0,0,0,16);
    const fore=group(arm,'Cuff',0,-.212,0);
    oval(fore,coat,0,-.083,0,.069,.14,.073,0,0,0,16);
    band(fore,knit,-.164,.07,.067,.055);
    oval(fore,skin,0,-.23,.008,.052,.073,.053);
    oval(fore,light,-side*.03,-.216,.047,.024,.045,.026,-.4);
    const thigh=group(hips,'Thigh',side*.102,0,0);
    const shin=group(thigh,'Shin',0,-.286,0);
    const foot=group(shin,side<0?'Left boot':'Right boot',0,-.28,0);
    oval(thigh,navy,0,-.134,0,.086,.207,.096,0,0,0,16);
    band(thigh,navy,-.153,.086,.07,.255,1.1);
    oval(shin,navy,0,-.109,0,.073,.176,.079,0,0,0,14);
    band(shin,navy,-.12,.072,.063,.24);
    band(shin,'#42506a',-.203,.073,.071,.053);
    band(foot,leather,.02,.065,.072,.105);
    box(foot,'#472526',0,-.069,.033,.149,.044,.243,.019);
    box(foot,leather,0,-.027,.034,.147,.097,.239,.04);
    for(const z of [.053,.079]) box(foot,honey,0,.023,z,.089,.012,.013);
    limbs.push({side,arm,fore,thigh,shin,foot,anchor:new T.Vector3(),from:new T.Vector3()});
  }
  bake();

  // Each half stride has one planted foot. The next contact is predicted
  // in the travel direction, then frozen in world space at touchdown.
  const dest=new T.Vector3(),local=new T.Vector3(),prev=new T.Vector3();
  const axis=new T.Vector3(0,1,0);
  let started=false, facing=0, time=0, swing=0, u=0, strength=0, stride=0;
  let settling=0, wasSeated=false;
  function reset(){started=false;strength=u=stride=settling=0;}
  function update(dt,{pos,heading,view,seat,seatHeight,stairs,directed}) {
    const instant=!started || pos.distanceToSquared(prev)>1;
    if(instant){prev.copy(pos);facing=seat||directed ? heading+PI : view;started=true;}
    time+=dt;
    const dist=pos.distanceTo(prev);
    const speed=Math.min(3.6,dist/Math.max(.0001,dt));
    const liftSeat=seat?smoothstep(seat.k,.18,.95):0;
    const moving=speed>.065 || directed;
    const yawGoal=seat ? seat.s.r+PI : moving ? heading+PI : facing;
    const delta=angle(yawGoal-facing);
    const turn=clamp(delta*-Math.expm1(-13*dt),-8*dt,8*dt);
    facing+=turn;
    root.rotation.y=facing;
    const travel=dist+.135*Math.abs(turn);
    const strideSpeed=travel/Math.max(.001,dt);
    const stepping=(strideSpeed>.071 || Math.abs(delta)>.075) && !seat;
    const run=smoothstep(speed,1.65,2.8);
    const pitch=smoothstep(speed,0,1.48);
    const pace=stairs ? .34:.31+.165*pitch+.15*run;
    strength=ease(strength,stepping?clamp(.3+.48*strideSpeed,.3,1):0,10,dt);
    stride=ease(stride,stepping?Math.min(pace,speed*.43):0,14,dt);
    function target(v,s,offset=0){
      return v.set(s*.102,0,offset).applyAxisAngle(axis,facing).add(pos);
    }
    if(instant || seat || wasSeated){
      for(const l of limbs){target(l.anchor,l.side);l.from.copy(l.anchor);}
      settling=0;u=0;
    } else {
      if(stepping)settling=2;
      if(settling){
        const amount=stepping ? Math.max(travel/pace,dt*1.48) : dt*5.3;
        u=Math.min(1,u+amount);
        const step=limbs[swing], f=u*u*(3-2*u);
        target(dest,step.side,stepping?stride*(1.5-u):0);
        if(stairs)dest.y+=clamp((pos.y-prev.y)*6,-.085,.085);
        step.anchor.lerpVectors(step.from,dest,f);
        step.anchor.y+=sin(PI*u)**2*(.062+.083*run+(stairs ? .066:0))*(stepping?1:.52);
        if(u>=1){
          if(stepping && !reduce)onStep(stairs);
          u=0;swing=1-swing;settling--;
          limbs[swing].from.copy(limbs[swing].anchor);
        }
      }
    }
    prev.copy(pos);wasSeated=!!seat;
    const cycle=PI*(swing+u);
    const sway=sin(cycle)*strength, arms=cos(cycle)*strength;
    const breath=reduce?0:sin(2.34*time);
    const height=.598+(.027+.017*run)*sway*sway-.042*run*strength;
    hips.position.set((reduce?0:.019)*sway,height*(1-liftSeat)+(seatHeight+.081)*liftSeat,0);
    torso.rotation.set(.058*pitch+.128*run+.085*liftSeat+.007*breath,-arms*.135,-.034*sway);
    torso.position.y=.004*breath;
    bag.rotation.set(-.10-.065*sway,.02,.038*arms);
    bag.position.y=.23+.012*sway*sway;
    bag.visible=liftSeat<.55;
    tie.rotation.set(.25+pitch*.38+.16*arms,-.4,-.34+.08*sway);
    const gaze=seat||!moving ? clamp(angle(view-facing),-.79,.79) : clamp(delta,-.43,.43);
    head.rotation.y=ease(head.rotation.y,gaze+.1*arms,5,dt);
    head.rotation.x=-.056-.65*torso.rotation.x-.036*breath;
    head.rotation.z=.027*breath+.029*sway;
    const blink=1-smoothstep(Math.abs(time%4.23-3.04),.02,.112);
    for(const lid of eyes)lid.scale.y=reduce?1:1-.955*blink;
    for(const [i,l] of limbs.entries()){
      const {side,arm,fore,thigh,shin,foot,anchor}=l;
      arm.rotation.order='ZXY';
      arm.rotation.set(side*arms*(.44+.22*run)+.112-.33*liftSeat,.04*side,side*(.147+.04*run));
      fore.rotation.set(-.22-.69*run-.64*liftSeat,0,-side*.23*liftSeat);
      // Solve hip and knee to the anchored ankle. Sitting moves the knees
      // past the cushion while the boots settle below its front edge.
      local.copy(anchor).sub(pos).applyAxisAngle(axis,-facing);
      const z=local.z*(1-liftSeat)+.309*liftSeat;
      const down=hips.position.y-.091-local.y-.099*liftSeat;
      const d=clamp(hypot(z,down),.045,.565);
      const bend=Math.acos(clamp((.286**2+.28**2-d*d)/(2*.286*.28),-1,1));
      const a=-atan2(z,down)-Math.acos(clamp((d*d+.286**2-.28**2)/(2*d*.286),-1,1));
      thigh.rotation.order='ZXY';
      thigh.rotation.set(a,0,clamp(atan2(local.x-hips.position.x-side*.102,down),-.45,.45));
      shin.rotation.x=PI-bend;
      const roll=i===swing ? sin(2*PI*u)*.26*strength : 0;
      foot.rotation.set(-a-shin.rotation.x+roll,side*.055,-thigh.rotation.z);
    }
  }
  let onStep=()=>{};
  return {root,update,reset,setFootstep(fn){onStep=fn;}};
}

