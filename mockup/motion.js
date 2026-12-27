import {Euler, Quaternion, Vector3, MathUtils} from 'three';

const {lerp, smoothstep}=MathUtils;
const arc=t=>4*t*(1-t);
const point=p=>new Vector3(p[0],p[1],p[2]);
const orientation=p=>new Quaternion().setFromEuler(new Euler(p[3]||0,p[4]||0,p[5]||0));
const tilt=new Quaternion(),axis=new Vector3(0,1,0);
// Shared packing order for the two independent viewers. Positive Z faces the customer.
export const inside={
  pouch:[0,0,0],coupon:[0,-54,-11.64,0,Math.PI,.013],pack:[1,-9,-8.17,0,0,-.017],
  note:[0,-10,-10.95,0,Math.PI,Math.PI/2],case:[0,-11.8,.32],card:[0,-28.35,7.12]
};
const timeline={
  pouch:[0,-235], coupon:[.055,-158], note:[.018,-26],
  pack:[.067,66], case:[.092,97], card:[.116,120]
};

function place(g,scale,shadow){
  g.visible=scale>.0001;
  g.scale.setScalar(scale);
  g.userData.shade.userData.weight=shadow;
}

// Millimetres relative to the centre of the pouch. The pile clears the 80 mm
// opening before it descends. Reverse the same motion to take everything out.
export function packingTrack(objects,spread,inside){
  const tracks=Object.keys(objects).map(id=>{
    const g=objects[id], start=point(spread[id]), end=point(inside[id]);
    const from=orientation(spread[id]), to=orientation(inside[id]);
    const travel=id==='pouch'?-80:126;
    const [delay,lift]=timeline[id];
    const turns=id==='note'||id==='coupon';
    return (t,above,clearance)=>{
      const f=smoothstep(t,delay,.455);
      g.position.lerpVectors(start,end,f);
      g.position.y+=travel*f*above;
      g.position.z+=clearance*lift;
      g.quaternion.slerpQuaternions(from,to,turns?smoothstep(t,.075,.36):f);
      g.quaternion.multiply(tilt.setFromAxisAngle(axis,arc(f)*(id==='pouch'?-.12:.12)));
      place(g,1,id==='pouch'?1-.4*above*f:lerp(1,.46,smoothstep(f,.2,.94)));
    };
  });
  return t=>{
    const above=1-smoothstep(t,.47,.88);
    // Separate in depth first so both paper inserts can flip without clipping each other.
    const clearance=smoothstep(t,0,.136)*(1-smoothstep(t,.292,.452));
    for(const item of tracks)item(t,above,clearance);
    return {
      fill:1-above,
      open:smoothstep(t,.19,.48)*(1-smoothstep(t,.875,1))
    };
  };
}

// Start from what's actually on screen. Changing direction or picking another
// item during a transition must not reset objects to their original positions.
export function focusTrack(objects,positions,{view,previous,insert,wasInserted}){
  const seating=insert&&view==='case'&&!wasInserted&&['case','card'].includes(previous);
  const removing=previous==='case'&&wasInserted&&view==='case'&&!insert;
  const tracks=Object.keys(objects).map(id=>{
    const g=objects[id],dest=positions[id];
    const was=g.visible;
    const from=g.position.clone(),to=dest?point(dest):from.clone();
    const q0=g.quaternion.clone(),q1=dest?orientation(dest):q0.clone();
    const weight=g.userData.shade.userData.weight;
    const initial=was?g.scale.x:0,final=dest?1:0;
    const shadow=dest?((view==='packed'&&id!=='pouch')||(insert&&id==='card') ? .46 : 1):0;

    if(id==='card'&&(seating||removing)){
      // The card moves at full scale. It slides down and seats under the clear lip.
      const outside=new Vector3(0,151,17);
      if(!was){ from.copy(outside); q0.copy(q1); }
      if(removing)to.copy(outside);
      return t=>{
        const slide=smoothstep(t,0,1);
        const height=arc(slide);
        g.position.lerpVectors(from,to,slide);
        g.position.z+=height*12;
        if(seating&&previous==='card')g.position.y+=height*42;
        g.quaternion.slerpQuaternions(q0,q1,slide);
        g.quaternion.multiply(tilt.setFromAxisAngle(axis,height*.105));
        place(g,removing&&t===1?0:1,lerp(weight,shadow,slide));
      };
    }
    if(!was&&dest){
      from.copy(to);
      from.x+=view==='all'?to.x*.4:16;
      from.y-=12;
      from.z-=26;
      q0.copy(q1).multiply(tilt.setFromAxisAngle(axis,.52));
    }else if(was&&!dest){
      to.x+=from.x===0?-24:from.x*.42;
      to.y+=from.y*.25-6;
      to.z-=46;
      q1.multiply(tilt.setFromAxisAngle(axis,-.38));
    }
    const lift=was&&dest?Math.min(26,from.distanceTo(to)*.19):0;
    return t=>{
      const f=smoothstep(t,was?0:.055,dest?1:.76);
      g.position.lerpVectors(from,to,f);
      g.position.z+=lift*arc(f);
      g.quaternion.slerpQuaternions(q0,q1,f);
      place(g,lerp(initial,final,f),lerp(weight,shadow,f));
    };
  });
  return t=>{for(const item of tracks)item(t)};
}
