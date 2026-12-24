// Flight uses world-space altitude. Only the human follows the stair tracks.
// Clicks can land on a floor. With the keyboard we keep the last height until
// the player descends, including when leaving the balcony.
import {Vector3, MathUtils} from 'three';
const {clamp}=MathUtils;
const {abs,sign,hypot,min,max}=Math;
export function makeFlight({pos,vel,free,freeU,GLY,GLX,STC,W,L,TX,ROWS}) {
  const rail=GLY+1.36, width=W-.86, cruise=1.85;
  const deck=(x,y,z)=>y>=GLY-.02 && (x>=GLX-.05 || abs(z)>L+.54);
  const floor=()=>deck(pos.x,pos.y,pos.z)?GLY:0;
  const state={floor,route,step,reset,speed:0,airborne:false};
  let holdY=0,vertical=0,paused=0,autoLift=false;
  function reset(){
    holdY=pos.y;vertical=0;paused=0;autoLift=false;
    state.speed=0;state.airborne=pos.y>floor()+.03;
    vel.set(0,0,0);
  }
  // Ground clearance includes lamps, chairs, the gallery railing and
  // spiral. An owl may cross the spiral from above, without mounting it.
  function clearance(x,z,y){
    const az=abs(z);
    if(az>L+.64) {
      if(y>GLY-.1) return freeU(x,z)?GLY:GLY+1.59;
      if(az>L+4.15 && x<1.35)return Infinity;
      return az>L+1.55 && az<L+4.18 && abs(abs(x)-3.7)<2.16?1.66:0;
    }
    if(az>L-.72) return x>6.76?GLY:0;
    if(hypot(x-STC.x,z-STC.z)<1.33)return rail+.22;
    if(x>GLX-.37) return x<GLX+.38?rail:GLY;
    if(x<-6.23 && az<3.14)return Infinity;
    if(x< -4.33 && x> -5.84 && az<2.75)return 1.24;
    if(abs(abs(x)-TX)<1.83 && ROWS.some(r=>abs(z-r)<2.07)){
      if(abs(abs(x)-TX)<.97)return 1.68;
      return free(x,z,0)?0:1.29;
    }
    return free(x,z,0)?0:1.4;
  }
  function allowed(x,y,z) {
    if(abs(x)>width+.001 || abs(z)>L+5.31 || y<-.001 || y>10.8)return false;
    if(abs(z)>L-.72 && abs(z)<L+1.24){
      const dx=abs(abs(x)-3.7);
      if(x>6.76)return abs(x-7.3)<.23 && y>=GLY && y<GLY+.61;
      return dx<2.38 && y<.59+Math.sqrt(2.39**2-dx**2);
    }
    if(abs(z)>=L+1.24 && (y>7.8 || (y<GLY && y>3.57)))return false;
    return y+.002>=clearance(x,z,y);
  }

  // Fly through an arch when leaving the hall. Cross the open railing at
  // altitude, and use the balcony doorway for an upper reading room.
  function route(p,upper) {
    const points=[];
    const x=clamp(p.x,-width,width), z=clamp(p.z,-L-5.25,L+5.25);
    const startEnd=abs(pos.z)>L+.65?sign(pos.z):0;
    const finishEnd=abs(z)>L+.65?sign(z):0;
    const add=(a,b,c)=>points.push(new Vector3(a,b,c));
    let ax=pos.x, az=pos.z;
    function hall(bx,bz){
      const cross=ax>GLX-.38||bx>GLX-.38;
      const h=cross?rail+.24:cruise;
      if(cross) {
        add(ax,h,az);
        add(bx,h,bz);
      }else if(hypot(ax-bx,az-bz)>.9) {
        add(bx,h,bz);
      }
      ax=bx;az=bz;
    }
    function door(end,high,exit,side){
      const px=high?7.3:side<0?-3.7:3.7, py=high?GLY+.39:1.78;
      const outer=end*(L+1.48),inner=end*(L-1.28);
      if(!exit) hall(px,inner);
      add(px,py,exit?outer:inner);
      add(px,py,exit?inner:outer);
      ax=px;az=exit?inner:outer;
    }
    const upstairs=floor()===GLY;
    if(!startEnd || startEnd!==finishEnd || upstairs!==upper){
      if(startEnd)door(startEnd,upstairs,true,ax);
      if(finishEnd)door(finishEnd,upper,false,x);
      else if(upper){
        const landing=clamp(x,GLX+.52,width);
        hall(landing,clamp(z,-L+1,L-1));
        add(landing,GLY,clamp(z,-L+1,L-1));
        return points;
      }else hall(min(x,GLX-.5),clamp(z,-L+1,L-1));
    }
    let bx=finishEnd?x:min(x,GLX-.50),bz=finishEnd?sign(z)*max(L+1.42,abs(z)):clamp(z,-L+1,L-1);
    if(!finishEnd && bx<-6.16 && abs(bz)<3.22)bx=-6.13;
    if(finishEnd&&!upper && abs(bz)>L+4.1 && bx<1.4)bz=sign(bz)*(L+4.1);
    const base=upper?GLY:0;
    add(bx,max(base,clearance(bx,bz,base)),bz);
    return points;
  }
  function step(dt,{path,tx,tz,verticalKey,boost}) {
    if(dt<=0)return null;
    const point=path?.[0],oldX=pos.x,oldZ=pos.z,oldY=pos.y;
    const speed=3.5+boost;
    let goal=holdY;
    if(point){
      const dx=point.x-pos.x,dz=point.z-pos.z,d=hypot(dx,dz);
      const v=d>.001?min(speed,d*5.2)/d:0;
      tx=dx*v;tz=dz*v;
      goal=point.y;
      if(d>.62 && goal<=floor()+.02)goal+=cruise;
      holdY=pos.y;
      autoLift=false;
    }else if(verticalKey){
      holdY=clamp(pos.y+verticalKey*min(3.65+boost,5)*dt, floor(),10.8);
      goal=holdY;autoLift=false;
    }else if(hypot(tx,tz)>.05 && (pos.y<floor()+.023 || autoLift)){
      autoLift=true;
      goal=holdY=floor()+cruise;
      if(pos.y>=goal-.04)autoLift=false;
    }else if(!point) autoLift=false;

    // Look ahead far enough to rise over a desk before reaching it.
    const speedXY=hypot(tx,tz);
    if(speedXY>.02 && !verticalKey){
      for(const t of [.09,.22,.38,.56]){
        const f=point?min(t,hypot(point.x-pos.x,point.z-pos.z)/speedXY):t;
        const x=pos.x+tx*f,z=pos.z+tz*f;
        const y=clearance(x,z,pos.y);
        if(isFinite(y) && y>goal && abs(z)<L-.72)goal=y+.1;
      }
    }
    if(!point && !verticalKey)holdY=goal;
    const following=point || !verticalKey;
    const rise=following?clamp((goal-pos.y)*5.7,-4.15,4.15):(goal-pos.y)/dt;
    vertical=following?vertical+(rise-vertical)*-Math.expm1(-16*dt):rise;
    const dy=clamp(vertical*dt,min(0,goal-pos.y),max(0,goal-pos.y));
    const y=clamp(pos.y+dy,floor(),10.8);
    // In the end rooms floor and ceiling separate the two stories.
    // A standing reader can switch right at a chair or desk edge.
    // Always let the bird rise out of that clearance margin.
    const minHeight=clearance(pos.x,pos.z,pos.y);
    if(allowed(pos.x,y,pos.z) || (y>pos.y && pos.y<minHeight && isFinite(minHeight)))pos.y=y;
    else vertical=0;
    if(verticalKey || (!point && abs(goal-pos.y)<.001))holdY=pos.y;
    const gain=-Math.expm1(-dt*(point?13:9));
    vel.x+=(tx-vel.x)*gain;vel.z+=(tz-vel.z)*gain;
    let x=clamp(pos.x+vel.x*dt,-width,width),z=clamp(pos.z+vel.z*dt,-L-5.3,L+5.3);
    if(allowed(x,pos.y,pos.z))pos.x=x;else vel.x=0;
    if(allowed(pos.x,pos.y,z))pos.z=z;else vel.z=0;
    state.speed=hypot(pos.x-oldX,pos.z-oldZ)/dt;
    state.airborne=pos.y-floor()>.025;
    if(point){
      const arrived=hypot(point.x-pos.x,point.z-pos.z)<.065 && abs(pos.y-point.y)<.065;
      paused=state.speed<.045 && abs(pos.y-oldY)<.001?paused+dt:0;
      if(arrived){
        path.shift();paused=0;
        if(!path.length){
          holdY=point.y;vel.set(0,0,0);vertical=0;
          return 'arrived';
        }
      }else if(paused>1.15){reset();return 'blocked';}
    }else paused=0;
    return null;
  }
  return state;
}

