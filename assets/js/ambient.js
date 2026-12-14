/* Original bundled soundtrack; separate from the browser's narration queue. */
(() => {
  'use strict';
  const musicButton = document.getElementById('ambientMusicBtn');
  const soundsButton = document.getElementById('ambientSoundsBtn');
  const status = document.getElementById('ambientStatus');
  const girl = document.getElementById('girl');
  let ctx, musicBus, soundsBus, musicSource, musicNode, loadingSounds;
  const prefKey='lastTrainAmbientPreferencesV1';
  let prefs={};try{prefs=JSON.parse(localStorage.getItem(prefKey)||'{}')||{};}catch(_){}
  let musicOn = prefs.music!==false, soundsOn = prefs.sounds!==false, disposed = false, liveMode = false;
  let musicStarting=false,soundsStarting=false;
  function savePrefs(){try{localStorage.setItem(prefKey,JSON.stringify({music:musicOn,sounds:soundsOn}));}catch(_){}}
  function audioStatus(){
    if(!liveMode)return;
    if(!musicOn&&!soundsOn){status.textContent='Ambient audio is off.';return;}
    if(!ctx||ctx.state!=='running'){status.textContent='Ambient audio is enabled. Click anywhere on the live train to start listening.';return;}
    if(musicStarting||soundsStarting){status.textContent='Preparing ambient audio…';return;}
    if(musicOn&&!musicSource){status.textContent='Click anywhere on the live train to start the soundtrack.';return;}
    status.textContent=musicOn&&soundsOn?'Soft piano, train sounds and occasional radio calls':musicOn?'Quiet instrumental • soft piano and warm pads':'Train, weather and occasional radio calls';
  }
  function startEnabledLayers(){
    if(!liveMode||disposed||!ctx||ctx.state!=='running')return;
    if(musicOn&&!musicSource&&!musicStarting)startMusic();
    if(soundsOn&&!radioReady&&!soundsStarting)startSounds();
    audioStatus();
  }
  function unlockAudio(){
    if(!liveMode||disposed||(!musicOn&&!soundsOn)){audioStatus();return;}
    try{
      init();
      if(ctx.state==='running'){startEnabledLayers();return;}
      audioStatus();
      const resumed=ctx.resume();
      // Make the media play request in the original gesture on mobile browsers.
      if(musicOn&&!musicSource&&!musicStarting&&navigator.userActivation?.isActive!==false)startMusic();
      resumed.then(startEnabledLayers).catch(()=>audioStatus());
    }catch(error){showError(error);}
  }
  const volumeControl=document.getElementById('audioVolume');let masterBus;
  let musicVersion = 0, soundsVersion = 0;
  let radioTimer, effectTimer, voice = null, lastLine = -1, radioBusy=false, radioUtterance=null, radioDeadline=null, radioBag=[], nextRadioAt=0, radioReady=false;
  const radioScenes=window.LT_RADIO_SCENES||[];
  const gap=()=>120000+Math.random()*180000;
  let activity = '', radioGeneration = 0;
  const cache = new Map(), active = new Set(), loops = new Map();
  const levels = { train: .16, wind: .16, rain: .14 };
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio is unavailable in this browser.');
    ctx = new AC({sampleRate: 24000});
    musicBus = ctx.createGain(); soundsBus = ctx.createGain();
    musicBus.gain.value = soundsBus.gain.value = 0;
    masterBus=ctx.createGain();masterBus.gain.value=Number(volumeControl.value)/100;musicBus.connect(masterBus);soundsBus.connect(masterBus);masterBus.connect(ctx.destination);
  }
  function fade(param, value, seconds = 2) {
    const now = ctx.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else { const current = param.value; param.cancelScheduledValues(now); param.setValueAtTime(current, now); }
    param.linearRampToValueAtTime(value, now + seconds);
  }
  function loadLocalBytes(name) {
    // Classic script assets can load beside file:// pages without requesting
    // cross-origin file reads. Decode bundled bytes into the same Web Audio graph.
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let timer;
      const cleanup = () => { clearTimeout(timer); script.remove(); };
      script.src = `assets/audio/local/${name}.js`;
      script.onload = () => {
        cleanup();
        try {
          const encoded = window.ZOMBIE_LOCAL_AUDIO?.[name];
          if (!encoded) throw new Error(`Local audio missing: ${name}`);
          delete window.ZOMBIE_LOCAL_AUDIO[name];
          const binary = atob(encoded);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          resolve(bytes.buffer);
        } catch (error) { reject(error); }
      };
      script.onerror = () => { cleanup(); reject(new Error(`Could not load local audio: ${name}`)); };
      timer = setTimeout(() => { cleanup(); reject(new Error(`Local audio timed out: ${name}`)); }, 20000);
      document.head.appendChild(script);
    });
  }
  async function load(name) {
    if (!cache.has(name)) {
      cache.set(name, (async () => {
        if (location.protocol === 'file:') return ctx.decodeAudioData(await loadLocalBytes(name));
        const response = await fetch(`assets/audio/${name}`, {signal: AbortSignal.timeout(20000)});
        if (!response.ok) throw new Error(`Could not load ${name}`);
        return ctx.decodeAudioData(await response.arrayBuffer());
      })().catch(error => { cache.delete(name); throw error; }));
    }
    return cache.get(name);
  }
  function source(buffer, bus, level = 1, loop = false) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buffer; s.loop = loop; g.gain.value = level;
    s.connect(g).connect(bus);
    const item = {s, g, bus, nodes: [], stopped: false}; active.add(item);
    s.onended = () => { active.delete(item); s.disconnect(); g.disconnect(); item.nodes.forEach(n => n.disconnect()); };
    return item;
  }
  function stop(item, seconds = .15) {
    if (!item || item.stopped) return;
    item.stopped = true; fade(item.g.gain, 0, seconds);
    try { item.s.stop(ctx.currentTime + seconds + .02); } catch (_) {}
  }
  function showError(error) { status.textContent = `Ambient audio: ${error.message}. You can try the button again.`; }
  function buttons() {
    musicButton.textContent = `Ambient Music: ${musicOn ? 'On' : 'Off'}`;
    soundsButton.textContent = `Ambient Sounds: ${soundsOn ? 'On' : 'Off'}`;
    musicButton.setAttribute('aria-pressed', String(musicOn));
    soundsButton.setAttribute('aria-pressed', String(soundsOn));
  }
  let musicStopTimer;
  function toggleMusic() {
    musicOn=!musicOn;savePrefs();buttons();
    if(!musicOn){
      musicVersion++;musicStarting=false;
      if(ctx)fade(musicBus.gain,0,2.5);
      const media=musicSource;musicSource=null;
      clearTimeout(musicStopTimer);
      if(media)musicStopTimer=setTimeout(()=>{if(!musicOn)media.pause();},2500);
    }
    unlockAudio();
  }
  async function startMusic(){
    const token=++musicVersion;musicStarting=true;
    try {
      status.textContent = 'Preparing a soft piano and warm ambient soundtrack…';
      clearTimeout(musicStopTimer);
      if(!musicNode){
        const media=new Audio('assets/audio/ambient-loop.m4a?v=1');
        media.preload='none';media.loop=true;media.playsInline=true;
        ctx.createMediaElementSource(media).connect(musicBus);
        musicNode=media;
      }
      await musicNode.play();
      if (!musicOn || token !== musicVersion || disposed) {
        if(!musicOn||disposed)musicNode.pause();
        return;
      }
      musicSource=musicNode;
      fade(musicBus.gain,liveMode?.65:0,3);
    } catch(e) { if(token===musicVersion&&e.name!=='NotAllowedError') {musicOn=false;buttons();showError(e);} }
    finally{if(token===musicVersion){musicStarting=false;if(musicOn)audioStatus();}}
  }
  async function ensureSounds() {
    const names = ['train','wind','rain','distant-moan','radio-static'];
    const results = await Promise.allSettled(names.map(n=>load(`${n}.wav`)));
    const failures = names.filter((_,i)=>results[i].status==='rejected');
    if (failures.length) {
      loadingSounds = null;
      if (failures.length === names.length) throw new Error('No ambient sound files could load');
      status.textContent = `Some ambient files could not load: ${failures.join(', ')}. Available sounds will continue.`;
    }
    return Object.fromEntries(names.flatMap((n,i)=>results[i].status==='fulfilled'?[[n,results[i].value]]:[]));
  }
  let buffers = {};
  function applyEnvironment() {
    if (!ctx || !soundsOn || !liveMode) return;
    const sleeping = activity === 'sleeping';
    const raining = document.getElementById('weatherLabel').textContent === 'Rain';
    for (const [name,item] of loops) {
      const level = name==='rain' ? (raining ? .18 : .008) : name==='wind' ? (sleeping ? .10 : .075) : .105;
      fade(item.g.gain,level,4);
    }
  }
  function cancelRadio() {
    radioGeneration++;clearTimeout(radioTimer);radioTimer=null;clearTimeout(radioDeadline);
    stop(voice,.12);voice=null;radioBusy=false;
    if(radioUtterance){radioUtterance=null;window.speechSynthesis?.cancel();}
  }
  function queueRadio(min=120,max=300){
    clearTimeout(radioTimer);radioTimer=null;
    if(!soundsOn||!liveMode||disposed||!radioReady||radioBusy)return;
    const generation=radioGeneration;
    const delay=Math.max(1000,nextRadioAt-Date.now(),(min+Math.random()*(max-min))*1000);
    radioTimer=setTimeout(()=>{radioTimer=null;if(generation!==radioGeneration)return;playRadio();},delay);
  }
  function shot(name,level) {
    if(!soundsOn || !buffers[name]) return null;
    const item=source(buffers[name],soundsBus,0);
    item.s.start(); fade(item.g.gain,level,.10); return item;
  }
  function radioNoise(){
    const item=shot('radio-static',.085);if(item)stop(item,.30);
  }
  function pickScene(){
    if(!radioBag.length){
      radioBag=radioScenes.map((_,i)=>i);
      for(let i=radioBag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[radioBag[i],radioBag[j]]=[radioBag[j],radioBag[i]];}
      if(radioBag[0]===lastLine&&radioBag.length>1)[radioBag[0],radioBag[1]]=[radioBag[1],radioBag[0]];
    }
    return radioBag.shift();
  }
  function finishRadio(token){
    if(token!==radioGeneration)return;
    clearTimeout(radioDeadline);radioDeadline=null;
    if(radioUtterance){radioUtterance=null;window.speechSynthesis?.cancel();}
    stop(voice,.09);voice=null;radioBusy=false;radioNoise();
    nextRadioAt=Date.now()+gap();queueRadio(0,0);
  }
  function fallbackSpeech(scene,token){
    const synth=window.speechSynthesis;
    if(!synth||typeof SpeechSynthesisUtterance==='undefined'){finishRadio(token);return;}
    const voices=synth.getVoices().filter(v=>/^en/i.test(v.lang));
    const female=voices.find(v=>/zira|samantha|jenny|female|aria/i.test(v.name))||voices[0];
    const male=voices.find(v=>/david|daniel|guy|male|mark/i.test(v.name)&&v!==female)||voices.find(v=>v!==female)||female;
    const other=voices.find(v=>v!==female&&v!==male)||female;
    let i=0;
    const speak=()=>{
      if(token!==radioGeneration)return;
      if(i>=scene[1].length){finishRadio(token);return;}
      const [role,line]=scene[1][i++];const u=new SpeechSynthesisUtterance(line);
      const selected=role==='mara'?female:role==='man'?male:other;
      if(selected)u.voice=selected;u.lang=selected?.lang||'en-US';u.rate=1.0;u.pitch=role==='man'?.87:role==='young'?1.15:role==='mara'?1:.94;
      u.volume=Math.min(.65,Number(volumeControl.value)/100*.8);radioUtterance=u;
      u.onend=()=>{if(radioUtterance!==u||token!==radioGeneration)return;radioUtterance=null;setTimeout(speak,280);};
      u.onerror=()=>{if(radioUtterance===u){radioUtterance=null;finishRadio(token);}};
      synth.speak(u);
    };speak();
  }
  async function playRadio(){
    if(!soundsOn||!liveMode||!radioReady||radioBusy||disposed)return;
    if(Date.now()<nextRadioAt){queueRadio(0,0);return;}
    if(!window.LTLiveRadio?.ready()||activity==='sleeping'||window.speechSynthesis?.speaking){queueRadio(25,55);return;}
    if(!radioScenes.length||!window.LTLiveRadio.attend())return;
    radioBusy=true;const token=radioGeneration,index=pickScene();lastLine=index;
    const scene=radioScenes[index];window.LTLiveRadio.report('Radio • '+scene[0]+': '+scene[1].map(([r,l])=>(r==='mara'?'Mara: ':'Voice: ')+l).join(' / '));
    let buffer=null;
    const name='radio-scenes/scene-'+String(index+1).padStart(2,'0')+'.mp3';
    try{buffer=await load(name);}catch(_){}finally{cache.delete(name);}
    if(token!==radioGeneration||!radioBusy||!liveMode||!soundsOn)return;
    radioNoise();radioDeadline=setTimeout(()=>finishRadio(token),buffer ? Math.ceil(buffer.duration*1000)+1500 : 30000);
    if(!buffer){fallbackSpeech(scene,token);return;}
    const item=source(buffer,soundsBus,0);voice=item;
    item.s.start(ctx.currentTime+.2);fade(item.g.gain,.65,.15);
    const cleanup=item.s.onended;item.s.onended=()=>{cleanup();if(voice===item){voice=null;finishRadio(token);}};
  }
  function queueEffect() {
    clearTimeout(effectTimer);
    if(!soundsOn || !liveMode || disposed) return;
    effectTimer=setTimeout(()=>{
      if(!soundsOn||!liveMode)return;
      if(activity==='radioing'){/* radio has its own cooldown */}else if(Math.random()<.35){shot('distant-moan',activity==='sleeping'?.012:.025);}else{routineSound();}
      queueEffect();
    },(22+Math.random()*35)*1000);
  }
  function routineSound(){
    if(!ctx||ctx.state!=='running'||!radioReady||!soundsOn||!liveMode||activity==='sleeping')return;
    const cls=girl.classList;
    const metal=cls.contains('coaling')||cls.contains('repairing');
    const duration=metal?.6:cls.contains('walking')?.8:.35;
    const n=Math.floor(duration*ctx.sampleRate),buffer=ctx.createBuffer(1,n,ctx.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<n;i++){const t=i/ctx.sampleRate;const hit=metal?Math.exp(-t*14)*Math.sin(2*Math.PI*320*t):Math.sin(2*Math.PI*95*t)*Math.exp(-t*11);data[i]=(.38*hit+.12*(Math.random()*2-1)*Math.exp(-t*12))*Math.min(1,t/.012);}
    const item=source(buffer,soundsBus,metal?.035:.024);item.s.start();
  }
  function toggleSounds(){
    soundsOn=!soundsOn;savePrefs();buttons();
    if(!soundsOn){
      soundsVersion++;soundsStarting=false;radioReady=false;cancelRadio();clearTimeout(effectTimer);
      if(ctx){fade(soundsBus.gain,0,.3);for(const item of active)if(item.bus===soundsBus)stop(item,.3);loops.clear();}
    }
    unlockAudio();
  }
  async function startSounds(){
    const token=++soundsVersion;soundsStarting=true;
    try {
      loadingSounds ||= ensureSounds();
      buffers=await loadingSounds;
      if(!soundsOn || token!==soundsVersion || disposed)return;
      for(const name of ['train','wind','rain'])if(buffers[name]) {
        const item=source(buffers[name],soundsBus,0,true);item.s.start();loops.set(name,item);
      }
      radioReady=true;fade(soundsBus.gain,liveMode?.65:0,2);applyEnvironment();queueRadio(25,60);queueEffect();
    }catch(e){if(token===soundsVersion){soundsOn=false;buttons();showError(e);}}
    finally{if(token===soundsVersion){soundsStarting=false;if(soundsOn)audioStatus();}}
  }
  function syncActivity() {
    const next=girl.classList.contains('radioing')?'radioing':girl.classList.contains('sleeping')?'sleeping':'other';
    if(next!==activity){activity=next;applyEnvironment();if(liveMode)routineSound();}
  }
  // The real visible character class is authoritative for routines AND event overrides.
  const activityObserver=new MutationObserver(syncActivity);
  activityObserver.observe(girl,{attributes:true,attributeFilter:['class']});
  const weatherObserver=new MutationObserver(applyEnvironment);
  weatherObserver.observe(document.getElementById('weatherLabel'),{childList:true,subtree:true,characterData:true});
  volumeControl.addEventListener('input',()=>{if(ctx&&masterBus)fade(masterBus.gain,Number(volumeControl.value)/100,.12);});
  syncActivity();buttons();musicButton.addEventListener('click',toggleMusic);soundsButton.addEventListener('click',toggleSounds);
  // A mode-switch click normally supplies the browser's required activation.
  // If not, retry on a subsequent genuine interaction; never override either toggle.
  document.addEventListener('pointerdown',unlockAudio,{passive:true});
  document.addEventListener('keydown',unlockAudio);
  document.addEventListener('click',unlockAudio);
  window.addEventListener('pagehide',()=>{
    disposed=true;musicVersion++;soundsVersion++;cancelRadio();clearTimeout(effectTimer);clearTimeout(musicStopTimer);
    if(musicNode){musicNode.pause();musicNode.removeAttribute('src');musicNode.load();}
    activityObserver.disconnect();weatherObserver.disconnect();
    for(const item of active)stop(item,0);ctx?.close();
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.ZOMBIE_TRAIN_AMBIENT={
    setLiveMode:on=>{liveMode=!!on;if(!liveMode){cancelRadio();clearTimeout(effectTimer);if(ctx){fade(musicBus.gain,0,.35);fade(soundsBus.gain,0,.35);}return;}if(ctx){fade(musicBus.gain,musicOn?.65:0,1.4);fade(soundsBus.gain,soundsOn?.65:0,1.4);}syncActivity();applyEnvironment();queueRadio(25,60);queueEffect();unlockAudio();},
    requestRadio:async manual=>{if(!liveMode)return;if(manual&&!soundsOn){window.LTLiveRadio?.report('Mara checks the radio. Ambient sounds are muted.');return;}if(!soundsOn||!radioReady||radioBusy)return;if(manual&&Date.now()<nextRadioAt){window.LTLiveRadio?.report('Mara checks the radio. Nothing but faint static for now.');radioNoise();return;}if(manual){queueRadio(1,3);}else if(!radioTimer)queueRadio(25,60);},
    getState:()=>({musicOn,soundsOn,activity,radioActive:radioBusy,radioQueued:radioTimer!=null,lastLine,
      activeSources:active.size,environmentLoops:loops.size,musicDuration:musicSource?.duration||0})
  };
})();
