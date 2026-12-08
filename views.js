import {language, t as tr, msg as phrase} from './locale.js';
import {drawThreeSurface,pickThreeSurface} from './three-space.js?v=13';
import {clamp,wrap,lchToLab,labToLch,rawLinear,mapGamut,encode,rgbHex,lchRgb,hslToRgb,rgbToHsl,rgbToLch,nativeToLch,lchToXy,lchToXyz,xyToLch,targetGamut,contrast,parseColor,delta} from './color.js?v=13';
const R=210, K=420, r=Math.PI/180;
export let spectral=[];
export const spectralReady=fetch('./data/CIE_xyz_1931_2deg.csv').then(x=>{if(!x.ok)throw Error(tr('光谱数据未加载'));return x.text()}).then(t=>{spectral=t.trim().split(/\r?\n/).map(line=>line.split(',').map(Number));if(spectral.length!==471||spectral.some(a=>a.length!==4||a.some(x=>!Number.isFinite(x))))throw Error(tr('光谱数据不完整'));return spectral});
// Maximum measured xy→Oklab→xy round-trip error on all 471 samples: 8.41e-8.
// This tolerance is for classifying the boundary; picking still snaps strictly.
export const XY_EPSILON=2e-7;
const normalizedXY=([x,y])=>{const sum=x+y;if(sum>1&&sum<1+1e-12){x/=sum;y=Math.min(y/sum,1-x)}return [x,y]};
let xyLocus=[];
const xyRows=()=>{if(xyLocus.length!==spectral.length)xyLocus=spectral.map(a=>{const sum=a[1]+a[2]+a[3];return normalizedXY([a[1]/sum,a[2]/sum])});return xyLocus};
function boundaryXY(p){const a=xyRows();let point=null,distance=Infinity;for(let i=0;i<a.length;i++){const u=a[i],v=a[(i+1)%a.length],dx=v[0]-u[0],dy=v[1]-u[1],den=dx*dx+dy*dy;if(den<1e-20)continue;const t=clamp(((p[0]-u[0])*dx+(p[1]-u[1])*dy)/den),q=normalizedXY([u[0]+t*dx,u[1]+t*dy]),d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d<distance){distance=d;point=q}}return {point,distance}}
export function insideXY(p,epsilon=XY_EPSILON){if(!p?.every(Number.isFinite)||!spectral.length)return false;const points=xyRows();let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside||boundaryXY(p).distance<=Math.max(0,epsilon)}
export function nearestXY(p){if(!p?.every(Number.isFinite)||!spectral.length)return null;return insideXY(p,0)?normalizedXY(p):boundaryXY(p).point}
export function xyStatus(c){const xyz=lchToXyz(c),sum=xyz.reduce((a,b)=>a+b,0),defined=xyz.every(Number.isFinite)&&sum>1e-18;const point=defined?[xyz[0]/sum,xyz[1]/sum]:[.3127,.329];return {point,defined,outside:defined&&spectral.length>0&&!insideXY(point)}}
export function wavelengthColor(nm,L){const a=xyRows()[Math.round(nm)-360];return a?xyToLch(a[0],a[1],L):null}
export const cssColor=(p,s)=>s.media==='p3'?`color(display-p3 ${p.p3.join(' ')})`:p.hex;
export const ink=p=>p.rgb.reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)>.61?'#16202a':'#ffffff';
export function project(c,s){if(s.view==='xy'){const [x,y]=xyStatus(c).point;return [35+x*510,460-y*510]}
 if(s.view==='three'){const [L,a,b]=lchToLab(c),y=L-.5,cy=Math.cos(s.yaw),sy=Math.sin(s.yaw),cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),X=a*cy+b*sy,z=-a*sy+b*cy,Y=y*cp-z*sp;return [250+K*X,255-K*Y,y*sp+z*cp]}
 const v=s.space==='hsl'?rgbToHsl(lchRgb(c),c.h):null,h=v?v.h:c.h,t=v?v.s:c.C/.4;return [250+Math.sin(h*r)*R*t,250-Math.cos(h*r)*R*t];}
export function unproject(p,s,current,start=null){if(s.view==='xy'){if(!spectral.length)return null;const xy=nearestXY([(p[0]-35)/510,(460-p[1])/510]);return xy?xyToLch(xy[0],xy[1],current.L):null}
 if(s.view==='three'){if(!start)return null;if(s.threeMode==='slice'){const origin=project(current,s);return pickThreeSurface([origin[0]+p[0]-start[0],origin[1]+p[1]-start[1]],s)?.c||null}const [L,a,b]=lchToLab(current),dx=(p[0]-start[0])/K,dy=-(p[1]-start[1])/K,cy=Math.cos(s.yaw),sy=Math.sin(s.yaw),cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),z=-dy*sp,c=labToLch([clamp(L+dy*cp),a+dx*cy-z*sy,b+dx*sy+z*cy],current.h);return {...c,C:Math.min(.5,c.C)}}
 const x=p[0]-250,y=p[1]-250,h=wrap(Math.atan2(x,-y)/r),t=clamp(Math.hypot(x,y)/R);return s.space==='hsl'?rgbToLch(hslToRgb({...rgbToHsl(lchRgb(current),current.h),h,s:t}),h):{...current,C:t*.4,h};}
let cacheKey='';
export function renderBackdrop(canvas,s,current){const ctx=canvas.getContext('2d'),key=s.view==='three'?JSON.stringify([s.view,s.media,s.yaw,s.pitch,s.threeMode,s.sliceL]):JSON.stringify([s.view,s.space,Math.round(current.L*200),s.media,s.guide,s.yaw,s.pitch,spectral.length,s.xySrgb??true,s.xyP3??true,s.xy2020??false,s.view==='wheel'&&s.space==='hsl'?rgbToHsl(lchRgb(current)).l:0]);if(language+key===cacheKey)return;cacheKey=language+key;canvas.width=500;canvas.height=500;ctx.clearRect(0,0,500,500);
 if(s.view==='three'){drawThreeSurface(ctx,s);return}
 if(s.view==='xy'){drawXY(ctx,s,current);return}
 const im=ctx.createImageData(500,500),L=Math.round(current.L*200)/200,hl=rgbToHsl(lchRgb(current)).l;
 const boundaries=Array.from({length:720},(_,i)=>mapGamut({L,C:.4,h:i/2},targetGamut(s.media)).C),displayBound=Array.from({length:720},(_,i)=>mapGamut({L,C:.4,h:i/2},'srgb').C);
 for(let y=39;y<462;y++)for(let x=39;x<462;x++){const dx=x-250,dy=y-250,t=Math.hypot(dx,dy)/R;if(t>1)continue;const h=wrap(Math.atan2(dx,-dy)/r),limit=boundaries[Math.floor(h*2)%720],C=t*.4;let rgb;
 if(s.space==='hsl')rgb=hslToRgb({h,s:t,l:hl});else rgb=rawLinear({L,C:Math.min(C,limit,displayBound[Math.floor(h*2)%720]),h}).map(v=>clamp(encode(v)));
 const fade=s.guide&&s.space==='oklch'&&C>limit?((x+y)%12<3?.18:.32):1;const i=(y*500+x)*4;im.data[i]=Math.round((rgb[0]*fade+.89*(1-fade))*255);im.data[i+1]=Math.round((rgb[1]*fade+.92*(1-fade))*255);im.data[i+2]=Math.round((rgb[2]*fade+.93*(1-fade))*255);im.data[i+3]=255}
 ctx.putImageData(im,0,0);ctx.strokeStyle='#23394925';ctx.lineWidth=1;for(let rr of [R/4,R/2,R*3/4,R]){ctx.beginPath();ctx.arc(250,250,rr,0,Math.PI*2);ctx.stroke()}
 for(let h=0;h<360;h+=30){ctx.beginPath();ctx.moveTo(250,250);ctx.lineTo(250+Math.sin(h*r)*R,250-Math.cos(h*r)*R);ctx.stroke();ctx.font='11px monospace';ctx.fillStyle='#647581';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(h+'°',250+Math.sin(h*r)*(R+19),250-Math.cos(h*r)*(R+19))}
 if(s.guide&&s.space==='oklch'){ctx.beginPath();boundaries.forEach((c,i)=>{const h=i/2*r,rr=c/.4*R,x=250+Math.sin(h)*rr,y=250-Math.cos(h)*rr;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath();ctx.strokeStyle='#30445188';ctx.setLineDash([3,3]);ctx.stroke();ctx.setLineDash([])}
}
function drawXY(ctx,s,current){ctx.fillStyle='#f7f9fa';ctx.fillRect(0,0,500,500);if(!spectral.length){ctx.fillStyle='#536573';ctx.fillText(tr('CIE 数据加载中…'),180,250);return}
 const locus=xyRows();ctx.beginPath();locus.forEach(([x,y],i)=>{const p=[35+x*510,460-y*510];i?ctx.lineTo(...p):ctx.moveTo(...p)});ctx.closePath();ctx.save();ctx.clip();const im=ctx.createImageData(430,435);
 // Low-resolution chromaticity field with retained out-of-gamut hatching.
 for(let py=0;py<435;py+=2)for(let px=0;px<430;px+=2){const x=px/510,y=(435-py)/510;if(y<=0||x+y>=1)continue;const c=xyToLch(x,y,Math.max(.1,current.L)),mapped=mapGamut(c),rgb=rawLinear(mapped).map(v=>clamp(encode(v))),out=s.guide&&mapGamut(c,targetGamut(s.media)).C<c.C-1e-5,fade=out?((px+py)%14<4?.25:.7):1;for(let j=0;j<2;j++)for(let i=0;i<2;i++){if(px+i>=430||py+j>=435)continue;const o=((py+j)*430+px+i)*4;for(let k=0;k<3;k++)im.data[o+k]=(rgb[k]*fade+.93*(1-fade))*255;im.data[o+3]=255}}
 const off=document.createElement('canvas');off.width=430;off.height=435;off.getContext('2d').putImageData(im,0,0);ctx.drawImage(off,35,25);ctx.restore();ctx.strokeStyle='#536675';ctx.lineWidth=1.2;ctx.stroke();
 ctx.fillStyle='#6b7c85';ctx.font='10px monospace';ctx.textAlign='center';ctx.strokeStyle='#3346521c';ctx.lineWidth=1;for(let i=0;i<=8;i++){const v=i*.1,p=35+v*510,q=460-v*510;ctx.beginPath();ctx.moveTo(p,25);ctx.lineTo(p,460);ctx.moveTo(35,q);ctx.lineTo(465,q);ctx.stroke();ctx.fillText(v.toFixed(1),p,477);ctx.fillText(v.toFixed(1),20,q+3)}
 const triangles=[
  {name:'sRGB',show:s.xySrgb??true,color:'#163d63',dash:[],a:[[.64,.33],[.3,.6],[.15,.06]],label:[250,374]},
  {name:'Display P3',show:s.xyP3??true,color:'#a92668',dash:[8,4],a:[[.68,.32],[.265,.69],[.15,.06]],label:[298,205]},
  {name:'Rec.2020',show:s.xy2020??false,color:'#654e12',dash:[3,4],a:[[.708,.292],[.17,.797],[.131,.046]],label:[210,159]}
 ];
 let legendRow=0;for(const t of triangles){if(!t.show)continue;ctx.save();ctx.beginPath();t.a.forEach(([x,y],i)=>{i?ctx.lineTo(35+x*510,460-y*510):ctx.moveTo(35+x*510,460-y*510)});ctx.closePath();ctx.lineJoin='round';ctx.setLineDash([]);ctx.lineWidth=5.5;ctx.strokeStyle='#fffffff0';ctx.stroke();ctx.lineWidth=2.4;ctx.strokeStyle=t.color;ctx.setLineDash(t.dash);ctx.stroke();ctx.setLineDash([]);
  // Repeat the name on its edge as well as in a line-style legend.
  ctx.font='600 11px sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';ctx.lineWidth=3.5;ctx.strokeStyle='#ffffff';ctx.strokeText(t.name,...t.label);ctx.fillStyle=t.color;ctx.fillText(t.name,...t.label);
  const y=35+legendRow++*22;ctx.fillStyle='#ffffffed';ctx.fillRect(338,y-10,134,20);ctx.beginPath();ctx.moveTo(344,y);ctx.lineTo(370,y);ctx.setLineDash(t.dash);ctx.strokeStyle=t.color;ctx.lineWidth=2.4;ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=t.color;ctx.fillText(t.name,378,y);ctx.restore();
 }
 ctx.fillStyle='#536674';ctx.textAlign='center';for(const nm of [400,460,480,500,520,540,580,600,650]){const a=spectral[nm-360],sum=a[1]+a[2]+a[3],x=35+a[1]/sum*510,y=460-a[2]/sum*510;ctx.fillText(String(nm),x+(nm>580?17:-14),y-6)}ctx.font='10px sans-serif';ctx.fillText(tr('紫线 · 无单一波长'),298,409);ctx.fillText(tr('CIE 1931 xy · 2° · 斜线为目标色域外'),250,495);
}
export function renderNodes(svg,s,palette,selected){
 const isXY=s.view==='xy',used=[];let collisions=0;
 const positions=palette.map((color,i)=>{
  const p=project(color.requested,s),xy=isXY?xyStatus(color.requested):null;
  const boundary=xy?.outside?nearestXY(xy.point):null,anchor=boundary?[35+boundary[0]*510,460-boundary[1]*510]:p;
  let q=[clamp(anchor[0],17,483),clamp(anchor[1],17,483)];
  if(used.some(u=>Math.hypot(u[0]-q[0],u[1]-q[1])<29)){collisions++;for(let n=1;n<80;n++){const rr=18+Math.floor(n/10)*18,t=n*2.399,next=[clamp(anchor[0]+Math.cos(t)*rr,17,483),clamp(anchor[1]+Math.sin(t)*rr,17,483)];if(used.every(u=>Math.hypot(u[0]-next[0],u[1]-next[1])>30)){q=next;break}}}
  used.push(q);return {p,q,i,anchor,xy};
 });
 const xyOutside=positions.filter(x=>x.xy?.outside).length,xyUndefined=positions.filter(x=>isXY&&!x.xy.defined).length,xyLabelOffsets=positions.filter(x=>isXY&&Math.hypot(x.p[0]-x.q[0],x.p[1]-x.q[1])>1).length;
 const closed=palette.length>2&&['equal','triad','square','tetrad','hexagon','pentagram'].includes(s.rule),pathPositions=closed?[...positions,positions[0]]:positions;
 // No chromaticity path is implied through an undefined black placeholder.
 const path=xyUndefined?'':pathPositions.map(({p})=>p.slice(0,2).join(',')).join(' '),dash=xyOutside?' stroke-dasharray="5 4"':'';
 let out=relationGuides(s,palette,positions,selected)+`<polyline points="${path}" fill="none" stroke="#ffffffaa" stroke-width="3"${dash}/><polyline points="${path}" fill="none" stroke="${xyOutside?'#a2394e99':'#18344e66'}" stroke-width="1"${dash}/>`;
 for(const {p,q,i,xy} of positions){
  const c=palette[i],mapped=project(c.mapped,s),moved=Math.hypot(p[0]-q[0],p[1]-q[1])>1,defined=!isXY||xy.defined;
  if((s.guide||isXY&&i===selected)&&c.mappedFlag&&s.view!=='three'&&defined){out+=`<line x1="${p[0]}" y1="${p[1]}" x2="${mapped[0]}" y2="${mapped[1]}" stroke="#132c4299" stroke-dasharray="3 3"/><circle data-mapped-point="${i}" cx="${mapped[0]}" cy="${mapped[1]}" r="${isXY&&i===selected?7:4}" fill="none" stroke="#203a4d" stroke-width="${isXY&&i===selected?2:1}"/>`;if(isXY&&i===selected)out+=`<text x="${mapped[0]+10}" y="${mapped[1]-10}" class="relation-label">${tr('映射')}</text>`}
  if(moved&&defined)out+=`<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${xy?.outside?'#a2394e':'#263b50'}"${xy?.outside?' stroke-dasharray="4 3"':''}/>`;
  if(xy?.outside){const cross=`M ${p[0]-5} ${p[1]-5} L ${p[0]+5} ${p[1]+5} M ${p[0]+5} ${p[1]-5} L ${p[0]-5} ${p[1]+5}`;out+=`<g data-xy-outside="${i}" pointer-events="none"><title>${phrase`颜色 ${i+1} 的规则目标位于可见色光谱之外；编号已移至最近边界附近。`}</title><path d="${cross}" fill="none" stroke="white" stroke-width="5"/><path d="${cross}" fill="none" stroke="#a2394e" stroke-width="2.2"/></g>`}
  else if(moved&&defined)out+=`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#263b50"/>`;
  const xyLabel=xy?.outside?tr('，目标在可见色光谱外，编号是边界附近的标注'):isXY&&!defined?tr('，没有定义的 xy 坐标，编号仅为占位'):'';
  out+=`<g class="wheel-point" data-point="${i}" role="button" tabindex="0" aria-label="${phrase`颜色 ${i+1}，${c.hex}`}${i===0?tr('，基准'):c.locked?tr('，独立固定'):''}${xyLabel}" transform="translate(${q[0]} ${q[1]})"><circle r="${i===selected?19:16}" fill="#fff" stroke="${xy?.outside?'#a2394e':i===selected?'#203441':'#fff'}" stroke-width="${i===selected?3:1}"/><circle r="13" fill="${cssColor(c,s)}"/><text text-anchor="middle" dominant-baseline="central" fill="${ink(c)}" font-size="10" font-family="monospace" pointer-events="none">${String(i+1).padStart(2,'0')}</text>${c.locked?'<circle cx="12" cy="-12" r="4" fill="#203441" stroke="white"/>':''}</g>`;
 }
 const selectedPosition=positions[selected],selectedXY=selectedPosition?.xy||null;
 if(isXY){
  if(selectedXY?.defined&&!selectedXY.outside){const {p,q}=selectedPosition,shifted=Math.hypot(p[0]-q[0],p[1]-q[1])>1;out+=`<g data-selected-xy-target="${selected}" pointer-events="none"><circle cx="${p[0]}" cy="${p[1]}" r="${shifted?6:23}" fill="none" stroke="white" stroke-width="4"/><circle cx="${p[0]}" cy="${p[1]}" r="${shifted?6:23}" fill="none" stroke="#203a4d" stroke-width="1.5"/>${shifted?`<text x="${p[0]+10}" y="${p[1]+15}" class="relation-label">${tr('目标位置')}</text>`:''}</g>`}
  out+=`<g pointer-events="none" aria-hidden="true"><text x="35" y="13" font-size="10" fill="#6a4050">${tr('× 光谱外目标 · ○ 媒介映射')}</text><text x="35" y="27" font-size="10" fill="#4b6577">${selectedXY&&!selectedXY.defined?tr('所选颜色无有效 xy 坐标，编号仅为占位'):tr('编号可避让，连线回指真实目标位置')}</text></g>`;
 }
 const focused=document.activeElement?.closest?.('[data-point]')?.dataset.point;svg.innerHTML=out;if(focused!==undefined)svg.querySelector(`[data-point="${focused}"]`)?.focus({preventScroll:true});return {positions,collisions,xyOutside,xyUndefined,xyLabelOffsets,selectedXY};
}
function relationGuides(s,palette,positions,selected){
 const hueRules=['equal','step','complement','analogous','split','triad','square','tetrad','custom','golden','spiral','contrast','hexagon','pentagram'];
 let out='<defs><marker id="relationArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#325670aa"/></marker></defs>';
 const hslLightness=s.rule==='mono'&&s.space==='hsl',lightValue=c=>hslLightness?rgbToHsl(lchRgb(c),c.h).l:c.L,lightName=hslLightness?'HSL L':'OKLab L';
 const label=(x,y,t)=>`<text x="${x}" y="${y}" text-anchor="middle" class="relation-label">${t}</text>`;
 if(s.view==='wheel'&&hueRules.includes(s.rule)){
  for(const {p,i} of positions)out+=`<line x1="250" y1="250" x2="${p[0]}" y2="${p[1]}" stroke="#31516b44" stroke-dasharray="3 4"/>`;
  const hs=palette.map(p=>s.space==='hsl'?rgbToHsl(lchRgb(p.requested),p.requested.h).h:p.requested.h);
  const closed=palette.length>2&&['equal','triad','square','tetrad','hexagon','pentagram'].includes(s.rule),edgeCount=closed?palette.length:palette.length-1;const edges=palette.length<=8?Array.from({length:edgeCount},(_,i)=>i):[Math.min(selected,edgeCount-1)];
  for(const i of edges){let d=((hs[(i+1)%hs.length]-hs[i]+540)%360)-180;if(Math.abs(d)<.1)continue;const rr=71+(i%2)*15,a=hs[i]*r,b=(hs[i]+d)*r,x1=250+Math.sin(a)*rr,y1=250-Math.cos(a)*rr,x2=250+Math.sin(b)*rr,y2=250-Math.cos(b)*rr,mid=(hs[i]+d/2)*r;out+=`<path d="M ${x1} ${y1} A ${rr} ${rr} 0 0 ${d>0?1:0} ${x2} ${y2}" stroke="#2c4d67aa" stroke-width="1.2" fill="none" marker-end="url(#relationArrow)"/>`;out+=label(250+Math.sin(mid)*(rr+12),250-Math.cos(mid)*(rr+12),Math.abs(d).toFixed(s.rule==='golden'?2:1).replace(/\.0$/,'')+'°')}
  out+='<circle cx="250" cy="250" r="2.5" fill="#335167"/>';
 }
 if(['mono','chroma','spiral','contrast'].includes(s.rule))for(const {q,i} of positions){const c=palette[i].requested;let t=s.rule==='chroma'?'C '+c.C.toFixed(3):s.rule==='contrast'?contrast(palette[i].rgb,lchRgb(parseColor(s.contrastBase))).toFixed(2)+':1':lightName+' '+Math.round(lightValue(c)*100)+'%';out+=label(q[0],q[1]+30,t)}
 if(['blend','distance'].includes(s.rule))for(let i=0;i<positions.length-1;i++){const a=positions[i].q,b=positions[i+1].q;out+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#2c4d6788" stroke-width="1.4" marker-end="url(#relationArrow)"/>`;if(palette.length<=8||i===selected)out+=label((a[0]+b[0])/2,(a[1]+b[1])/2-10,'Δ '+delta(palette[i].requested,palette[i+1].requested).toFixed(3))}
 if(s.rule==='distinct'){let min=Infinity,pair=[0,1];for(let i=0;i<palette.length;i++)for(let j=i+1;j<palette.length;j++){const d=delta(palette[i].mapped,palette[j].mapped);if(d<min){min=d;pair=[i,j]}}const a=positions[pair[0]].q,b=positions[pair[1]].q;out+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#a64152" stroke-width="2" stroke-dasharray="4 4"/>`;out+=label((a[0]+b[0])/2,(a[1]+b[1])/2-9,'min Δ '+min.toFixed(3))}
 if(s.view==='wheel'&&['mono','spiral'].includes(s.rule)){out+='<line x1="475" y1="85" x2="475" y2="385" stroke="#536e8266"/>';for(let i=0;i<palette.length;i++){const y=385-lightValue(palette[i].requested)*300;out+=`<circle cx="475" cy="${y}" r="5" fill="${palette[i].hex}" stroke="#536e82"/>`;if(palette.length<=8)out+=label(461,y+4,String(i+1))}out+=label(475,70,lightName)}
 const captions={mono:phrase`色轮重合位置 / 右侧为 ${lightName} 明度轴`,chroma:s.space==='hsl'?tr('OKLCH 同色相彩度阶 · 当前为 HSL 投影'):tr('同一射线上的彩度阶梯'),spiral:tr('色相圆周运动 + 右侧 OKLab 明度变化'),blend:tr('Oklab 两端连线 / 标签为目标步长'),distance:tr('Oklab 目标距离 / 映射后可改变'),distinct:tr('虚线连接当前最接近的一对'),contrast:tr('色点旁为参照背景对比度'),golden:phrase`${palette.length} 个节点 / ${palette.length-1} 次步进 · 每步 137.51° · 不闭合`,pentagram:tr('5 个节点 / 5 条边 · 每步 144°'),hexagon:tr('6 个节点 / 6 条边 · 每步 60°')};
 if(s.view!=='xy')out+=`<text x="250" y="498" text-anchor="middle" class="relation-caption">${Object.keys(s.locks||{}).length&&['golden','pentagram','hexagon'].includes(s.rule)?tr('含独立固定色 · 连线与角度显示实际位置'):captions[s.rule]||(s.view==='three'?tr('编号连线为目标路径 · 拖空白旋转'):tr('弧线为相邻编号的较小色相夹角'))}</text>`;
 return out;
}

let stripKey='';
export function renderSpectrum(canvas,s,current){if(!spectral.length)return;const key=String(Math.round(current.L*100));if(key===stripKey)return;stripKey=key;const ctx=canvas.getContext('2d');canvas.width=800;canvas.height=26;for(let x=0;x<800;x++){const c=wavelengthColor(380+Math.round(x/799*400),Math.max(.15,current.L));ctx.fillStyle=rgbHex(lchRgb(c));ctx.fillRect(x,0,1,26)}}
// Continuous triangle surface / fixed-lightness slice picking.
export function pickThree(point,s,tolerance=15){return pickThreeSurface(point,s,tolerance)}
