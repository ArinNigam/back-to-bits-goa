// Run with caffeinate -dimsu node tests/audio_check.mjs [--offline | --live | --full]
// tests/lib.mjs launches Chrome with --autoplay-policy=no-user-gesture-required.
import assert from 'node:assert/strict';
import { BASE, launch, openGame } from './lib.mjs';

const args = process.argv.slice(2);
const { browser, page, logs } = await launch({ width: 960, height: 540 });
// Keep this test page on one revision while other plugins are being authored.
await page.routeWebSocket(/.*/, () => {});
try {
  if (!args.includes('--live') && !args.includes('--full')) await offline();
  if (!args.includes('--offline')) await live(args.includes('--full'));
  const errors = logs.filter(line => /pageerror|\[events\]|\[plugin\] audio|audio\//i.test(line));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

async function offline() {
  await page.goto(BASE + 'tools/audio_preview.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('output')?.value.startsWith('Ready'));
  const result = await page.evaluate(async () => {
    const { Bank } = await import('/src/plugins/audio/bank.ts');
    const { shots, takes, beds, emitters } = await import('/src/plugins/audio/catalog.ts');
    const bank = new Bank();
    await bank.ready;
    const rows = [], failures = [];
    const bands = [
      [/^bird_chirp$/, 2000, 8000], [/^thunder$/, 30, 400], [/^whistle$/, 2100, 3000],
      [/^bell$/, 1000, 2600], [/^rain_/, 1400, 6200], [/^step_grass$/, 90, 1000],
      [/^step_asphalt$/, 400, 2900], [/^step_/, 60, 2800], [/^koel$/, 420, 1150],
      [/^(crow|bark|frog)$/, 300, 2250], [/^(parakeet|sizzle|shuttle|chain|swish)$/, 1250, 6500],
      [/^(plane|truck_pass|engine_pass|ship|thud|land|bounce|kick)$/, 50, 1350],
      [/^(ui_|discover|phone_|tick|boundary|pickup|coin)/, 130, 3400],
      [/^(applause|clap|goal|cheer|tap|flush|splash|pour|wings|clippers|blender|horn|bus_horn|jump)$/, 125, 3650],
      [/^(book|paper|page|switch|chair|chalk|plates|ttball|eat|hoop|clang|door_)/, 160, 4900],
    ];
    // Hann-window power spectrum over the entire clip, with 50% overlap.
    const n = 2048, re = new Float64Array(n), im = new Float64Array(n), energy = new Float64Array(n/2);
    const window = Float64Array.from({length:n}, (_,i) => .5-.5*Math.cos(2*Math.PI*i/n));
    function spectrum(a, rate) {
      energy.fill(0);
      for (let offset = -n/2; offset < a.length; offset += n/2) {
        im.fill(0);
        for (let i=0, j=0; i<n; i++) {
          re[j] = (a[offset+i] ?? 0) * window[i];
          let k=n/2;
          while (k && (j&k)) { j ^= k; k >>= 1; }
          j ^= k;
        }
        for (let size=2; size<=n; size*=2) {
          const arc = -Math.PI*2/size, c=Math.cos(arc), s=Math.sin(arc);
          for (let base=0; base<n; base+=size) {
            let r=1, u=0;
            for (let i=base; i<base+size/2; i++) {
              const j=i+size/2, x=r*re[j]-u*im[j], y=u*re[j]+r*im[j];
              re[j]=re[i]-x; im[j]=im[i]-y; re[i]+=x; im[i]+=y;
              const next=r*c-u*s; u=u*c+r*s; r=next;
            }
          }
        }
        for (let i=1;i<n/2;i++) energy[i]+=re[i]**2+im[i]**2;
      }
      let sum=0, weighted=0, squared=0;
      for (let i=1;i<n/2;i++) {
        const hz=i*rate/n;
        sum+=energy[i];weighted+=energy[i]*hz;squared+=energy[i]*hz*hz;
      }
      const centroid=weighted/sum;
      function fraction(lo,hi){
        let power=0;
        for(let i=1;i<n/2;i++) if(i*rate/n>=lo && i*rate/n<=hi) power+=energy[i];
        return power/sum;
      }
      return {centroid, spread:Math.sqrt(squared/sum-centroid**2), fraction};
    }
    const check=(ok,what)=>{if(!ok)failures.push(what)};
    let renders=0;
    for(const [name,seconds] of Object.entries(shots)){
      let minHz=Infinity,maxHz=0,peak=0,dc=0,minRms=1;
      const band=bands.find(([pattern])=>pattern.test(name));
      check(band,'no frequency band for '+name);
      for(let take=0;take<takes(name);take++){
        const buffer=bank.get(name,take);
        const ctx=new OfflineAudioContext(1,buffer.length,buffer.sampleRate);
        const source=new AudioBufferSourceNode(ctx,{buffer});
        source.connect(ctx.destination);source.start();
        const render=await ctx.startRendering(), data=render.getChannelData(0);
        renders++;
        let sum=0,sq=0,p=0,first=-1,last=-1;
        for(let i=0;i<data.length;i++){
          const v=data[i];
          sum+=v;sq+=v*v;p=Math.max(p,Math.abs(v));
          if(Math.abs(v)>.004){if(first<0)first=i;last=i}
        }
        const rms=Math.sqrt(sq/data.length),bias=Math.abs(sum/data.length);
        const active=(last-first)/render.sampleRate;
        const {centroid,spread,fraction}=spectrum(data,render.sampleRate);
        const id=name+' #'+take;
        check(p>.03 && p<.98 && rms>.004,id+' level '+p+' '+rms);
        check(bias<.001,id+' DC '+bias);
        check(Math.abs(render.duration-seconds)<.001 && active>seconds*.23 && active<=seconds,id+' duration '+active);
        if(band)check(centroid>=band[1] && centroid<=band[2],id+' centroid '+centroid);
        if(name==='bell')check(fraction(1030,1300)>.45 && fraction(2650,3250)>.03,id+' partials');
        if(name==='whistle')check(fraction(2000,3000)>.9,id+' narrow band');
        if(name==='thunder')check(fraction(0,400)>.83,id+' rumble');
        if(name==='bird_chirp')check(fraction(2000,8000)>.65,id+' chirp');
        if(name.startsWith('rain_'))check(spread>1200,id+' bandwidth '+spread);
        minHz=Math.min(minHz,centroid);maxHz=Math.max(maxHz,centroid);
        peak=Math.max(peak,p);dc=Math.max(dc,bias);minRms=Math.min(rms,minRms);
      }
      rows.push({name,takes:takes(name),seconds,peak:+peak.toFixed(3),minRms:+minRms.toFixed(4),
        dcPPM:Math.round(dc*1e6),minHz:Math.round(minHz),maxHz:Math.round(maxHz)});
    }
    const row=name=>rows.find(x=>x.name===name);
    check(row('step_grass').maxHz < row('step_asphalt').minHz,'grass must be duller than asphalt');
    for(const [key,d] of [...Object.entries(beds).map(([n,d])=>['bed/'+n,d]),...Object.entries(emitters).map(([n,d])=>['loop/'+n,d])]){
      const b=bank.get(key),a=b.getChannelData(0);
      check(Math.abs(b.duration-d)<.001 && a.some(x=>Math.abs(x)>.01) && a.every(x=>Math.abs(x)<.98),key+' loop');
    }
    return {rows,failures,bytes:bank.bytes,renders,loops:Object.keys(beds).length+Object.keys(emitters).length};
  });
  const {rows,failures,...summary}=result;
  console.table(rows);
  console.log('Offline',JSON.stringify(summary));
  assert.ok(summary.bytes<25_000_000);
  assert.deepEqual(failures,[]);
  for (const label of ['Dawn chorus','Rain through a window','koel','fan','Stop all']) {
    await page.getByRole('button',{name:label,exact:true}).click();
  }
}

async function live(full) {
  await openGame(page,{freeze:1,t:12,w:'clear',q:full?'high':'low',at:'-5,0',...(full?{}:{only:'audio',heroes:'none'})},180000);
  assert.equal(await page.evaluate(()=>window.__game.service('audio')?.context),null);
  await page.mouse.click(8,8);
  await page.waitForFunction(()=>{
    const a=window.__game.service('audio');
    return a?.ready && a.context?.state==='running';
  },null,{timeout:60000});
  if(full){
    const status=await page.evaluate(async()=>{
      const g=window.__game,a=g.service('audio');
      g.setPaused(false);
      const m=g.heroes.markers('sound')[0];
      if(m)g.bot.teleport(m.position.x,m.position.z,m.position.y);
      const ambient=g.service('ambient');
      ambient?.passPlane(-200,0);
      g.events.emitAny('sfx',{name:'thunder',distance:1000});
      g.events.emit('bell',{});
      await new Promise(r=>setTimeout(r,2400));
      const render=g.renderer.info.render;
      const result={status:g.pluginStatus,markers:g.heroes.markers('sound').length,emitters:a.emitters,
        context:a.context.state,bytes:a.bytes,voices:a.voices,fps:Math.round(g.fps),draws:render.calls,triangles:render.triangles,
        plane:ambient?.plane.active};
      if(m){
        // Page-local fixture for a late GLB with too many nearby emitters.
        const owner=g.heroes.get(m.hero);
        const count=owner.markers.length;
        for(let i=11;i>=0;i--)owner.markers.push({...m,position:g.camera.position.clone().addScalar(i*.06),
          name:'extra_'+i,extras:{kind:'fan',radius:12}});
        g.events.emit('heroLoaded',{id:m.hero});
        await new Promise(r=>setTimeout(r,440));
        result.crowded=a.emitters;
        g.setPaused(true);
        await new Promise(r=>setTimeout(r,360));
        result.paused=a.emitters;
        owner.markers.length=count;
      }
      return result;
    });
    console.log('Full game',JSON.stringify(status));
    assert.equal(status.status.audio,'ok');
    assert.ok(status.emitters<=8 && status.bytes<25_000_000);
    if(status.markers){assert.equal(status.crowded,8);assert.equal(status.paused,0)}
    if(status.status.life==='ok')assert.equal(status.plane,true);
    return;
  }
  const data=await page.evaluate(async()=>{
    const g=window.__game,a=g.service('audio'),c=a.context;
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const analyser=new AnalyserNode(c,{fftSize:4096,smoothingTimeConstant:0});
    const post=new AnalyserNode(c,{fftSize:4096,smoothingTimeConstant:0});
    a.master.connect(analyser);a.output.connect(post);
    const raw=new Float32Array(4096),out=new Float32Array(4096),spec=new Float32Array(2048);
    const states=[],surfaces={},timings=[];
    let maxVoices=0,peak=0,masterPeak=0,minimum=1,windows=0;
    const original=a.system.lateUpdate;
    a.system.lateUpdate=dt=>{const start=performance.now();original(dt);timings.push(performance.now()-start)};
    g.events.on('footstep',({surface})=>surfaces[surface]=(surfaces[surface]??0)+1);
    function sample(measure=true) {
      analyser.getFloatTimeDomainData(raw);
      post.getFloatTimeDomainData(out);
      let sq=0;
      for(let i=0;i<raw.length;i++){
        sq+=raw[i]*raw[i];
        peak=Math.max(peak,Math.abs(out[i]));
        masterPeak=Math.max(masterPeak,Math.abs(raw[i]));
      }
      const rms=Math.sqrt(sq/raw.length);
      if(measure){minimum=Math.min(minimum,rms);windows++}
      maxVoices=Math.max(maxVoices,a.voices);
      analyser.getFloatFrequencyData(spec);
      let weighted=0,total=0;
      for(let i=1;i<spec.length;i++){
        const power=10**(spec[i]/10);
        total+=power;weighted+=power*i*c.sampleRate/4096;
      }
      return [rms,weighted/total];
    }
    const median=v=>v.sort((a,b)=>a-b)[v.length>>1];
    await wait(1100);
    const start=performance.now();
    const routes=[[-5,0,24,0],[24,0,-5,0],[-5,0,24,0],[24,0,1,0]];
    for(const [index,[name,h,weather]] of [['noon',12,'clear'],['night',23,'clear'],['rain',12,'rain'],['inside',12,'rain']].entries()){
      g.env.setTime(h);g.env.setWeather(weather,true);
      const [x,z,tx,tz]=routes[index];
      g.bot.teleport(x,z);
      if(index===3){
        g.heroes.addZone('test:room',g.camera.position.clone().set(10,74,0),g.camera.position.clone().set(50,25,30));
      }
      const walk=g.bot.walkTo(tx,tz,{run:true,timeout:7});
      const levels=[],frequencies=[];
      const deadline=start+15000*(index+1);
      while(performance.now()<deadline){
        const [rms,hz]=sample();
        if(performance.now()>deadline-6500){levels.push(rms);frequencies.push(hz)}
        await wait(43);
      }
      g.bot.stop();
      states.push({name,rms:+median(levels).toFixed(5),hz:Math.round(median(frequencies)),arrived:await walk,
        indoor:+g.env.indoor.toFixed(2),samples:levels.length});
    }
    const seconds=(performance.now()-start)/1000;
    const { shots }=await import('/src/plugins/audio/catalog.ts');
    const names=Object.keys(shots);
    const begin=performance.now();
    for(let i=0;i<500;i++){
      if(i%10===0)await wait(Math.max(0,begin+2*i-performance.now()));
      g.events.emitAny('sfx',{name:names[i%names.length],volume:.4});
      maxVoices=Math.max(maxVoices,a.voices);
      if(i%10===9) sample(false);
    }
    sample(false);
    const burstMs=Math.round(performance.now()-begin);
    const unknown=a.play('missing'),far=a.play('thud',{x:5400,z:5400});
    g.events.emitAny('settings',{volume:.52,muted:true,music:false});
    await wait(370);
    const muted=sample(false)[0];
    const saved=g.save.get('audio',{});
    g.events.emitAny('settings',{volume:.8,muted:false,music:true});
    const loop=a.loop('fan');
    g.setPaused(true);await wait(220);
    const paused=a.loop('fan');
    g.setPaused(false);
    g.events.emit('photoMode',{on:true});await wait(500);
    g.events.emit('photoMode',{on:false});
    const render=g.renderer.info.render;
    return {states,seconds:+seconds.toFixed(2),surfaces,windows,minimum,peak,masterPeak,bytes:a.bytes,maxVoices,cap:a.cap,
      burstMs,muted,saved,unknown,far,loop:!!loop,paused:!!paused,frames:timings.length,
      avgMs:timings.reduce((a,b)=>a+b,0)/timings.length,p99Ms:timings.sort((a,b)=>a-b)[Math.floor(timings.length*.99)],
      fps:Math.round(g.fps),draws:render.calls,triangles:render.triangles};
  });
  console.table(data.states);
  console.log('Live',JSON.stringify(data));
  const [noon,night,rain,inside]=data.states;
  assert.ok(data.seconds>=60 && data.windows>400);
  assert.ok(Object.keys(data.surfaces).length>=2);
  assert.ok(data.minimum>1e-5 && data.peak<.98 && data.masterPeak<1);
  assert.ok(night.hz>noon.hz*1.3 && night.rms<noon.rms*.96);
  assert.ok(rain.rms>noon.rms*1.25 && rain.hz>noon.hz*1.25);
  assert.ok(inside.indoor>.9 && inside.rms<rain.rms*.78 && inside.hz<rain.hz*.65);
  assert.ok(data.maxVoices<=data.cap && data.maxVoices>=data.cap-1 && data.burstMs<1250);
  assert.ok(data.avgMs<.2 && data.bytes<25_000_000);
  assert.ok(data.loop && !data.paused && !data.unknown && !data.far && data.muted<1e-5);
  assert.deepEqual(data.saved,{volume:.52,muted:true,music:false});
}
