import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp=T.MathUtils.clamp;

export function group(parent,name,x=0,y=0,z=0) {
  const g = new T.Group();
  g.name=name;
  g.position.set(x,y,z);
  parent.add(g);
  return g;
}

// Local shading keeps the mask light in the darker reading rooms. Alpha is
// the library's per-pixel indication of how much brush filtering to apply.
export function finish(m,paint) {
  const strength=paint ? '.18' : '1.';
  m.onBeforeCompile = shader => {
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight = mix(outgoingLight, diffuseColor.rgb, .30);
      // Limit reflected firelight before the room's bloom pass. Keep hue.
      float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
      float highlight = max(0., peak - .82);
      outgoingLight *= (.82 + .4 * highlight / (.4 + highlight)) / max(.82,peak);
      #include <opaque_fragment>
      gl_FragColor.a = ${strength};
    `);
  };
  m.customProgramCacheKey=()=>'courier-'+strength;
  return m;
}

export function sculpt(material) {
  const batches = new Map();
  function part(parent,g,color,x,y,z,rx=0,ry=0,rz=0) {
    if (g.index) g=g.toNonIndexed();
    g.deleteAttribute('uv');
    const c=new T.Color(color),position=g.attributes.position, colors=[];
    for (let i=0;i<position.count;i++) {
      const f=clamp(1 + .45*position.getY(i) + .12*position.getZ(i),.76,1.13);
      colors.push(f*c.r,f*c.g,f*c.b);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    if(!batches.has(parent)) batches.set(parent,[]);
    batches.get(parent).push(g);
  }
  function oval(parent,col,x,y,z,w,h,d,rx=0,ry=0,rz=0,n=12) {
    const g=new T.SphereGeometry(1,n,Math.max(6,Math.floor(n*.67))).scale(w,h,d);
    part(parent,g,col,x,y,z,rx,ry,rz);
  }
  function box(p,col,x,y,z,w,h,d,r=.008) {
    part(p,new RoundedBoxGeometry(w,h,d,1,r),col,x,y,z);
  }
  function bake(){
    for(const [parent,parts] of batches){
      const mesh=new T.Mesh(mergeGeometries(parts),material);
      mesh.name=parent.name+' · geometry';
      parent.add(mesh);
    }
    batches.clear();
  }
  return {part,oval,box,bake};
}

