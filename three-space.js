import {t as tr, msg as phrase} from './locale.js';
import {clamp,labToLch,lchToLab,nativeToLch,targetGamut,rawLinear,mapGamut,lchRgb,encode} from './color.js?v=13';

// An orthographic OKLab view. The display mesh is smoothly shaded; selection
// intersects the continuous device gamut independently of its mesh resolution.
const K=420, SIZE=500, SEGMENTS=28, SIDE_EPS=.08;
const meshes=new Map();
let projected=null, sliceImage=null;
const camera=s=>({yaw:Number.isFinite(s.yaw)?s.yaw:-.65,pitch:Number.isFinite(s.pitch)?s.pitch:.36});
const sliceLight=s=>clamp(Number.isFinite(s.sliceL)?s.sliceL:(s.base?.L??.65));
function projection(lab,s){const {yaw,pitch}=camera(s),[L,a,b]=lab,y=L-.5,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),X=a*cy+b*sy,z=-a*sy+b*cy;return [250+K*X,255-K*(y*cp-z*sp),y*sp+z*cp]}
function mesh(gamut){
 if(meshes.has(gamut))return meshes.get(gamut);
 const vertices=[],triangles=[];
 for(let face=0;face<6;face++){
  const start=vertices.length;
  for(let i=0;i<=SEGMENTS;i++)for(let j=0;j<=SEGMENTS;j++){
   const rgb=[i/SEGMENTS,j/SEGMENTS];rgb.splice(Math.floor(face/2),0,face%2);
   const c=nativeToLch(rgb,gamut);vertices.push({lab:lchToLab(c),rgb:lchRgb(c)});
  }
  for(let i=0;i<SEGMENTS;i++)for(let j=0;j<SEGMENTS;j++){
   const a=start+i*(SEGMENTS+1)+j,b=a+SEGMENTS+1,c=b+1,d=a+1;
   triangles.push([a,b,c],[a,c,d]);
  }
 }
 const result={vertices,triangles};meshes.set(gamut,result);return result;
}
function projectedMesh(s){
 const gamut=targetGamut(s.media),cam=camera(s),key=`${gamut}/${cam.yaw}/${cam.pitch}`;
 if(projected?.key===key)return projected;
 const source=mesh(gamut),vertices=source.vertices.map(v=>({...v,p:projection(v.lab,s)})),triangles=[];
 for(const indices of source.triangles){
  const v=indices.map(i=>vertices[i]),[a,b,c]=v.map(x=>x.p),den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
  if(Math.abs(den)<1e-8)continue;
  const t={v,den,minX:Math.min(a[0],b[0],c[0]),maxX:Math.max(a[0],b[0],c[0]),minY:Math.min(a[1],b[1],c[1]),maxY:Math.max(a[1],b[1],c[1])};
  triangles.push(t);
 }
 projected={key,gamut,vertices,triangles,image:null};return projected;
}
function weights(t,x,y){const a=t.v[0].p,b=t.v[1].p,c=t.v[2].p,u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/t.den,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/t.den;return [u,v,1-u-v]}
const blend=(v,w,field,k)=>v[0][field][k]*w[0]+v[1][field][k]*w[1]+v[2][field][k]*w[2];
function surfaceImage(ctx,m){
 if(m.image)return m.image;
 const image=ctx.createImageData(SIZE,SIZE),depth=new Float32Array(SIZE*SIZE);depth.fill(-Infinity);
 for(const t of m.triangles){
  const minX=Math.max(0,Math.ceil(t.minX)),maxX=Math.min(SIZE-1,Math.floor(t.maxX)),minY=Math.max(0,Math.ceil(t.minY)),maxY=Math.min(SIZE-1,Math.floor(t.maxY));
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const w=weights(t,x,y);if(w.some(v=>v< -1e-8))continue;
   const z=blend(t.v,w,'p',2),index=y*SIZE+x;if(z<depth[index])continue;depth[index]=z;
   const pixel=index*4;for(let k=0;k<3;k++)image.data[pixel+k]=255*clamp(blend(t.v,w,'rgb',k));image.data[pixel+3]=255;
  }
 }
 m.image=image;return image;
}
function sliceCoordinate(point,s){
 const {yaw,pitch}=camera(s),sp=Math.sin(pitch);if(Math.abs(sp)<SIDE_EPS)return null;
 const L=sliceLight(s),X=(point[0]-250)/K,Y=(255-point[1])/K,z=((L-.5)*Math.cos(pitch)-Y)/sp,cy=Math.cos(yaw),sy=Math.sin(yaw);
 return [L,X*cy-z*sy,X*sy+z*cy];
}
const within=rgb=>rgb.every(x=>Number.isFinite(x)&&x>=-2e-7&&x<=1+2e-7);
const polynomial=(p,z)=>((p[0]*z+p[1])*z+p[2])*z+p[3];
function planeRoots(p,value){
 // A linear OKLab viewing ray becomes a cubic in linear device RGB. Splitting
 // at its stationary points finds even a tangent or arbitrarily thin interval;
 // fixed-depth marching previously skipped those visible boundary colours.
 const q=[p[0],p[1],p[2],p[3]-value],a=3*q[0],b=2*q[1],c=q[2],cuts=[-2,2],roots=[];
 if(Math.abs(a)<1e-14){if(Math.abs(b)>1e-14)cuts.push(-c/b)}else{
  const discriminant=b*b-4*a*c;if(discriminant>=-1e-14){const sqrt=Math.sqrt(Math.max(0,discriminant)),term=-.5*(b+(b<0?-sqrt:sqrt));if(Math.abs(term)>1e-15)cuts.push(term/a,c/term);else cuts.push(-b/(2*a))}
 }
 const sorted=cuts.filter(z=>z>=-2&&z<=2).sort((x,y)=>x-y);
 for(let i=0;i<sorted.length;i++){
  let lo=sorted[i],left=polynomial(q,lo);if(Math.abs(left)<1e-12)roots.push(lo);if(i===sorted.length-1)continue;
  let hi=sorted[i+1],right=polynomial(q,hi);if(left*right>=0)continue;
  for(let j=0;j<45;j++){const mid=(lo+hi)/2,v=polynomial(q,mid);if(left*v<=0){hi=mid;right=v}else{lo=mid;left=v}}
  roots.push((lo+hi)/2);
 }
 return roots;
}
function exactSurfaceHit(point,s,gamut){
 const {yaw,pitch}=camera(s),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),X=(point[0]-250)/K,Y=(255-point[1])/K;
 const colorAt=z=>{const L=.5+Y*cp+z*sp,localZ=-Y*sp+z*cp,a=X*cy-localZ*sy,b=X*sy+localZ*cy;return {L,C:Math.hypot(a,b),h:Math.atan2(b,a)*180/Math.PI}};
 const at=z=>{const c=colorAt(z);return c.L>=0&&c.L<=1&&within(rawLinear(c,gamut))?c:null};
 const samples=[-1,0,1,2].map(z=>rawLinear(colorAt(z),gamut)),cuts=[-2,2];
 for(let k=0;k<3;k++){
  const d=samples[1][k],b=(samples[2][k]+samples[0][k]-2*d)/2,t=(samples[2][k]-samples[0][k])/2,a=(samples[3][k]-d-4*b-2*t)/6,p=[a,b,t-a,d];
  cuts.push(...planeRoots(p,-2e-7),...planeRoots(p,1+2e-7));
 }
 if(Math.abs(sp)>1e-14)cuts.push((-.5-Y*cp)/sp,(.5-Y*cp)/sp);
 const sorted=cuts.filter(z=>z>=-2&&z<=2).sort((a,b)=>a-b);
 for(let i=sorted.length-1;i>=0;i--){
  let c=at(sorted[i]);
  if(!c&&i>0){let lo=(sorted[i]+sorted[i-1])/2,hi=sorted[i];if(at(lo)){for(let j=0;j<32;j++){const mid=(lo+hi)/2;if(at(mid))lo=mid;else hi=mid}c=at(lo)}}
  if(c){c.h=(c.h+360)%360;const p=projection(lchToLab(c),s);return {c,p,d:Math.hypot(p[0]-point[0],p[1]-point[1])}}
 }
 return null;
}
function createSliceImage(ctx,s){
 const gamut=targetGamut(s.media),cam=camera(s),L=sliceLight(s),key=`${gamut}/${cam.yaw}/${cam.pitch}/${L}`;
 if(sliceImage?.key===key)return sliceImage;
 const image=ctx.createImageData(SIZE,SIZE),outline=[];
 if(Math.abs(Math.sin(cam.pitch))>=SIDE_EPS){
  const displayLimit=Array.from({length:720},(_,i)=>mapGamut({L,C:.5,h:i/2},'srgb').C);
  for(let h=0;h<360;h++)outline.push(projection(lchToLab(mapGamut({L,C:.5,h},gamut)),s));
  const minX=Math.max(0,Math.floor(Math.min(...outline.map(p=>p[0])))),maxX=Math.min(SIZE-1,Math.ceil(Math.max(...outline.map(p=>p[0])))),minY=Math.max(0,Math.floor(Math.min(...outline.map(p=>p[1])))),maxY=Math.min(SIZE-1,Math.ceil(Math.max(...outline.map(p=>p[1]))));
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const lab=sliceCoordinate([x,y],s),c=labToLch(lab);if(!within(rawLinear(c,gamut)))continue;
   const preview={...c,C:Math.min(c.C,displayLimit[Math.round(c.h*2)%720])},rgb=rawLinear(preview).map(v=>clamp(encode(v))),index=(y*SIZE+x)*4;
   for(let k=0;k<3;k++)image.data[index+k]=rgb[k]*255;image.data[index+3]=255;
  }
 }
 sliceImage={key,image,outline};return sliceImage;
}
function drawAxes(ctx,s,L=.5){
 const axes=[[[0,0,0],[1,0,0],'L'],[[L,-.4,0],[L,.4,0],'a'],[[L,0,-.4],[L,0,.4],'b']];
 ctx.save();ctx.lineWidth=1;ctx.strokeStyle='#455f7166';ctx.fillStyle='#405563';ctx.font='12px monospace';ctx.setLineDash([3,4]);
 for(const [a,b,label]of axes){const u=projection(a,s),v=projection(b,s);ctx.beginPath();ctx.moveTo(u[0],u[1]);ctx.lineTo(v[0],v[1]);ctx.stroke();ctx.fillText(label,v[0]+7,v[1]-7)}ctx.restore();
}
function drawImageOverBackground(ctx,image){
 // putImageData ignores compositing. Fill transparent pixels so the caller gets
 // a complete opaque backdrop without needing an extra offscreen canvas.
 for(let i=0;i<image.data.length;i+=4)if(!image.data[i+3]){image.data[i]=247;image.data[i+1]=249;image.data[i+2]=250;image.data[i+3]=255}
 ctx.putImageData(image,0,0);
}
export function drawThreeSurface(ctx,s){
 ctx.save();ctx.globalAlpha=1;
 const gamut=targetGamut(s.media),slice=s.threeMode==='slice',L=sliceLight(s);
 if(slice){
  const result=createSliceImage(ctx,s);drawImageOverBackground(ctx,result.image);
  if(result.outline.length){ctx.beginPath();result.outline.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.strokeStyle='#31495c99';ctx.lineWidth=1.2;ctx.stroke()}
  if(L<1e-8||L>1-1e-8){const p=projection([L,0,0],s);ctx.fillStyle=L>.5?'#fff':'#000';ctx.strokeStyle='#607382';ctx.beginPath();ctx.arc(p[0],p[1],4,0,Math.PI*2);ctx.fill();ctx.stroke()}
 }else drawImageOverBackground(ctx,surfaceImage(ctx,projectedMesh(s)));
 drawAxes(ctx,s,slice?L:.5);
 ctx.fillStyle='#526a78';ctx.font='11px sans-serif';ctx.textAlign='left';ctx.fillText(`${gamut==='rec2020'?'Rec.2020':gamut==='p3'?'Display P3':'sRGB'} ${slice?phrase`明度截面 · L ${(L*100).toFixed(0)}%`:tr('连续色域表面')} → OKLab`,25,20);
 if(slice&&L>=1e-8&&L<=1-1e-8&&Math.abs(Math.sin(camera(s).pitch))<SIDE_EPS){ctx.textAlign='center';ctx.fillText(tr('截面接近侧视，请旋转后取色'),250,450)}
 ctx.restore();
}
export function pickThreeSurface(point,s,tolerance=15){
 if(!Array.isArray(point)||point.length<2||!point.slice(0,2).every(Number.isFinite))return null;
 if(s.threeMode==='slice'){
  const L=sliceLight(s);let c;
  if(L<1e-8||L>1-1e-8){const p=projection([L,0,0],s),d=Math.hypot(point[0]-p[0],point[1]-p[1]);return d<=Math.min(8,Math.max(0,tolerance))?{c:{L,C:0,h:0},p,d}:null}
  const lab=sliceCoordinate(point,s);if(!lab)return null;
  c=labToLch(lab);if(!within(rawLinear(c,targetGamut(s.media))))return null;
  return {c,p:projection(lchToLab(c),s),d:0};
 }
 return exactSurfaceHit(point,s,targetGamut(s.media));
}
