// Oklab transforms derived from Björn Ottosson's public-domain reference.
// Matrices use D65. The simple chroma-reduction mapper is our explicit policy,
// not a claim to reproduce a browser's CSS gamut-mapping implementation.
export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
export const wrap=v=>((v%360)+360)%360;
const rad=Math.PI/180;
export const decode=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
export const encode=v=>v<=.0031308?12.92*v:1.055*Math.max(v,0)**(1/2.4)-.055;
export const mul=(m,v)=>m.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
const SRGB_XYZ=[[.4123907993,.3575843394,.1804807884],[.2126390059,.7151686788,.0721923154],[.0193308187,.1191947798,.9505321522]];
const XYZ_SRGB=[[3.2409699419,-1.5373831776,-.4986107603],[-.9692436363,1.8759675015,.0415550574],[.0556300797,-.2039769589,1.0569715142]];
const XYZ_P3=[[2.4934969119,-.9313836179,-.4027107845],[-.8294889696,1.7626640603,.0236246858],[.0358458302,-.0761723893,.956884524]];
const P3_XYZ=[[.4865709486,.2656676932,.1982172852],[.2289745641,.6917385218,.0792869141],[0,.0451133819,1.0439443689]];
const XYZ_2020=[[1.716651188,-.3556707838,-.2533662814],[-.6666843518,1.6164812366,.0157685458],[.0176398574,-.0427706133,.9421031212]];
export function lchToLab({L,C,h}){return [L,C*Math.cos(h*rad),C*Math.sin(h*rad)]}
export function labToLinear([L,a,b]){const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]}
export function linearToLab([r,g,b]){const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]}
export function labToLch([L,a,b],lastHue=0){const C=Math.hypot(a,b);return {L:clamp(L),C:C<.000004?0:C,h:C<.000004?wrap(lastHue):wrap(Math.atan2(b,a)/rad)}}
export const rgbToLch=(rgb,lastHue=0)=>labToLch(linearToLab(rgb.map(decode)),lastHue);
export const rawLinear=(c,g='srgb')=>{const rgb=labToLinear(lchToLab(c));return g==='srgb'?rgb:mul(g==='p3'?XYZ_P3:XYZ_2020,mul(SRGB_XYZ,rgb))};
export const inGamut=rgb=>rgb.every(v=>Number.isFinite(v)&&v>=-1e-7&&v<=1+1e-7);
export function mapGamut(c,g='srgb'){const input={L:clamp(c.L),C:Math.max(0,c.C),h:wrap(c.h)};if(inGamut(rawLinear(input,g)))return {...input};if(input.L<=1e-8||input.L>=1-1e-8)return {...input,C:0};let low=0,high=Math.min(input.C,.5);while(high<input.C&&inGamut(rawLinear({...input,C:high},g))){low=high;high=Math.min(input.C,high*2)}for(let i=0;i<25;i++){const mid=(low+high)/2;if(inGamut(rawLinear({...input,C:mid},g)))low=mid;else high=mid}return {...input,C:low}}
export const rgbHex=rgb=>'#'+rgb.map(x=>Math.round(clamp(x)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
export const lchRgb=c=>rawLinear(mapGamut(c)).map(v=>clamp(encode(v)));
export function hslToRgb({h,s,l}){h=wrap(h);const a=s*Math.min(l,1-l);return [0,8,4].map(n=>{const k=(n+h/30)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1))})}
export function rgbToHsl(rgb,lastHue=0){const max=Math.max(...rgb),min=Math.min(...rgb),d=max-min,l=(max+min)/2;if(d<1e-8)return {h:wrap(lastHue),s:0,l};let h=max===rgb[0]?(rgb[1]-rgb[2])/d+(rgb[1]<rgb[2]?6:0):max===rgb[1]?(rgb[2]-rgb[0])/d+2:(rgb[0]-rgb[1])/d+4;return {h:wrap(h*60),s:d/(1-Math.abs(2*l-1)),l}}
export const toCmyk=rgb=>{const k=1-Math.max(...rgb);return k>1-1e-10?[0,0,0,1]:[...rgb.map(x=>(1-x-k)/(1-k)),k]};
export const fromCmyk=([c,m,y,k])=>[c,m,y].map(v=>(1-v)*(1-k));
export function limitInk(values,limit=3){const [c,m,y,k]=values,sum=c+m+y,budget=Math.max(0,limit-k),scale=sum>budget?budget/sum:1;return [c*scale,m*scale,y*scale,k]}
export const pq=nits=>{const m1=2610/16384,m2=2523/32,c1=3424/4096,c2=2413/128,c3=2392/128,p=(clamp(nits,0,10000)/10000)**m1;return ((c1+c2*p)/(1+c3*p))**m2};
export const contrast=(a,b)=>{const lum=rgb=>rgb.map(decode).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
export const delta=(a,b)=>Math.hypot(...lchToLab(a).map((x,i)=>x-lchToLab(b)[i]));
export const formatLch=c=>`oklch(${(c.L*100).toFixed(2)}% ${c.C.toFixed(4)} ${c.h.toFixed(2)})`;
export function parseColor(value,lastHue=0){
 const t=value.trim();let m;
 if((m=t.match(/^#?([\da-f]{6}|[\da-f]{3})$/i))){let s=m[1];if(s.length===3)s=s.split('').map(x=>x+x).join('');return rgbToLch([0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255),lastHue)}
 const number='[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
 const tokens=(body)=>body.trim().split(/\s*,\s*|\s+/).filter(Boolean);
 const num=s=>{if(!new RegExp(`^${number}%?$`).test(s))throw Error('请输入完整的数值');const v=parseFloat(s);if(!Number.isFinite(v))throw Error('数值过大或无效');return v};
 if((m=t.match(/^(rgb|hsl|oklch|cmyk)\(([^)]+)\)$/i))){const type=m[1].toLowerCase(),a=tokens(m[2]);if(a.length!==(type==='cmyk'?4:3))throw Error('色彩分量数量不正确');let v=a.map(num);
  if(type==='rgb'){v=v.map((x,i)=>a[i].endsWith('%')?x/100:x/255);if(v.some(x=>x<0||x>1))throw Error('RGB 通道需要在 0–255 或 0–100% 之间');return rgbToLch(v,lastHue)}
  if(type==='hsl'){if(a[0].endsWith('%'))throw Error('色相使用角度，不使用百分比');if(!a[1].endsWith('%')||!a[2].endsWith('%'))throw Error('HSL 饱和度和明度请使用百分比');if(v[1]<0||v[1]>100||v[2]<0||v[2]>100)throw Error('百分比应在 0–100 之间');return rgbToLch(hslToRgb({h:v[0],s:v[1]/100,l:v[2]/100}),wrap(v[0]))}
  if(type==='oklch'){const L=a[0].endsWith('%')?v[0]/100:v[0],C=a[1].endsWith('%')?v[1]*.004:v[1];if(L<0||L>1||C<0||a[2].endsWith('%'))throw Error('OKLCH 需要 L 0–1（或 %）、非负 C、h 角度');const color={L,C,h:wrap(v[2])};if(!['srgb','p3','rec2020'].every(g=>rawLinear(color,g).every(Number.isFinite)))throw Error('彩度过大，超出可计算范围');return color}
  v=v.map((x,i)=>a[i].endsWith('%')?x/100:x);if(v.some(x=>x<0||x>1))throw Error('CMYK 使用 0–1 或 0–100%');return rgbToLch(fromCmyk(v),lastHue)
 }
 if((m=t.match(/^color\(display-p3\s+([^)]*)\)$/i))){const a=tokens(m[1]);if(a.length!==3)throw Error('Display P3 需要三个分量');const v=a.map((x,i)=>num(x)/(a[i].endsWith('%')?100:1));if(v.some(x=>x<0||x>1))throw Error('P3 分量使用 0–1');return labToLch(linearToLab(mul(XYZ_SRGB,mul(P3_XYZ,v.map(decode)))) ,lastHue)}
 throw Error('支持 #RRGGBB、rgb()、hsl()、oklch()、cmyk() 和 color(display-p3 …)');
}
export const RULES={
 equal:{name:'等分色环',count:true,angle:false,description:'按 360° ÷ 色数分配色相；明度、彩度固定时形成模型中的圆环。'},
 step:{name:'固定角度间隔',count:true,angle:true,description:'每次沿选定方向移动同样角度。最后一色不一定与基准闭合。'},
 complement:{name:'互补色',fixed:2,description:'在所选色彩空间中相隔 180°。色相互补不等于文字对比度合格。'},
 analogous:{name:'邻近色',count:true,angle:true,description:'从基准向两侧交替延伸，每侧按设定间隔排列。'},
 split:{name:'分裂互补色',fixed:3,angle:true,description:'基准色，加上互补色两侧各偏移指定角度的两色。'},
 triad:{name:'三分色',fixed:3,description:'相对基准色旋转 0°、120°、240°。'},
 square:{name:'四分色',fixed:4,description:'相对基准色旋转 0°、90°、180°、270°。'},
 tetrad:{name:'矩形四色',fixed:4,angle:true,description:'两组互补对：0°、设定角度、180°、180°＋设定角度。'},
 mono:{name:'同色相明度阶',count:true,description:'保留基准色，在指定明度范围补充阶梯；再按目标色域调整彩度。'},
 custom:{name:'自定义角度',description:'输入相对基准的角度列表，例如 0, 30, 150, 210。始终包含 0。'}
};
export function parseAngles(text){const a=text.trim().split(/[，,;；\s]+/).filter(Boolean);if(!a.length||a.length>16||a.some(x=>!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(x)||Math.abs(Number(x))>3600))throw Error('输入 1–16 个角度，范围 −3600 到 3600');const v=a.map(Number);if(!v.some(x=>wrap(x)===0))v.unshift(0);if(v.length>16)throw Error('包含基准 0° 后最多 16 色');return [0,...v.filter(x=>wrap(x)!==0)]}
export function offsets(s){const n=RULES[s.rule].fixed||s.count,a=s.angle,d=s.direction;switch(s.rule){case'equal':return Array.from({length:n},(_,i)=>i*360/n*d);case'step':return Array.from({length:n},(_,i)=>i*a*d);case'pentagram':return[0,144,288,72,216].map(x=>x*d);case'hexagon':return[0,60,120,180,240,300].map(x=>x*d);case'complement':return[0,180];case'analogous':return Array.from({length:n},(_,i)=>i===0?0:(i%2?-1:1)*Math.ceil(i/2)*a*d);case'split':return[0,(180-a)*d,(180+a)*d];case'triad':return[0,120*d,240*d];case'square':return[0,90*d,180*d,270*d];case'tetrad':return[0,a*d,180*d,(180+a)*d];case'custom':return parseAngles(s.custom).map(x=>x*d);case'mono':case'chroma':case'blend':case'distance':return Array(n).fill(0);case'golden':return Array.from({length:n},(_,i)=>i*(180*(3-Math.sqrt(5)))*d);case'spiral':return Array.from({length:n},(_,i)=>i*a*d);case'distinct':case'contrast':return Array.from({length:n},(_,i)=>i*360/n*d);default:throw Error('未知生成方式')}}
export const targetGamut=media=>media==='p3'?'p3':media==='hdr'?'rec2020':'srgb';
export function mediaColor(requested,s,recipe=null){
 const gamut=targetGamut(s.media);let mapped=mapGamut(requested,gamut),native=rawLinear(mapped,gamut).map(clamp01),cmyk=null,inkLimited=false;
 if(s.media==='cmyk'){const rgb=native.map(encode),raw=recipe||toCmyk(rgb);cmyk=limitInk(raw,s.inkLimit/100);inkLimited=raw.reduce((a,b)=>a+b,0)>s.inkLimit/100+1e-8;mapped=rgbToLch(fromCmyk(cmyk),requested.h);native=rawLinear(mapped,'srgb').map(clamp01)}
 const preview=mapGamut(mapped,'srgb'),rgb=rawLinear(preview).map(v=>Math.round(clamp(encode(v))*255)/255),hex=rgbHex(rgb),actual=rgbToLch(rgb,mapped.h),p3=rawLinear(mapGamut(mapped,'p3'),'p3').map(v=>clamp(encode(v)));
 const hdr=s.media==='hdr'?native.map(x=>Math.round(pq(x*s.peakNits)*1023)):null;
 return {requested:{...requested},mapped,actual,rgb,hex,p3,native,cmyk,hdr,inkLimited,mappedFlag:delta(requested,mapped)>.00001,previewMapped:delta(mapped,preview)>.00001,luminance:s.media==='hdr'?native.reduce((sum,x,i)=>sum+x*[.2627,.6780,.0593][i],0)*s.peakNits:null};
}
function clamp01(x){return clamp(x)}
export function generate(s){if(RULES[s.rule].oklab)s={...s,space:'oklch'};const off=offsets(s),hsl=rgbToHsl(lchRgb(s.base),s.hslHue??s.base.h);let targets=off.map((o,i)=>s.space==='hsl'?rgbToLch(hslToRgb({...hsl,h:wrap(hsl.h+o)}),wrap(hsl.h+o)):{...s.base,h:wrap(s.base.h+o)});targets[0]={...s.base};
 if(s.rule==='mono'){const lo=s.monoMin/100,hi=s.monoMax/100,L=s.space==='hsl'?hsl.l:s.base.L,steps=[];for(let i=0;i<off.length-1;i++){const v=off.length===2?(Math.abs(L-lo)>Math.abs(L-hi)?lo:hi):lo+(hi-lo)*i/(off.length-2);steps.push(v)}// Avoid duplicating an exact base stop; keep other stops inside the selected range.
  for(let i=0;i<steps.length;i++)if(Math.abs(steps[i]-L)<1e-5){const candidates=[lo+(hi-lo)*(i+.5)/steps.length,lo+(hi-lo)*(i+.25)/steps.length];steps[i]=candidates.find(v=>Math.abs(v-L)>1e-5)||steps[i]}
  targets=[{...s.base},...steps.sort((a,b)=>a-b).map(v=>s.space==='hsl'?rgbToLch(hslToRgb({...hsl,l:v}),hsl.h):{...s.base,L:v})]
 }
 targets=advancedTargets(s,targets);
 if(s.gamut==='common'&&s.space==='oklch'&&!RULES[s.rule].oklab){const unlocked=targets.filter((_,i)=>!s.locks[i]);const C=unlocked.length?Math.min(...unlocked.map(c=>mapGamut(c,targetGamut(s.media)).C)):s.base.C;targets=targets.map(c=>({...c,C:Math.min(c.C,C)}))}
 return targets.map((c,i)=>{const source=s.locks[i]||c;return {...mediaColor(source,s,s.recipes?.[i]||null),index:i,offset:off[i],locked:!!s.locks[i],structuralTarget:c}})
}
export const DEFAULTS={base:{L:.85,C:.19,h:118},hslHue:80,space:'oklch',rule:'equal',count:6,angle:30,direction:1,custom:'0, 30, 150, 210',monoMin:18,monoMax:92,gamut:'individual',locks:{},media:'srgb',peakNits:1000,inkLimit:300,material:'fluorescent',lighting:'daylight',guide:true,previewBg:'light',previewLayout:'equal',previewGap:8,previewText:'看见一种关系。'};
export const lchToXyz=c=>mul(SRGB_XYZ,labToLinear(lchToLab(c)));
export const xyzToLinear=xyz=>mul(XYZ_SRGB,xyz);
export function xyzToLch(xyz,lastHue=0){return labToLch(linearToLab(xyzToLinear(xyz)),lastHue)}
export function lchToXy(c){const v=lchToXyz(c),sum=v.reduce((a,b)=>a+b,0);return sum<1e-8?[.3127,.329]:[v[0]/sum,v[1]/sum]}
export function xyToLch(x,y,L=.7){if(y<=1e-6||x<0||y<0||x+y>1)throw Error('无效 xy 坐标');const raw=linearToLab(xyzToLinear([x/y,1,(1-x-y)/y]));const ratio=L/raw[0];return labToLch(raw.map(v=>v*ratio))}
export function nativeToLch(rgb,g='srgb'){const linear=rgb.map(g==='rec2020'?v=>Math.sign(v)*Math.abs(v)**2.4:decode);if(g==='srgb')return rgbToLch(rgb);const xyz=g==='p3'?mul(P3_XYZ,linear):mul([[.6369580483,.1446169036,.1688809752],[.262700212,.6779980715,.0593017165],[0,.028072693,1.0609850577]],linear);return xyzToLch(xyz)}
export function cmykRecipe(text){const m=text.trim().match(/^cmyk\(([^)]+)\)$/i);if(!m)return null;return m[1].trim().split(/\s*,\s*|\s+/).map(x=>parseFloat(x)/(x.endsWith('%')?100:1))}


Object.assign(RULES,{
 pentagram:{name:'正五角星 · 144°',fixed:5,description:'固定 5 个节点，每步旋转 144°，闭合后形成正五角星。它不是 137.51° 黄金角序列。'},
 hexagon:{name:'正六边形 · 60°',fixed:6,description:'固定 6 个节点，按 60° 间隔闭合，包含末点回到起点的一条边。'},
 golden:{name:'黄金角序列',count:true,description:'每次转动 137.507764°；形成不闭合的角度序列，不保证色差均匀。'},
 chroma:{name:'同色相彩度阶',count:true,description:'固定明度与色相，从低彩度到高彩度补充阶梯。保留基准色。',oklab:true},
 spiral:{name:'色相 × 明度螺旋',count:true,angle:true,description:'每步同时旋转色相和改变明度；在三维空间中显示螺旋轨迹。',oklab:true},
 blend:{name:'两色之间的路径',count:true,description:'在 Oklab 中连接基准与终点，按相同步长插值。色域映射可能改变实际步长。',oklab:true},
 distance:{name:'固定 Oklab 步长',count:true,description:'沿指定的 a/b 方向与明度斜率走同样距离；碰到明度边界后不再严格等距。',oklab:true},
 distinct:{name:'尽量分散颜色',count:true,description:'在有限候选中，按目标媒介映射后的 Oklab 距离逐次选最远色；CMYK 包含配方与限墨。是贪心近似，不是全局最优或色觉障碍认证。',oklab:true},
 contrast:{name:'文字对比度约束',count:true,description:'等分色相，再寻找接近目标且达到背景对比度的明度。基准保留原值，结果逐色检查。',oklab:true}
});
function advancedTargets(s,targets){const n=targets.length,b=s.base,lo=(s.chromaMin??.02),hi=(s.chromaMax??.25),d=s.direction;
 if(s.rule==='chroma')return [b,...Array.from({length:n-1},(_,i)=>({...b,C:n===2?hi:lo+(hi-lo)*i/(n-2)}))];
 if(s.rule==='spiral')return targets.map((c,i)=>({...c,L:clamp(b.L+i*(s.lightStep??-8)/100)}));
 if(s.rule==='blend'){const a=lchToLab(b),z=lchToLab(parseColor(s.endpoint??'#725BFF'));return Array.from({length:n},(_,i)=>labToLch(a.map((v,k)=>v+(z[k]-v)*i/(n-1)),b.h))}
 if(s.rule==='distance'){const a=lchToLab(b),ang=(s.pathAngle??b.h)*Math.PI/180,slope=(s.pathSlope??0)/100,v=[slope,Math.cos(ang),Math.sin(ang)],norm=Math.hypot(...v),step=s.distanceStep??.04;return Array.from({length:n},(_,i)=>labToLch(a.map((x,k)=>x+v[k]/norm*step*i*d),b.h))}
 if(s.rule==='distinct'){
  const candidates=[];for(let L of [.35,.55,.75,.9])for(let C of [.09,.2])for(let h=0;h<360;h+=15){const c=mapGamut({L,C,h:wrap(h+b.h)},targetGamut(s.media));candidates.push({c,mapped:mediaColor(c,s).mapped})}
  // Compare one consistent layer: target-medium output after gamut/ink mapping.
  // This is not an estimate of HDR exposure or of measured display appearance.
  const output=(c,i)=>mediaColor(c,s,s.recipes?.[i]||null).mapped;
  const chosen=[output(s.locks[0]||b,0),...Object.entries(s.locks).filter(([i])=>+i>0&&+i<n).map(([i,c])=>output(c,+i))],out=[b];
  for(let i=1;i<n;i++){if(s.locks[i]){out.push(s.locks[i]);continue}let best=null,bestMapped=null,bestScore=-1;for(const candidate of candidates){const mapped=s.recipes?.[i]?output(candidate.c,i):candidate.mapped,score=Math.min(...chosen.map(x=>delta(mapped,x)));if(score>bestScore){best=candidate.c;bestMapped=mapped;bestScore=score}}chosen.push(bestMapped);out.push({...best})}return out;
 }
 if(s.rule==='contrast'){const bg=lchRgb(parseColor(s.contrastBase??'#FFFFFF')),ratio=s.minContrast??4.5;return targets.map((c,i)=>{if(i===0)return c;const output=t=>mediaColor(t,s,s.recipes?.[i]||null);if(contrast(output(c).rgb,bg)>=ratio)return c;let best=null,score=Infinity,fallback=c,maxRatio=0;for(let j=0;j<=200;j++){const t=mapGamut({...c,L:j/200},targetGamut(s.media)),cr=contrast(output(t).rgb,bg),dd=delta(c,t);if(cr>maxRatio){maxRatio=cr;fallback=t}if(cr>=ratio&&dd<score){best=t;score=dd}}return best||fallback})}
 return targets;
}
