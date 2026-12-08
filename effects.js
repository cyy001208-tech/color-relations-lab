import {t as tr} from './locale.js';
import {clamp,decode,encode,rawLinear,mapGamut} from './color.js?v=13';
// Deliberately non-calibrated optical demonstration. No material coefficients
// or emission spectrum can be inferred from a selected RGB color.
function prepareMaterial(s){const alpha=s.lightAngle*Math.PI/180,beta=s.incidence*Math.PI/180;return {material:s.material,ambient:s.ambient/100,power:s.sourcePower/100,excitation:s.excitation/100,lightX:s.lightX,lightY:s.lightY,incidenceCos:Math.max(Math.cos(beta),0),retroReturn:Math.exp(-((alpha/(5*Math.PI/180))**2)),specularHighlight:Math.max(Math.cos(2*beta-alpha),0)**40}}
function preparedRadiance(linear,light,u,v,special){const spot=.3+.7*Math.exp(-((u-light.lightX)**2+(v-light.lightY)**2)/.15),incident=light.power*spot*light.incidenceCos,base=linear.map(x=>x*(light.ambient+.3*incident));if(!special)return base;
 if(light.material==='retro'){const returned=incident*light.retroReturn;return base.map((x,i)=>x+linear[i]*6*returned)}
 if(light.material==='fluorescent'){const excitation=light.excitation*spot;return base.map((x,i)=>x+linear[i]*2.4*excitation)}
 if(light.material==='specular'){const high=incident*light.specularHighlight;return base.map(x=>x+1.6*high)}
 return base;
}
export function materialRadiance(rgb,s,u=.5,v=.5,special=true){return preparedRadiance(rgb.map(decode),prepareMaterial(s),u,v,special)}
export function compress(rgb){const m=Math.max(...rgb);return rgb.map(v=>clamp(encode(v/(1+m))))}
// Both output paths start from this same linear Display P3 scene color.
// Wider targets (including Rec.2020) are deliberately mapped to P3 here.
export function sceneLinear(p){return rawLinear(mapGamut(p.mapped,'p3'),'p3').map(v=>clamp(v))}
export function sdrSceneColor(p3){
 // D65 linear P3 -> linear sRGB. The difference form preserves neutral RGB exactly.
 const [r,g,b]=p3,rgb=[r+.2249401762805598*(r-g),g+.04205695470968816*(g-r),b+.019637554590334432*(b-r)+.07863604555063199*(b-g)],m=Math.max(0,...rgb),scaled=rgb.map(v=>v/(1+m));
 // Compress luminance uniformly, then bring negative channels to the boundary
 // by desaturating toward a neutral of the same linear sRGB luminance.
 const Y=scaled[0]*.21263900587151036+scaled[1]*.715168678767756+scaled[2]*.07219231536073371,min=Math.min(...scaled),saturation=min<0?clamp(Y/(Y-min)):1;
 return scaled.map(v=>clamp(encode(Y+(v-Y)*saturation)));
}
export function renderEffect(canvas,s,palette){const ctx=canvas.getContext('2d'),w=960,h=260;canvas.width=w;canvas.height=h;ctx.fillStyle='#101923';ctx.fillRect(0,0,w,h);const left=100,right=20,top=29,gap=7,cw=(w-left-right-gap*(palette.length-1))/palette.length;
 ctx.font='15px sans-serif';ctx.fillStyle='#bbc9d5';ctx.textAlign='left';ctx.fillText(s.materialEnabled?tr('普通样片'):tr('普通参考'),12,top+42,left-21);ctx.fillText(!s.materialEnabled?tr('当前曝光'):{retro:tr('逆反射'),fluorescent:tr('荧光状态'),reflective:tr('漫反射'),specular:tr('镜面反射')}[s.material],12,top+145,left-21);
 const material=s.materialEnabled,rows=[top,top+105],linearPalette=palette.map(sceneLinear),light=material?prepareMaterial(s):null;
 for(let row=0;row<2;row++)for(let i=0;i<palette.length;i++){const x=left+i*(cw+gap),y=rows[row],ww=Math.max(1,Math.floor(cw)),hh=86,linear=linearPalette[i];
  if(material){const im=ctx.createImageData(ww,hh);for(let py=0;py<hh;py++)for(let px=0;px<ww;px++){const u=(x+px-left)/(w-left-right),v=(py/hh)*.7+.15,rgb=sdrSceneColor(preparedRadiance(linear,light,u,v,!!row).map(v=>v*s.hdrGain)),k=(py*ww+px)*4;for(let c=0;c<3;c++)im.data[k+c]=Math.round(rgb[c]*255);im.data[k+3]=255}ctx.putImageData(im,x,y)}
  else{const gain=row?s.hdrGain:1,rgb=sdrSceneColor(linear.map(v=>v*gain)).map(v=>Math.round(v*255));ctx.fillStyle=`rgb(${rgb.join(',')})`;/* Match putImageData's integer destination, without fractional-edge antialiasing. */ctx.fillRect(Math.trunc(x),y,ww,hh)}
  ctx.fillStyle='#d5e1eb';ctx.font='12px monospace';ctx.fillText(String(i+1).padStart(2,'0'),x+3,row===0?19:top+100)}
 if(material){const x=left+s.lightX*(w-left-right);ctx.strokeStyle='#ecf2cb';ctx.fillStyle='#ecf2cb';ctx.beginPath();ctx.arc(x,246,4,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(x-12,246);ctx.lineTo(x+12,246);ctx.stroke();ctx.font='12px sans-serif';ctx.fillText(tr('拖动光点 / 调整照射位置'),Math.min(x+20,w-194),250)}
}
export class HDRRenderer{
 constructor(canvas){this.canvas=canvas;this.ready=false;this.message='SDR 压缩示意 · 可调整增益观察相对变化';}
 async enable(){if(!navigator.gpu)throw Error('当前浏览器未提供 WebGPU，继续显示 SDR 压缩示意');const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('GPU 不可用，继续显示 SDR 压缩示意');this.device=await adapter.requestDevice();const context=this.canvas.getContext('webgpu');if(!context)throw Error('无法创建增强画布');this.device.pushErrorScope('validation');context.configure({device:this.device,format:'rgba16float',colorSpace:'display-p3',alphaMode:'opaque',toneMapping:{mode:'extended'}});const validationError=await this.device.popErrorScope();if(validationError)throw Error(validationError.message);if(context.getConfiguration?.().toneMapping?.mode!=='extended')throw Error('浏览器未确认增强映射，继续显示 SDR 压缩示意');this.context=context;this.device.addEventListener('uncapturederror',event=>{this.ready=false;this.message='增强渲染发生错误，已切回 SDR 示意';event.preventDefault();this.onLost?.()});
 const shader=this.device.createShaderModule({code:`struct Colors { values: array<vec4f,16>, count: vec4f, light: vec4f, geometry: vec4f }; @group(0) @binding(0) var<uniform> colors:Colors;
 @vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f { var p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3)); return vec4f(p[i],0,1); }
 fn toEncoded(v:vec3f)->vec3f { return select(1.055*pow(max(v,vec3f(0)),vec3f(1.0/2.4))-vec3f(0.055),12.92*v,v<=vec3f(0.0031308)); } @fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f { let x=p.x/colors.count.y; let gain=select(1.0,colors.count.z,p.y>=colors.count.w*0.5); if(x<0.13){return vec4f(toEncoded(vec3f(gain)),1);} let index=min(u32((x-0.13)/0.87*colors.count.x),u32(colors.count.x)-1u); let base=colors.values[index].rgb; var radiance=base*gain;
 if(colors.light.w>0.5){let uv=vec2f((x-0.13)/0.87,0.15+0.7*fract(p.y/(colors.count.w*0.5)));let dd=uv-colors.geometry.zw;let spot=0.3+0.7*exp(-dot(dd,dd)/0.15);let incident=colors.light.y*spot*max(cos(colors.geometry.y),0.0);radiance=base*(colors.light.x+0.3*incident);if(p.y>=colors.count.w*0.5){if(colors.light.w<1.5){radiance+=base*2.4*colors.light.z*spot;}else if(colors.light.w<2.5){let a=colors.geometry.x/0.08726646;radiance+=base*6.0*incident*exp(-a*a);}else if(colors.light.w>3.5){radiance+=vec3f(1.6*incident*pow(max(cos(2.0*colors.geometry.y-colors.geometry.x),0.0),40.0));}}radiance*=colors.count.z;}return vec4f(toEncoded(radiance),1); }`});
 this.pipeline=await this.device.createRenderPipelineAsync({layout:'auto',vertex:{module:shader,entryPoint:'vs'},fragment:{module:shader,entryPoint:'fs',targets:[{format:'rgba16float'}]},primitive:{topology:'triangle-list'}});this.buffer=this.device.createBuffer({size:19*16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});this.bind=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.buffer}}]});this.ready=true;this.message=matchMedia('(dynamic-range: high)').matches?'增强画布已启用 · 屏幕报告 HDR，实际峰值未测量':'增强画布已启用 · 屏幕未报告 HDR，可能仍按 SDR 显示';this.device.lost.then(()=>{this.ready=false;this.message='GPU 连接已断开，当前为 SDR 示意';this.onLost?.()});return this.message;
 }
 draw(palette,s){if(!this.ready)return;const data=new Float32Array(76);palette.forEach((p,i)=>data.set([...sceneLinear(p),1],i*4));data.set([palette.length,this.canvas.width,s.hdrGain,this.canvas.height],64);data.set([s.ambient/100,s.sourcePower/100,s.excitation/100,s.materialEnabled?({fluorescent:1,retro:2,reflective:3,specular:4}[s.material]):0],68);data.set([s.lightAngle*Math.PI/180,s.incidence*Math.PI/180,s.lightX,s.lightY],72);this.device.queue.writeBuffer(this.buffer,0,data);const encoder=this.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:this.context.getCurrentTexture().createView(),clearValue:[0,0,0,1],loadOp:'clear',storeOp:'store'}]});pass.setPipeline(this.pipeline);pass.setBindGroup(0,this.bind);pass.draw(3);pass.end();this.device.queue.submit([encoder.finish()]);}
}
