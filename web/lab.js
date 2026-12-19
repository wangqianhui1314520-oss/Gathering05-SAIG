'use strict';
const $=id=>document.getElementById(id), txt=(id,s)=>$(id).textContent=s, on=(id,fn)=>$(id).onclick=fn;
const paths={
 layout:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 history:'M3 11a9 9 0 1 1 2.2 7M3 5v6h6M12 7v5l3 2',
 settings:'M3 6h3m4 0h11M3 18h11m4 0h3M3 12h8m4 0h6M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M15 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 images:'M3 7v12q0 2 2 2h12M7 3h14v14H7zM7 14l4-4 4 4 2-2 4 4M16 7h.1',
 upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
 download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
 camera:'M3 5h12v14H3zM15 10l6-4v12l-6-4',
 draw:'M3 3h5v5H3zM16 4h5v5h-5zM11 16h5v5h-5zM8 5l8 1M6 8l6 8M18 9l-4 7',
 snap:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
 report:'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4',
 trend:'M3 17l7-7 4 4 7-8m-6 0h6v6',
 people:'M3 20v-2q0-4 6-4t6 4v2m6 0v-2q0-3-4-4M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0m3-3a3 3 0 0 1 0 6',
 check:'M20 12v8H4V4h11M9 11l3 3 9-10',
 chart:'M3 3v18h18M7 15l4-7 4 5 6-9',
 stack:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 play:'M6 4l14 8-14 8z',stop:'M5 5h14v14H5z', x:'M6 6l12 12M6 18L18 6',
 back:'M15 5l-7 7 7 7',forward:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
 trash:'M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7'
};
function icon(key){
 return `<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${['play','stop'].includes(key)?'currentColor':'none'}" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
}
document.querySelectorAll('i[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const esc=s=>String(s??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19);
const pad=n=>String(n).padStart(2,'0'), clamp=n=>Math.max(0,Math.min(1,n));
const st=$('scene'),g=st.getContext('2d'),parentOrigin='http://127.0.0.1:19000';
const walkTimes=[0,.667,1.4,2.067,2.733,3.467,4.133,4.8,5.467,6.2,6.867,7.533,8.267,8.933,9.6,10.333,11,11.667,12.4,13.067,13.733,14.467,15.133,15.8,16.467,17.2,17.867,18.533,19.267,19.933];
const preferenceKey='sentinel:05:desk:v1', cameras={A:'东门',B:'西门',C:'广场',D:'路口'};
const defaults=()=>({
 interval:10,camera:'A',roi:[[.06,.65],[.94,.65],[.94,.98],[.06,.98]],exclude:[[.54,.45],[.91,.45],[.91,.92],[.54,.92]],
 rise:2,window:40,minimum:3,radius:.85,begin:'09:00',end:'18:00',dwell:20,
 whitelist:false,timeMute:false,independent:false,precise:false,model:'m',density:false
});
let info,params,frames=[],at=0,kind='',annotated=true,preview=false,run=null,drawing='',points=[],image=null,loading=null;
let stamp0=local(new Date()),lastTimer,modeNote='',pendingFiles=null;
const current=()=>frames[at], isLocked=()=>!!(drawing||run);
function toast(msg){
 txt('toast',msg);$('toast').hidden=false;clearTimeout(lastTimer);
 lastTimer=setTimeout(()=>$('toast').hidden=true,4300);
}
async function api(path,data,signal){
 const opts=data?{method:'POST',headers:{'X-Sentinel':'1'},body:data instanceof Blob?data:JSON.stringify(data),signal}:{signal};
 const resp=await fetch('/api/'+path,opts),r=await resp.json();
 if(!resp.ok)throw Error(r.error||'本地服务请求失败');
 return r;
}
function config(){
 return {...params,stamp:stamp0,...(kind==='walk'?{times:walkTimes,interval:1}:{})};
}
function preferences(){
 const cfg=defaults();
 try{
  const saved=JSON.parse(localStorage.getItem(preferenceKey)||'{}');
  for(const k of Object.keys(cfg))if(typeof saved[k]===typeof cfg[k])cfg[k]=saved[k];
 }catch{}
 if(!info.models.some(m=>m.id===cfg.model))cfg.model=info.defaultModel;
 return cfg;
}
function save(){
 try{localStorage.setItem(preferenceKey,JSON.stringify(params))}
 catch{toast('设置仅在本次打开时有效')}
}
function relative(i){
 return kind==='walk'?walkTimes[i]:Math.round(i*params.interval*1000)/1000;
}
function timeAt(i){
 if(params.independent)return '#'+pad(i+1);
 const ms=Math.round(relative(i)*1000),s=Math.floor(ms/1000),m=Math.floor(s/60);
 return (m>=60?pad(Math.floor(m/60))+':':'')+pad(m%60)+':'+pad(s%60)+(ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'');
}
function captured(i){
 if(params.independent&&i>0)return '';
 const d=new Date(new Date(stamp0).getTime()+relative(i)*1000);
 return local(d).replace('T',' ')+(d.getMilliseconds()?'.'+String(d.getMilliseconds()).padStart(3,'0'):'');
}
function tag(r){
 if(!r)return '待分析';
 if(r.signals.muted)return '时段免提示';
 if(params.independent)return '独立图片';
 return [r.signals.rise?'人数突增':'',r.signals.stay?'持续围聚':''].filter(Boolean).join(' · ')||'未触发';
}
function updateConfig(cfg){
 params=cfg;
 $('model').value=cfg.model;
 save();
 for(const f of frames)f.r=null;
 preview=false;
 modeNote='设置已更新，请重新分析';
 render();
}
function clearImage(){
 loading=null;image=null;g.clearRect(0,0,st.width,st.height);
}
function replaceFrames(list,source){
 clearImage();
 for(const f of frames)if(f.file)URL.revokeObjectURL(f.url);
 frames=list;kind=source;at=0;preview=false;modeNote='';annotated=true;
 $('source').value=kind;
 $('source').querySelector('[value="local"]').disabled=!frames[0]?.file;
 if(kind!=='local')stamp0=local(new Date());
 const cached=window.samples?.[source];
 // 预分析只和同一组图片、同一套参数绑定，导入图片不会使用预计算结果。
 if(cached?.length===list.length&&JSON.stringify(params)===JSON.stringify(defaults())){
  preview=true;
  frames.forEach((f,i)=>f.r=cached[i]);
  at=Math.max(0,frames.findIndex(f=>f.r.alarm));
 }
 $('film').innerHTML=frames.map((f,i)=>`<button aria-label="查看第 ${i+1} 张" title="${esc(f.name)}" data-i="${i}"><img loading="lazy" alt="" src="${esc(f.url)}"><small>${pad(i+1)}</small></button>`).join('');
 $('film').scrollLeft=0;
 $('segments').scrollTop=0;
 render();
}
function sample(source){
 if(isLocked()||source==='local')return;
 const names=source==='walk'?walkTimes.map((_,i)=>'walk-'+i+'.jpg'):info.demo;
 replaceFrames(names.map(name=>({name,url:(source==='walk'?'/':'/demo/')+name})),source);
}
function upload(files){
 if(!info||isLocked()||!files.length)return;
 if(files.length>120||files.some(f=>!(f instanceof Blob)||!/\.(jpe?g|webp|png)$/i.test(f.name)||f.size>20*1024**2)||files.reduce((s,f)=>s+f.size,0)>300*1024**2){
  toast('请导入 1–120 张 JPG、PNG 或静态 WebP；每张 ≤20 MB，合计 ≤300 MB。');return;
 }
 stamp0=local(new Date());
 const list=files.slice().sort((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true}));
 replaceFrames(list.map(file=>({file,name:file.name,url:URL.createObjectURL(file)})),'local');
 toast('已按文件名排序，请核对首张时间、间隔与监测区域。');
 openPrefs();
}
function select(i){
 if(drawing||i<0||i>=frames.length||!Number.isInteger(i))return;
 at=i;
 render();
}
function ensureImage(){
 const f=current();
 if(!f)return;
 if(image&&image.frame===f){paint();return}
 if(loading===f)return;
 clearImage();loading=f;
 const pic=new Image();
 pic.onload=()=>{
  if(loading!==f||current()!==f)return;
  loading=null;image={frame:f,pic};paint();buttons();
 };
 pic.onerror=()=>{
  if(loading!==f)return;
  loading=null;toast('图片读取失败：'+f.name);
 };
 pic.src=f.url;
}
function outline(poly,stroke,fill,closed=true){
 if(!poly.length)return;
 const {width:w,height:h}=st,scale=Math.max(w,h)/1280;
 g.save();g.beginPath();for(const [x,y] of poly)g.lineTo(x*w,y*h);
 if(closed)g.closePath();
 g.strokeStyle=stroke;g.lineWidth=2.7*scale;g.setLineDash([11*scale,7*scale]);g.fillStyle=fill;g.fill();g.stroke();
 for(const [x,y] of poly){g.fillStyle=stroke;g.fillRect(x*w-4*scale,y*h-4*scale,8*scale,8*scale)}
 g.restore();
}
// Outline the footprint of each group, not a rectangle around everyone in the ROI.
function groupFootprints(boxes,w,h){
 const groups=new Map();
 for(const {group,box:[x,y,r,d]} of boxes){
  if(!(group>0))continue;
  if(!groups.has(group))groups.set(group,[]);
  const cx=(x+r)*w/2,cy=d*h,pad=Math.max(w*.007,Math.min(w*.028,(d-y)*h*.17));
  for(let i=0;i<12;i++){
   const angle=Math.PI*i/6;
   groups.get(group).push([cx+Math.cos(angle)*pad,cy+Math.sin(angle)*pad*.65])
  }
 }
 function chain(points){
  const hull=[];
  for(const p of points){
   while(hull.length>=2){
    const a=hull[hull.length-2],b=hull[hull.length-1];
    if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
    hull.pop()
   }
   hull.push(p)
  }
  return hull.slice(0,-1)
 }
 g.save();g.fillStyle='#ffb35440';g.strokeStyle='#ffb354';g.lineWidth=Math.max(2,w/380);
 for(const pts of groups.values()){
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const hull=chain(pts).concat(chain(pts.reverse()));
  g.beginPath();for(const [x,y] of hull)g.lineTo(x,y);
  g.closePath();g.fill();g.stroke()
 }
 g.restore()
}
function paintBoxes(boxes,w,h){
 const scale=w/Math.max(1,st.clientWidth);
 const font=Math.round(Math.max(12,w/64,Math.min(w*.038,scale*10)));
 const ht=font*1.35,padding=font*.28,stroke=Math.max(2,w/490);
 groupFootprints(boxes,w,h);
 const chips=[];
 g.save();g.font='bold '+font+'px Microsoft YaHei';g.textBaseline='middle';
 for(const b of boxes){
  let [x,y,r,d]=b.box;x*=w;y*=h;r*=w;d*=h;
  const color=
   b.group>0?'#ffb354':b.label==='排除'?'#b899ff':b.label==='区外'?'#c1cddb':'#53efc5';
  g.lineWidth=b.hot?stroke*1.3:stroke;
  g.strokeStyle=color;g.strokeRect(x,y,r-x,d-y);
  {
   g.beginPath();g.arc((x+r)/2,d,stroke*1.9,0,2*Math.PI);
   g.fillStyle=color;g.fill();g.lineWidth=stroke*.52;g.strokeStyle='#091524';g.stroke()
  }
  // Prefer a short label over overwriting a neighbouring label on crowded frames.
  if(boxes.length>55||(boxes.length>22&&!(b.group>0)))continue;
  const label=b.label==='区域内'?'区内':b.label;
  for(const tag of [label+' '+Math.round(100*b.score)+'%',label]){
   const len=g.measureText(tag).width+2*padding;
   const left=Math.max(0,Math.min(w-len,(x+r-len)/2)),top=Math.max(0,y-ht);
   if(chips.some(c=>left<c.left+c.len&&left+len>c.left&&Math.abs(c.top-top)<ht))continue;
   chips.push({left,top,len,color,tag});break
  }
 }
 for(const {left,top,len,color,tag} of chips){
  g.fillStyle=color;g.fillRect(left,top,len,ht);g.fillStyle='#10202b';g.fillText(tag,left+padding,top+ht*.54)
 }
 g.restore()
}


function paint(){
 if(!image||image.frame!==current())return;
 const im=image.pic,ratio=Math.min(1920/im.naturalWidth,1280/im.naturalHeight,Math.max(1,1024/im.naturalWidth));
 st.width=Math.max(1,Math.round(im.naturalWidth*ratio));st.height=Math.max(1,Math.round(im.naturalHeight*ratio));
 const w=st.width,h=st.height;
 g.drawImage(im,0,0,w,h);
 if(!annotated&&!drawing)return;
 if(drawing!=='roi')outline(params.roi,'#58f1d8','#00ffd615');
 if(params.whitelist&&drawing!=='exclude')outline(params.exclude,'#c1adff','#7248dd4a');
 if(drawing)outline(points,'#ffde82','#ffbd5f2a',false);
 else if(current().r)paintBoxes(current().r.boxes,w,h);
}
function setRule(key,active,state,why,ratio){
 const row=$(key+'Rule');
 row.classList.toggle('active',active);
 txt(key+'State',state);txt(key+'Why',why);
 row.querySelector('.track div').style.width=clamp(ratio)*100+'%';
}
function explain(r){
 const m=r?.metrics,s=r?.signals;
 txt('all',m?.全图人数??'–');txt('inside',m?.区内有效??'–');txt('group',m?.聚集人数??'–');
 txt('verdict',tag(r));
 $('verdict').className='badge'+(!r||s.muted||params.independent?'':r.alarm?' warn':' ok');
 $('flag').hidden=!r?.alarm||!!drawing||!annotated;
 txt('flag',tag(r));
 const extra=[];
 if(m&&params.whitelist)extra.push(`排除区扣除 ${m.排除} 人`);
 if(r?.density!=null)extra.push(`DM-Count 全图估算 ${r.density} 人，仅供参考`);
 if(r&&params.precise)extra.push(r.precise?'已切片精检':'未切片（模型或尺寸不适用）');
 txt('extra',extra.join(' · '));$('extra').hidden=!extra.length;
 if(!r){
  setRule('rise',false,'待分析',`近 ${params.window} 秒内，区内人数较最低值增加至少 ${params.rise} 人。`,0);
  setRule('stay',false,'待分析',`至少 ${params.minimum} 人成组，在同一位置持续 ${params.dwell} 秒并观测到至少 3 次。`,0);
 }else if(s.muted||params.independent){
  setRule('rise',false,'未启用',s.muted?'当前处于免提示时段，不累计人数变化。':'独立图片模式下，不比较不同图片的人数。',0);
  setRule('stay',false,'未启用',`本张形成 ${s.groups} 个近邻组，不累计持续时间。`,0);
 }else{
  const n=m.窗口增长,d=m.持续秒;
  setRule('rise',s.rise,(s.rise?'已触发':'未触发')+` · +${n} 人`,
   `近 ${params.window} 秒内最低 ${s.baseline} 人，当前 ${m.区内有效} 人，${s.rise?'达到':'未达到'} +${params.rise} 人阈值。`,n/params.rise);
  let why;
  if(!s.groups)why=`未形成 ${params.minimum} 人近邻组，需在同一位置稳定 ${params.dwell} 秒。`;
  else if(s.stay)why=`共 ${s.groups} 组，至少一组在同一位置稳定 ${params.dwell} 秒以上，已观测至少 3 次。`;
  else if(params.interval>20&&kind!=='walk')why='采样间隔超过 20 秒，持续计时已重置。';
  else if(d>=params.dwell)why='已达到时长，但还需至少 3 次稳定观测。';
  else why=`共 ${s.groups} 个近邻组，最大 ${m.最密一组} 人。最长稳定 ${d} 秒，需满 ${params.dwell} 秒且观测至少 3 次。`;
  setRule('stay',s.stay,(s.stay?'已触发':'未触发')+` · ${d} / ${params.dwell} 秒`,why,d/params.dwell);
 }
}
function film(){
 const strip=$('film');
 Array.from(strip.children).forEach((b,i)=>{
  b.classList.toggle('current',at===i);b.classList.toggle('alert',!!frames[i].r?.alarm);
  b.setAttribute('aria-pressed',at===i?'true':'false');
 });
 const b=strip.children[at];
 if(!b)return;
 const pos=b.getBoundingClientRect(),box=strip.getBoundingClientRect();
 if(pos.right>box.right)strip.scrollLeft+=pos.right-box.right+18;
 if(pos.left<box.left)strip.scrollLeft-=box.left-pos.left+18;
}
function segments(done){
 const clips=[];
 let count=0;
 frames.forEach(({r},i)=>{
  if(!r?.alarm)return;
  count++;
  const last=clips[clips.length-1];
  if(last&&last.end===i-1&&last.type===tag(r))last.end=i;
  else clips.push({start:i,end:i,type:tag(r)});
 });
 txt('totalClips',clips.length);
 txt('summary',done?`${count} / ${done} 张提示`:'');
 const panel=$('segments');
 if(!clips.length){
  panel.innerHTML=`<p class="empty">${!done?'分析后将在这里列出触发提示的画面。':params.independent?'独立图片模式不生成提示片段。':'已分析的画面均未触发提示。'}</p>`;return;
 }
 const old=panel.scrollTop;
 panel.innerHTML=clips.map(({start,end,type})=>{
  const active=at>=start&&at<=end;
  const range=timeAt(start)+(start===end?'':' – '+timeAt(end));
  return `<button class="${active?'current':''}" data-i="${start}"><img loading="lazy" src="${esc(frames[start].url)}" alt=""><span><strong>${esc(type)}</strong><small>${range} · ${end-start+1} 张</small></span><span class="spacer"></span>${icon('forward')}</button>`;
 }).join('');
 panel.scrollTop=old;
 const el=panel.querySelector('.current');
 if(el){
  const p=el.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
  if(p.top<bounds.top)panel.scrollTop+=p.top-bounds.top;
  if(p.bottom>bounds.bottom)panel.scrollTop+=p.bottom-bounds.bottom;
 }
}
let plotXs=[];
function chart(){
 const graph=$('graph'),w=graph.clientWidth,h=graph.clientHeight;
 const done=frames.filter(f=>f.r);
 $('hover').hidden=true;
 txt('plotTitle',params.independent?'逐图人数':'人数趋势');
 if(!done.length||!w){
  plotXs=[];graph.textContent=frames.length?'开始分析后，可点击曲线定位画面':'导入图片或切换示例以开始';return;
 }
 const left=30,right=kind==='walk'?38:29,top=15,bottom=h-25;
 const n=frames.length;
 const x=i=>n===1?w/2:left+(w-left-right)*(params.independent?i/(n-1):relative(i)/relative(n-1));
 plotXs=frames.map((_,i)=>x(i));
 const max=Math.max(1,...done.map(f=>f.r.value)),step=Math.max(1,Math.ceil(max/4)),cap=step*Math.min(4,Math.max(2,Math.ceil(max/step)));
 const y=v=>bottom-(bottom-top)*v/cap;
 let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="区内及聚集人数，区内最高 ${max} 人"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#10ac9c" stop-opacity=".18"/><stop offset="1" stop-color="#10ac9c" stop-opacity=".01"/></linearGradient></defs>`;
 function label(xx,yy,v,active=false){
  return `<text x="${xx}" y="${yy}" font-size="11" font-family="Mono, monospace" fill="${active?'#007c71':'#788696'}" text-anchor="middle">${v}</text>`;
 }
 for(let v=0;v<=cap;v+=step){
  svg+=`<path d="M${left} ${y(v)}H${w-right}" stroke="#dfe6eb" stroke-dasharray="4,4"/>`+label(12,y(v)+4,v);
 }
 const every=Math.max(1,Math.ceil(n/Math.max(2,Math.floor((w-40)/(kind==='walk'?86:60)))));
 let lastX=-200;
 for(let i=0;i<n;i++){
  if(i!==n-1&&(i%every||x(n-1)-x(i)<(kind==='walk'?79:54)))continue;
  if(x(i)-lastX<45)continue;
  svg+=label(x(i),h-5,timeAt(i),i===at);lastX=x(i);
 }
 if(params.independent){
  const bw=Math.min(16,(w-left-right)/n*.36);
  done.forEach(({r},i)=>{
   svg+=`<rect x="${x(i)-bw}" y="${y(r.value)}" width="${bw}" height="${bottom-y(r.value)}" fill="#0a9c8e"/><rect x="${x(i)}" y="${y(r.metrics.聚集人数)}" width="${bw}" height="${bottom-y(r.metrics.聚集人数)}" fill="#8873d7"/>`;
  });
 }else{
  for(const [key,color] of [['区内有效','#009687'],['聚集人数','#8873d7']]){
   const path=done.map(({r},i)=>(i?'L':'M')+x(i)+' '+y(r.metrics[key])).join(' ');
   if(key==='区内有效')svg+=`<path d="${path} V${bottom} H${x(0)} Z" fill="url(#area)"/>`;
   svg+=`<path d="${path}" stroke="${color}" stroke-width="2.4" fill="none" stroke-linejoin="round"/>`;
   done.forEach(({r},i)=>{
    if(i!==at&&n>38)return;
    svg+=`<circle cx="${x(i)}" cy="${y(r.metrics[key])}" r="${i===at?4.8:n>12?2.1:3.2}" fill="${i===at?color:'#fff'}" stroke="${i===at?'white':color}" stroke-width="2"/>`;
   });
  }
 }
 svg+=`<path d="M${x(at)} 5 V${bottom}" stroke="#088c82" stroke-width="1.3" stroke-dasharray="4 4" opacity=".7"/>`;
 if(current()?.r&&!params.independent){
  const xx=x(at),yy=y(current().r.value);
  svg+=`<circle cx="${xx}" cy="${yy}" r="9" fill="#009687" opacity=".18"/>`;
 }
 graph.innerHTML=svg+'</svg>';
}
function plotIndex(e){
 const xx=e.clientX-$('graph').getBoundingClientRect().left;
 return plotXs.reduce((best,p,i)=>Math.abs(xx-p)<Math.abs(xx-plotXs[best])?i:best,0);
}
$('plot').onpointermove=e=>{
 if(!plotXs.length||drawing)return;
 const i=plotIndex(e),r=frames[i].r,b=$('hover');
 b.textContent=timeAt(i)+(r?` · 区内 ${r.value} · 聚集 ${r.metrics.聚集人数}`:' · 待分析');
 b.hidden=false;
 b.style.left=Math.max(0,Math.min($('plot').clientWidth-b.offsetWidth,plotXs[i]-b.offsetWidth/2))+'px';
};
$('plot').onpointerleave=()=>$('hover').hidden=true;
on('plot',e=>{if(plotXs.length)select(plotIndex(e))});
for(const id of ['film','segments'])$(id).onclick=e=>{
 const b=e.target.closest('button[data-i]');if(b)select(+b.dataset.i);
};
new ResizeObserver(()=>{if(info)chart()}).observe($('plot'));
function buttons(){
 const f=current(),ready=!!image&&image.frame===f,result=!!f?.r;
 for(const id of ['source','model','settings','import','clear','regions'])$(id).disabled=!info||isLocked();
 $('clear').disabled||=!f;
 $('regions').disabled||=!ready;
 $('snap').disabled=!ready||!!drawing;
 $('review').disabled=$('send').disabled=!ready||!result||isLocked();
 $('csv').disabled=isLocked()||!frames.some(f=>f.r);
 $('run').disabled=!f||!!drawing;
 $('prev').disabled=!at;
 $('next').disabled=at>=frames.length-1;
 $('prev').hidden=$('next').hidden=!!drawing||frames.length<2;
 $('original').disabled=$('marked').disabled=!!drawing||!f;
 $('original').classList.toggle('selected',!annotated);
 $('marked').classList.toggle('selected',annotated);
 $('run').classList.toggle('busy',!!run);
 const label=run?'停止分析':frames.some(f=>f.r)?'重新分析':'开始分析';
 $('run').innerHTML=`<i>${icon(run?'stop':'play')}</i>${label}`;
}
function render(){
 const f=current(),r=f?.r,done=frames.filter(f=>f.r).length;
 txt('sceneName',kind==='walk'?'涩谷路口':kind==='demo'?'广场通行':f?cameras[params.camera]+' · '+params.camera:'画面预览');
 txt('frameNo',f?pad(at+1)+' / '+pad(frames.length):'');
 txt('time',!f?'':kind==='local'?(captured(at)||timeAt(at)):timeAt(at)+' / '+timeAt(frames.length-1));
 $('time').hidden=!f||!!drawing;$('drop').hidden=!!f;
 $('credit').hidden=kind!=='walk';
 $('exKey').hidden=!params.whitelist;
 $('drawbar').hidden=!drawing;
 st.style.cursor=drawing?'crosshair':'default';
 txt('speed',r?(preview?'预分析 · ':'')+r.ms+' ms':run?'分析中…':'待分析');
 const detail=params.independent?'独立图片':kind==='walk'?'原始时间轴':'每 '+params.interval+' 秒一张';
 txt('progress',run?`正在分析 ${done} / ${frames.length} 张`:modeNote||(!f?'未载入图片':(preview?'本地预分析':done?'已分析 '+done+' 张':'待分析')+' · '+detail+(kind==='local'?' · '+f.name:'')));
 ensureImage();buttons();explain(r);film();chart();segments(done);
}
async function analyze(){
 if(run){run.abort();return}
 if(!frames.length||drawing)return;
 const active=new AbortController(),signal=active.signal;
 run=active;
 preview=false;modeNote='';annotated=true;
 for(const f of frames)f.r=null;
 at=0;render();
 try{
  const session=await api('new',config(),signal);
  for(const [i,f] of frames.entries()){
   signal.throwIfAborted();
   const raw=f.file||await (await fetch(f.url,{signal})).blob();
   f.r=await api(`frame/${session.id}/${i}`,raw,signal);
   at=i;render();
  }
  const total=frames.reduce((n,f)=>n+f.r.ms,0);
  at=Math.max(0,frames.findIndex(f=>f.r.alarm));
  modeNote=`已分析 ${frames.length} 张 · 推理及处理共 ${(total/1000).toFixed(1)} 秒 · ${current().r.model}`;
 }catch(err){
  const done=frames.filter(f=>f.r).length;
  modeNote=signal.aborted?'已停止 · 保留 '+done+' 张结果':'第 '+(done+1)+' 张：'+err.message;
  if(!signal.aborted)toast(modeNote);
 }finally{
  run=null;render();
 }
}

const configForm=$('config'),fields=configForm.elements;
let pending;
function syncFields(){
 fields.interval.disabled=kind==='walk'||fields.independent.checked;
 fields.begin.disabled=fields.end.disabled=!fields.timeMute.checked;
 fields.precise.disabled=pending.model==='pp';
 txt('intervalHint',fields.independent.checked?'将清空跨图时序，仅统计各张图片。':kind==='walk'?'30 张真实样片采用原始时间轴，跨度 19.933 秒。':'连续图片按文件名自然排序，请使用同机位、同尺寸的静态图片。');
}
function fillForm(cfg,date){
 pending=structuredClone(cfg);
 for(const el of configForm.querySelectorAll('[name]')){
  if(el.type==='checkbox')el.checked=cfg[el.name];
  else el.value=el.name==='stamp'?date:cfg[el.name];
 }
 if(kind==='walk')fields.interval.value='';
 syncFields();
}
function openPrefs(){
 if(isLocked()||!info)return;
 fillForm(params,stamp0);$('prefs').showModal();
}
configForm.onchange=syncFields;
configForm.onsubmit=e=>{
 e.preventDefault();
 for(const el of configForm.querySelectorAll('[name]')){
  if(el.disabled||el.name==='stamp')continue;
  pending[el.name]=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value;
 }
 const d=local(new Date(fields.stamp.value)),changed=d!==stamp0||JSON.stringify(params)!==JSON.stringify(pending);
 stamp0=d;$('prefs').close();
 if(changed)updateConfig(pending);
};
on('reset',()=>fillForm({...defaults(),model:info.defaultModel},stamp0));
on('settings',openPrefs);
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
on('regions',()=>$('zones').showModal());
function drawTip(){
 txt('drawtip',(drawing==='roi'?'监测区':'排除区')+' · 已选 '+points.length+' 个顶点，至少 3 个');
 $('finish').disabled=points.length<3;$('undo').disabled=!points.length;
 paint();
}
for(const type of ['roi','exclude'])on(type,()=>{
 $('zones').close();drawing=type;points=[];annotated=true;render();drawTip();
});
on('restoreArea',()=>{
 $('zones').close();const {roi,exclude}=defaults();
 updateConfig({...params,roi,exclude,whitelist:false});
});
on('scene',e=>{
 if(!drawing||points.length>=32)return;
 const rect=st.getBoundingClientRect();
 points.push([clamp((e.clientX-rect.left)/rect.width),clamp((e.clientY-rect.top)/rect.height)]);drawTip();
});
on('undo',()=>{points.pop();drawTip()});
on('cancelDraw',()=>{drawing='';points=[];render()});
on('finish',()=>{
 const area=points.reduce((sum,[x,y],i)=>{
  const [xx,yy]=points[(i+1)%points.length];return sum+x*yy-y*xx;
 },0);
 if(Math.abs(area)<.0002){txt('drawtip','区域过小或顶点交叉，请重选');return}
 const updated={...params,[drawing]:points,whitelist:drawing==='exclude'||params.whitelist};
 drawing='';points=[];updateConfig(updated);
});
on('full',async()=>{
 const view=$('viewer');
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(view.classList.contains('expanded')){view.classList.remove('expanded');return}
 try{await view.requestFullscreen()}catch{view.classList.add('expanded')}
});
function download(href,name){
 const link=document.createElement('a');link.href=href;link.download=name;document.body.append(link);link.click();link.remove();
}
on('snap',()=>download(st.toDataURL('image/jpeg',.94),'研判-'+pad(at+1)+(annotated?'-标注':'-原图')+'.jpg'));
function originName(i){
 return (kind==='walk'?'涩谷真实样片':kind==='demo'?'合成示例':'本地图片')+' / '+frames[i].name;
}
on('csv',()=>{
 const rows=[['序号','图片','点位','采集时间（示例为模拟）','偏移秒','模型','切片精检','全图人数','区内人数','聚集人数','窗口增长','最大组','稳定秒','排除','辅助估算','提示','依据','处理毫秒','结果来源']];
 frames.forEach((f,i)=>{
  const r=f.r;if(!r)return;
  const m=r.metrics;
  rows.push([i+1,originName(i),params.camera,captured(i),params.independent?'':r.t,r.model,r.precise?'是':'否',
   m.全图人数,m.区内有效,m.聚集人数,m.窗口增长,m.最密一组,m.持续秒,m.排除,r.density??'',tag(r),r.detail,r.ms,preview?'本地预分析':'本次分析']);
 });
 const quote=v=>'"'+String(v).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 const data=rows.map(row=>row.map(quote).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}));
 download(url,'05-人数研判.csv');setTimeout(()=>URL.revokeObjectURL(url),3000);
});
function eventData(){
 const r=current().r;
 const note=originName(at)+' · '+timeAt(at)+' · '+r.model+' · '+r.detail;
 return {type:'sentinel-event',module:'05',camera:params.camera,title:info.title+(r.alarm?' · 候选':' · 人工提请'),
  note,captured:captured(at),image:st.toDataURL('image/jpeg',.89)};
}
let auditData;
on('review',()=>{
 auditData=eventData();$('decision').reset();txt('saveStatus','');
 $('snapshot').src=auditData.image;txt('evidence',auditData.note);
 $('audit').showModal();
});
$('decision').onsubmit=async e=>{
 e.preventDefault();
 if($('confirm').disabled)return;
 $('confirm').disabled=true;
 const values=Object.fromEntries(new FormData(e.currentTarget));
 try{
  await api('record',{...auditData,label:auditData.note,...values});
  $('audit').close();toast('已保存至本机复核记录');
 }catch(err){txt('saveStatus',err.message)}
 finally{$('confirm').disabled=false}
};
on('archive',async()=>{
 txt('rows','正在读取…');$('records').showModal();
 try{
  const rows=await api('log');
  $('rows').innerHTML=rows.map(row=>`<details><summary>${esc(row.result)} · ${esc(row.camera)} · ${esc(row.ts.replace('T',' '))}</summary>
    <p>${esc(row.captured)} · ${esc(row.label)}</p><img loading="lazy" src="/api/photo/${Number(row.id)}" alt="复核时保存的图片"><p>${esc(row.note||'无备注')}</p></details>`).join('')||'<p class="empty">暂无复核记录。选择画面并完成「人工复核」后，记录会保存在本机。</p>';
 }catch(err){txt('rows',err.message)}
});
$('send').hidden=window===parent;
on('send',()=>{parent.postMessage(eventData(),parentOrigin);toast('已送综合看板')});
window.addEventListener('message',e=>{
 if(e.source!==parent||e.origin!==parentOrigin||e.data?.type!=='sentinel-files'||!Array.isArray(e.data.files)||isLocked()||document.querySelector('dialog[open]'))return;
 if(info)upload(e.data.files);else pendingFiles=e.data.files;
});
on('workspace',()=>window.scrollTo(0,0));
on('prev',()=>select(at-1));on('next',()=>select(at+1));
on('original',()=>{annotated=false;render()});on('marked',()=>{annotated=true;render()});
on('import',()=>$('files').click());
$('files').onchange=e=>{upload([...e.target.files]);e.target.value=''};
on('clear',()=>replaceFrames([],''));
$('source').onchange=e=>sample(e.target.value);
$('model').onchange=e=>updateConfig({...params,model:e.target.value});
on('run',analyze);
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.altKey||e.metaKey||e.ctrlKey)return;
 if(e.key==='Escape'){
  if(drawing)$('cancelDraw').click();else $('viewer').classList.remove('expanded');
 }
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(at+(e.key==='ArrowLeft'?-1:1))}
});
const mayDrop=()=>info&&!isLocked()&&!document.querySelector('dialog[open]');
window.addEventListener('dragover',e=>{
 e.preventDefault();if(mayDrop())$('drop').hidden=false;
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=!!frames.length});
window.addEventListener('drop',e=>{
 e.preventDefault();$('drop').hidden=!!frames.length;
 if(mayDrop())upload([...e.dataTransfer.files]);
});
async function init(){
 buttons();
 try{
  info=await api('info');
  params=preferences();
  const modes={m:'均衡',s:'快速',pp:'密集对照'};
  $('model').innerHTML=info.models.map(({id,name})=>`<option value="${esc(id)}">${modes[id]} · ${esc(name.split(' · ')[0])}</option>`).join('');
  $('model').value=params.model;
  txt('status','本地运行');$('status').className='ok';
  sample(location.hash==='#walk'?'walk':'demo');
  if(pendingFiles){upload(pendingFiles);pendingFiles=null}
 }catch(err){txt('status','初始化失败');$('status').className='';toast(err.message);txt('progress',err.message)}
}
init();
