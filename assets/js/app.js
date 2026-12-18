const scene = document.getElementById('scene');
const trainSection = document.querySelector('.train');
const girl = document.getElementById('girl');
const girlProp = document.getElementById('girlProp');
const activityLabel = document.getElementById('activityLabel');
const timeLabel = document.getElementById('timeLabel');
const dayLabel = document.getElementById('dayLabel');
const weatherLabel = document.getElementById('weatherLabel');
const eventBanner = document.getElementById('eventBanner');
const sceneFade = document.getElementById('sceneFade');
const zombieField = document.getElementById('zombieField');
const zombieFrontField = document.getElementById('zombieFrontField');
const rainLayer = document.getElementById('rainLayer');
const pauseBtn = document.getElementById('pauseBtn');
const speedBtn = document.getElementById('speedBtn');
const eventBtn = document.getElementById('eventBtn');
const energyMeter = document.getElementById('energyMeter');
const foodMeter = document.getElementById('foodMeter');
const safetyMeter = document.getElementById('safetyMeter');
const girlArt = document.getElementById('girlArt');
const trainArt = document.getElementById('trainArt');
const artWorld = document.getElementById('artWorld');
const artPanels = document.querySelectorAll('.art-panel');
const visualBtn = document.getElementById('visualBtn');
const carBtn = document.getElementById('carBtn');
const rootStyle = document.documentElement.style;

let simMinutes = 7 * 60;
let day = 1;
let paused = false;
let speed = 1;
let energy = 82;
let food = 76;
let safety = 91;
let weather = 'Clear';
let artMode = true;
let currentCar = 'living';
let currentWorld = 'city';
let activeRoutineName = '';
let transitionTimer = null;
let radioEventTimer = null;
let worldReturnTimer = null;
let manualCarLockUntil = 0;
let backgroundSceneIndex = 0;
let backgroundSceneRemainingMs = 0;
let backgroundSceneDurationMs = 0;
let backgroundSceneTransitioning = false;
let backgroundSceneGeneration = 0;

const characterArt = {
  standing: 'assets/images/character/standing.png',
  walking: 'assets/images/character/walking.png',
  reading: 'assets/images/character/reading.png',
  sleeping: 'assets/images/character/sleeping-bunk.png',
  eating: 'assets/images/character/eating.png',
  window: 'assets/images/character/window.png',
  repairing: 'assets/images/character/repairing.png',
  radio: 'assets/images/character/radio.png',
  coal: 'assets/images/character/coal.png'
};

const worldArt = {
  city: 'assets/images/backgrounds/city-day.png',
  swamp: 'assets/images/backgrounds/swamp-rain.png',
  station: 'assets/images/backgrounds/station-dusk.png',
  mountain: 'assets/images/backgrounds/mountain-night.png'
};

const backgroundSceneCycle = [
  { name: 'Daytime', world: 'city', className: 'bg-daytime' },
  { name: 'Sunset', world: 'station', className: 'bg-sunset' },
  { name: 'Night', world: 'mountain', className: 'bg-night' },
  { name: 'Sunrise', world: 'city', className: 'bg-sunrise' }
];

const BACKGROUND_SCENE_MIN_MS = 4 * 60 * 1000;
const BACKGROUND_SCENE_MAX_MS = 8 * 60 * 1000;
const BACKGROUND_SCENE_TRANSITION_MS = 12000;

const trainCarArt = {
  living: 'assets/images/exterior/train-exterior-shell.png',
  workshop: 'assets/images/exterior/train-exterior-shell.png',
  engine: 'assets/images/exterior/train-exterior-shell.png'
};

const zombieArt = ['walker', 'runner', 'crawler', 'thin', 'heavy', 'reaching', 'stumbling', 'pair'];

const routines = [
  { start: 0, end: 360, name: 'Sleeping', cls: 'sleeping', prop: '', art: 'sleeping', car: 'living' },
  { start: 360, end: 450, name: 'Morning coffee', cls: 'cooking', prop: '☕', art: 'eating', car: 'living' },
  { start: 450, end: 570, name: 'Reading', cls: 'reading', prop: '▰', art: 'reading', car: 'living' },
  { start: 570, end: 690, name: 'Watching the world outside', cls: 'windowing', prop: '', art: 'window', car: 'living' },
  { start: 690, end: 840, name: 'Shoveling coal into the engine', cls: 'coaling', prop: '⚒', art: 'coal', car: 'engine' },
  { start: 840, end: 990, name: 'Repairing equipment', cls: 'repairing', prop: '🔧', art: 'repairing', car: 'workshop' },
  { start: 990, end: 1080, name: 'Dinner', cls: 'cooking', prop: '◒', art: 'eating', car: 'living' },
  { start: 1080, end: 1170, name: 'Checking the radio', cls: 'radioing', prop: '📻', art: 'radio', car: 'workshop' },
  { start: 1170, end: 1260, name: 'Reading by lamplight', cls: 'reading', prop: '▰', art: 'reading', car: 'living' },
  { start: 1260, end: 1440, name: 'Sleeping', cls: 'sleeping', prop: '', art: 'sleeping', car: 'living' }
];

const events = [
  { text: 'A wave of zombies is sprinting after the train.', type: 'zombies' },
  { text: 'The train slides past an abandoned station full of shadows.', type: 'station' },
  { text: 'A distant radio transmission cracks through the static.', type: 'radio' },
  { text: 'Heavy rain begins hammering the car windows.', type: 'rain' },
  { text: 'The tracks curve into a freezing mountain corridor.', type: 'tunnel' },
  { text: 'A survivor briefly appears on a rooftop and vanishes.', type: 'survivor' },
  { text: 'Something heavy slams against the train shell.', type: 'impact' }
];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function setCharacterArt(key) {
  const src = characterArt[key] || characterArt.standing;
  girlArt.src = src;
  girlArt.alt = `Girl ${key}`;
}

function applyWorldArt(key) {
  currentWorld = key in worldArt ? key : 'city';
  artPanels.forEach(panel => {
    panel.style.backgroundImage = `url('${worldArt[currentWorld]}')`;
  });
  syncWindowWorld(currentWorld);
}

function syncWindowWorld(key) {
  const worldKey = key in worldArt ? key : 'city';
  rootStyle.setProperty('--window-scene', `url('${worldArt[worldKey]}')`);
  rootStyle.setProperty('--window-offset', `${Math.floor(Math.random() * 220)}px`);
}

function randomBackgroundSceneDuration() {
  return Math.floor(BACKGROUND_SCENE_MIN_MS + Math.random() * (BACKGROUND_SCENE_MAX_MS - BACKGROUND_SCENE_MIN_MS));
}

function applyBackgroundSceneClass(className) {
  backgroundSceneCycle.forEach(item => scene.classList.remove(item.className));
  scene.classList.add(className);
}

function updateBackgroundStatus() {
  const current = backgroundSceneCycle[backgroundSceneIndex];
  const totalSeconds = Math.max(0, Math.ceil(backgroundSceneRemainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  document.getElementById('statusText').textContent = `${current.name} scenery • next scene in ${minutes}:${String(seconds).padStart(2, '0')}`;
}

async function changeBackgroundScene(nextIndex, initial = false) {
  if (backgroundSceneTransitioning) return;
  backgroundSceneTransitioning = true;
  const generation=++backgroundSceneGeneration;

  const next = backgroundSceneCycle[nextIndex];
  const apply = () => {
    backgroundSceneIndex = nextIndex;
    applyBackgroundSceneClass(next.className);
    applyWorldArt(next.world);
    backgroundSceneDurationMs = randomBackgroundSceneDuration();
    backgroundSceneRemainingMs = backgroundSceneDurationMs;
    updateBackgroundStatus();
  };

  if (initial || !artMode) {
    apply();
  } else {
    scene.classList.add('background-cycle-transition');
    sceneFade.classList.add('active');
    await sleep(BACKGROUND_SCENE_TRANSITION_MS * 0.45);
    if(generation!==backgroundSceneGeneration||document.body.classList.contains('lt-cinema'))return;
    apply();
    await sleep(BACKGROUND_SCENE_TRANSITION_MS * 0.55);
    if(generation!==backgroundSceneGeneration||document.body.classList.contains('lt-cinema'))return;
    scene.classList.remove('background-cycle-transition');
    sceneFade.classList.remove('active');
  }

  backgroundSceneTransitioning = false;
}

function advanceBackgroundScene() {
  const nextIndex = (backgroundSceneIndex + 1) % backgroundSceneCycle.length;
  changeBackgroundScene(nextIndex, false);
}

function applyTrainCar(key) {
  currentCar = key in trainCarArt ? key : 'living';
  trainArt.src = trainCarArt[currentCar];
  trainSection.dataset.car = currentCar;
  const label = currentCar.charAt(0).toUpperCase() + currentCar.slice(1).replace('-', ' ');
  carBtn.textContent = `Car: ${label}`;
}

async function smoothSceneTransition(callback, duration = 2600) {
  if (!artMode) {
    callback();
    return;
  }
  clearTimeout(transitionTimer);
  scene.classList.add('scene-transition');
  sceneFade.classList.add('active');
  await sleep(duration * 0.35);
  if(document.body.classList.contains('lt-cinema'))return;
  callback();
  await sleep(duration * 0.65);
  if(document.body.classList.contains('lt-cinema'))return;
  scene.classList.remove('scene-transition');
  sceneFade.classList.remove('active');
}

function setWorldArt(key, smooth = true) {
  if (!(key in worldArt) || key === currentWorld) return;
  if (smooth) {
    smoothSceneTransition(() => applyWorldArt(key), 3200);
  } else {
    applyWorldArt(key);
  }
}

function setTrainCar(key, smooth = true) {
  if (!(key in trainCarArt) || key === currentCar) return;
  if (smooth) {
    smoothSceneTransition(() => applyTrainCar(key), 2600);
  } else {
    applyTrainCar(key);
  }
}

function updateClock() {
  const h = Math.floor(simMinutes / 60) % 24;
  const m = simMinutes % 60;
  timeLabel.textContent = `${pad(h)}:${pad(m)}`;
  dayLabel.textContent = `Day ${day}`;

  scene.classList.remove('morning', 'noon', 'evening', 'night');
  if (h >= 6 && h < 11) scene.classList.add('morning');
  else if (h >= 11 && h < 17) scene.classList.add('noon');
  else if (h >= 17 && h < 21) scene.classList.add('evening');
  else scene.classList.add('night');
}

function applyRoutine(routine) {
  clearTimeout(radioEventTimer);
  girl.className = `girl ${routine.cls}`;
  activityLabel.textContent = routine.name;
  girlProp.textContent = routine.prop;
  setCharacterArt(routine.art);
  if (Date.now() > manualCarLockUntil) {
    applyTrainCar(routine.car);
  }
  activeRoutineName = routine.name;
}

function updateRoutine(force = false) {
  if(liveJourney.active&&!document.body.classList.contains('lt-cinema')){if(force)chooseLiveMoment();return;}
  const routine = routines.find(r => simMinutes >= r.start && simMinutes < r.end) || routines[0];
  if (force || routine.name !== activeRoutineName) {
    applyRoutine(routine);
  }
}

function paintLiveMeters(){
  for(const [name,value,meter] of [['energy',energy,energyMeter],['food',food,foodMeter],['safety',safety,safetyMeter]]){
    const percent=Math.round(value),level=percent<35?'low':percent<65?'mid':'high';
    meter.value=value;meter.dataset.level=level;meter.setAttribute('aria-valuetext',percent+' percent');
    const label=document.getElementById(name+'Value');label.textContent=percent+'%';label.dataset.level=level;
  }
}
function updateNeeds() {
  if(liveJourney.active){
    const c=girl.classList,rest=c.contains('sleeping'),meal=c.contains('cooking'),work=c.contains('coaling')||c.contains('repairing')||c.contains('walking');
    const jitter=()=> (Math.random()-.5)*.8;
    energy+=(rest?.62:work?-.33:meal?.12:-.09)+jitter();
    food+=(meal?.52:rest?-.055:work?-.19:-.11)+jitter()*.55;
    safety+=(weather==='Rain'?-.10:.10)+(Math.random()-.5)*.75;
    if(Math.random()<.028){energy-=1+Math.random()*2.2;food-=.5+Math.random()*1.3;}
    if(Math.random()<.025)safety-=1.5+Math.random()*3;
    energy=Math.max(0,Math.min(100,energy));food=Math.max(0,Math.min(100,food));safety=Math.max(0,Math.min(100,safety));
    paintLiveMeters();return;
  }
  const asleep = activeRoutineName.includes('Sleeping');
  energy += asleep ? 0.22 * speed : -0.03 * speed;
  food -= 0.018 * speed;
  if (activeRoutineName === 'Dinner' || activeRoutineName === 'Morning coffee' || girl.classList.contains('cooking')) {
    food += 0.085 * speed;
  }
  energy = Math.max(0, Math.min(100, energy));
  food = Math.max(0, Math.min(100, food));
  safety = Math.max(0, Math.min(100, safety));
  energyMeter.value = energy;
  foodMeter.value = food;
  safetyMeter.value = safety;
}

function spawnZombie(count = 1, chaseBias = 0.55) {
  for (let i = 0; i < count; i++) {
    const z = document.createElement('div');
    const variant = zombieArt[Math.floor(Math.random() * zombieArt.length)];
    const isChaser = Math.random() < chaseBias;
    const isRunner = variant === 'runner' || Math.random() < 0.28;
    const inFront = Math.random() < 0.38;

    z.className = `zombie${isChaser ? ' chaser' : ''}${isRunner ? ' runner' : ''}${inFront ? ' front' : ' back'}`;
    z.style.left = `${106 + Math.random() * 24}%`;

    if (inFront) {
      const lowTrack = Math.random() < 0.55;
      if (lowTrack) {
        z.classList.add('front-low');
        z.style.bottom = `${-2 + Math.random() * 3}%`;
      } else {
        z.classList.add('front-high');
        z.style.bottom = `${3 + Math.random() * 6}%`;
      }
    } else {
      z.style.bottom = `${13 + Math.random() * 11}%`;
    }

    const duration = isRunner ? (5.8 + Math.random() * 2.8) : (8.2 + Math.random() * 3.8);
    z.style.animationDuration = `${duration / speed}s`;
    const baseScale = inFront
      ? ((isChaser ? 1.02 : 0.9) + Math.random() * (isChaser ? 0.46 : 0.34))
      : ((isChaser ? 0.95 : 0.75) + Math.random() * (isChaser ? 0.5 : 0.35));
    z.style.scale = `${baseScale}`;

    const img = document.createElement('img');
    img.className = 'zombie-art';
    img.src = `assets/images/zombies/${variant}.png`;
    img.alt = '';
    z.appendChild(img);
    const targetField = inFront ? zombieFrontField : zombieField;
    targetField.appendChild(z);
    setTimeout(() => z.remove(), 15000 / speed);
  }
}

function showEvent(text) {
  eventBanner.textContent = text;
  eventBanner.classList.remove('hidden');
  clearTimeout(showEvent.t);
  showEvent.t = setTimeout(() => eventBanner.classList.add('hidden'), 6800);
}

function setWeather(next) {
  weather = next;
  weatherLabel.textContent = weather;
  rainLayer.classList.toggle('active', weather === 'Rain');
}

function queueWorldReturn(delayMs, world = 'city', weatherAfter = 'Clear') {
  clearTimeout(worldReturnTimer);
  worldReturnTimer = setTimeout(() => {
    setWeather(weatherAfter);
    setWorldArt(world, true);
  }, delayMs / speed);
}

function triggerEvent(forceType = null) {
  if(document.body.classList.contains('lt-cinema'))return;
  const e = forceType
    ? events.find(evt => evt.type === forceType) || events[0]
    : events[Math.floor(Math.random() * events.length)];

  showEvent(e.text);
  if(liveJourney.active){recordLiveMoment(e.text);if(e.type==='radio'){delete girl.dataset.liveTask;document.getElementById('liveCabProps').dataset.task='';}}

  switch (e.type) {
    case 'zombies':
      spawnZombie(8 + Math.floor(Math.random() * 7), 0.72);
      safety -= 4;
      break;
    case 'rain':
      setWeather('Rain');
      clearTimeout(worldReturnTimer);
      worldReturnTimer = setTimeout(() => setWeather('Clear'), 30000);
      break;
    case 'station':
      spawnZombie(4 + Math.floor(Math.random() * 4), 0.62);
      break;
    case 'tunnel':
      safety -= 1;
      spawnZombie(2 + Math.floor(Math.random() * 3), 0.5);
      break;
    case 'radio':
      clearTimeout(radioEventTimer);
      applyTrainCar('workshop');
      girl.className = 'girl radioing';
      setCharacterArt('radio');
      activityLabel.textContent = 'Listening to a radio transmission';
      girlProp.textContent = '📻';
      if(liveJourney.active){liveJourney.remaining=Math.max(liveJourney.remaining,30000);window.ZOMBIE_TRAIN_AMBIENT?.requestRadio();}
      else radioEventTimer = setTimeout(() => updateRoutine(true), 18000 / speed);
      break;
    case 'impact':
      scene.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }],
        { duration: 450, iterations: 2 }
      );
      safety -= 6;
      spawnZombie(3 + Math.floor(Math.random() * 3), 0.65);
      break;
    case 'survivor':
      safety += 1;
      break;
  }
}

function setSpeed(next) {
  speed = next;
  scene.classList.remove('speed-2', 'speed-4');
  if (speed === 2) scene.classList.add('speed-2');
  if (speed === 4) scene.classList.add('speed-4');
  speedBtn.textContent = `Speed: ${speed}x`;
}

pauseBtn.addEventListener('click', () => {
  paused = !paused;
  scene.classList.toggle('paused', paused);
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';
});

speedBtn.addEventListener('click', () => {
  const next = speed === 1 ? 2 : speed === 2 ? 4 : 1;
  setSpeed(next);
});

eventBtn.addEventListener('click', () => triggerEvent());

visualBtn.addEventListener('click', () => {
  artMode = !artMode;
  scene.classList.toggle('art-mode', artMode);
  visualBtn.textContent = `Visuals: ${artMode ? 'Art' : 'Classic'}`;
});

carBtn.addEventListener('click', () => {
  const order = ['living', 'workshop', 'engine'];
  const next = order[(order.indexOf(currentCar) + 1) % order.length];
  manualCarLockUntil = Date.now() + 15000;
  setTrainCar(next, true);
});

// The live journey is independent of the novel's authored chapter shots.
const liveJourney={active:false,remaining:0,last:null,history:[],count:0,recent:[]};
const liveMoments=[
 ['Morning coffee','cooking','eating','living','☕','Mara wraps her hands around a warm mug and watches the morning light.',6,11],
 ['Watering the plants','standing','standing','living','','She carefully waters the little plants she has kept alive by the window.',6,18,'water'],
 ['Writing in her journal','reading','reading','living','','She writes a few lines about the journey, and what she hopes to find.',6,24,'write'],
 ['Sharpening a tool','repairing','repairing','workshop','','At the workbench, she draws a file across an old tool to keep it useful.',6,21,'tool'],
 ['Checking the door latch','standing','standing','living','','She tests the door latch, making sure the carriage is secure.',0,24,'door'],
 ['Inspecting the wheel assembly','repairing','repairing','engine','','From inside the engine, she checks the running gear and listens for unusual rattles.',6,22,'wheel'],
 ['Folding a blanket','standing','standing','living','','She folds a worn blanket and straightens the bunk.',6,21,'cloth'],
 ['Wiping the table','standing','standing','living','','She wipes the table with a cloth and puts away the morning dishes.',6,22,'cloth'],
 ['Mending worn clothes','reading','reading','living','','She sits down to mend a small tear in her clothing.',7,23,'cloth'],
 ['Resting in her bunk','sleeping','sleeping','living','','She lies down for a little while, listening to the rhythm of the wheels.',0,24],
 ['Writing down radio frequencies','reading','reading','living','','She adds the last radio frequency to her notebook.',6,24,'write'],
 ['Checking the water supply','standing','standing','living','','She measures the remaining water and sets aside enough for tomorrow.',6,23,'water'],
 ['Checking supplies','standing','standing','living','','She counts the tins and water bottles, making a plan for the day.',6,19],
 ['Reading a few pages','reading','reading','living','▰','She turns another page. The steady rhythm of the rails is almost comforting.',6,23],
 ['Watching the landscape','windowing','window','living','','For a while, she simply watches the world drift past the window.',5,24],
 ['Walking through the cars','walking','walking','living','','Mara stretches her legs and checks the passage between the cars.',6,22,'walk'],
 ['Checking the boiler','repairing','repairing','engine','🔧','She checks the engine gauges and listens for anything unusual.',6,22],
 ['Feeding the fire','coaling','coal','engine','⚒','She adds a little coal to keep the train moving.',6,22],
 ['Working on the generator','repairing','repairing','workshop','🔧','A small repair keeps the lights and radio working.',7,22],
 ['Sorting the tools','standing','standing','workshop','','She puts the tools back in their places before the next repair.',7,21],
 ['Lunch break','cooking','eating','living','◒','She opens a tin of food and takes a moment to rest.',11,15],
 ['Listening to the radio','radioing','radio','workshop','📻','Mara listens for another voice somewhere beyond the tracks.',0,24],
 ['Checking the route','reading','reading','living','▰','She studies the old rail map, wondering what lies beyond the next station.',6,23],
 ['Evening meal','cooking','eating','living','◒','The light is fading. She makes herself something simple to eat.',16,23],
 ['Reading by lamplight','reading','reading','living','▰','A familiar book and the warm lamp make the night feel less lonely.',17,24],
 ['Watching the night','windowing','window','living','','The dark world slips past while Mara keeps a quiet watch.',0,6],
 ['Sleeping for a while','sleeping','sleeping','living','','Safe for the moment, Mara rests as the train rolls on.',0,7],
 ['Settling in for the night','sleeping','sleeping','living','','She settles into her bunk with the gentle sound of the wheels beneath her.',21,24],
 ["Grinding coffee","standing","standing","living","☕","Mara turns the coffee grinder slowly.",6,23,"grind"],
 ["Stirring soup","cooking","eating","living","🥄","She stirs the soup over the stove.",6,23,"stir"],
 ["Sweeping the floor","standing","standing","living","🧹","She sweeps dust from the carriage floor.",6,23,"sweep"],
 ["Polishing a lantern","repairing","repairing","workshop","🏮","She polishes the lantern glass.",6,23,"polish"],
 ["Tightening bolts","repairing","repairing","engine","🔧","She tightens a loose bolt.",6,23,"tighten"],
 ["Hammering a bracket","repairing","repairing","workshop","🔨","She taps a bent bracket into shape.",6,23,"hammer"],
 ["Testing a compass","reading","reading","living","🧭","She checks the compass against her map.",6,23,"compass"],
 ["Peeling potatoes","cooking","eating","living","🥔","She peels potatoes for the next meal.",6,23,"peel"],
 ["Hanging laundry","standing","standing","living","👕","She hangs a clean shirt to dry.",6,23,"hang"],
 ["Inspecting a flashlight","repairing","repairing","workshop","🔦","She tests the flashlight battery.",6,23,"flash"],
 ["Brushing her hair","standing","standing","living","🪮","She brushes her hair before settling down.",6,23,"brush"],
 ["Stretching her arms","standing","standing","living","🙆","She stretches her shoulders after hours aboard.",6,23,"stretch"],
 ["Sorting spare batteries","reading","reading","workshop","🔋","She sorts the remaining spare batteries.",6,23,"count"],
 ["Checking a thermometer","standing","standing","engine","🌡️","She checks the engine temperature.",6,23,"gauge"],
 ["Cutting rope","repairing","repairing","workshop","✂️","She cuts a length of rope for repairs.",6,23,"cut"]
];
const extraLiveStyle=document.createElement('style');
extraLiveStyle.textContent="body:not(.lt-cinema) .scene .girl[data-live-task=\"grind\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra0 2.2s ease-in-out infinite alternate!important} @keyframes ltExtra0{from{transform:rotate(-25deg)}to{transform:rotate(25deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"stir\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra1 2.8s ease-in-out infinite alternate!important} @keyframes ltExtra1{from{transform:translate(-8px,3px) rotate(-20deg)}to{transform:translate(8px,-3px) rotate(20deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"sweep\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra2 3.4s ease-in-out infinite alternate!important} @keyframes ltExtra2{from{transform:translate(-18px,20px) rotate(-30deg)}to{transform:translate(18px,20px) rotate(30deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"polish\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra3 1.8s ease-in-out infinite alternate!important} @keyframes ltExtra3{from{transform:translateX(-5px) rotate(-8deg)}to{transform:translateX(5px) rotate(8deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"tighten\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra4 2.1s ease-in-out infinite alternate!important} @keyframes ltExtra4{from{transform:rotate(-45deg)}to{transform:rotate(15deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"hammer\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra5 1.2s ease-in-out infinite alternate!important} @keyframes ltExtra5{from{transform:translateY(-18px) rotate(-35deg)}to{transform:translateY(4px) rotate(15deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"compass\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra6 3.2s ease-in-out infinite alternate!important} @keyframes ltExtra6{from{transform:rotate(-12deg)}to{transform:rotate(12deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"peel\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra7 1.7s ease-in-out infinite alternate!important} @keyframes ltExtra7{from{transform:translate(-5px,-3px) rotate(-30deg)}to{transform:translate(5px,3px) rotate(30deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"hang\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra8 4s ease-in-out infinite alternate!important} @keyframes ltExtra8{from{transform:translateY(8px)}to{transform:translateY(-30px)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"flash\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra9 2.5s ease-in-out infinite alternate!important} @keyframes ltExtra9{from{transform:rotate(-30deg)}to{transform:rotate(10deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"brush\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra10 2.4s ease-in-out infinite alternate!important} @keyframes ltExtra10{from{transform:translate(0,-38px) rotate(-20deg)}to{transform:translate(8px,-12px) rotate(15deg)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"stretch\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra11 4.2s ease-in-out infinite alternate!important} @keyframes ltExtra11{from{transform:translateY(0) scale(.9)}to{transform:translateY(-20px) scale(1.15)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"count\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra12 2.6s ease-in-out infinite alternate!important} @keyframes ltExtra12{from{transform:translateX(-12px)}to{transform:translateX(12px)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"gauge\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra13 3.5s ease-in-out infinite alternate!important} @keyframes ltExtra13{from{transform:translateY(10px)}to{transform:translateY(-22px)}}\nbody:not(.lt-cinema) .scene .girl[data-live-task=\"cut\"] > #girlProp{display:block!important;left:62%;top:48%;font-size:clamp(18px,3vw,34px);animation:ltExtra14 1.5s ease-in-out infinite alternate!important} @keyframes ltExtra14{from{transform:rotate(-15deg) scale(1.1)}to{transform:rotate(15deg) scale(.9)}}\nbody:not(.lt-cinema) .scene.paused .girl[data-live-task] > #girlProp{animation-play-state:paused!important}@media(prefers-reduced-motion:reduce){body:not(.lt-cinema) .scene .girl[data-live-task] > #girlProp{animation:none!important}}";
document.head.appendChild(extraLiveStyle);
function recordLiveMoment(message){
 if(!liveJourney.active||document.body.classList.contains('lt-cinema'))return;
 const stamp='Day '+day+' · '+pad(Math.floor(simMinutes/60)%24)+':'+pad(simMinutes%60);
 document.getElementById('liveThought').textContent=message;
 liveJourney.history.unshift({stamp,message});liveJourney.history=liveJourney.history.slice(0,3);
 const log=document.getElementById('liveLog');log.replaceChildren(...liveJourney.history.map(entry=>{const row=document.createElement('div');row.className='live-log-row';const time=document.createElement('time');time.textContent=entry.stamp;const message=document.createElement('span');message.textContent=entry.message;row.append(time,message);return row;}));
}
function chooseLiveMoment(forceName=null){
 if(!liveJourney.active||document.body.classList.contains('lt-cinema'))return;
 const hour=simMinutes/60;let choices=liveMoments.filter(x=>!liveJourney.recent.includes(x[0])&&hour>=x[6]&&hour<x[7]);
 if(!choices.length)choices=liveMoments.filter(x=>x[0]!==liveJourney.last&&hour>=x[6]&&hour<x[7]);
 if(!choices.length)choices=liveMoments.filter(x=>x[0]!==liveJourney.last);
 let chosen=forceName?liveMoments.find(x=>x[0]===forceName):null;
 if(!chosen&&energy<32&&liveJourney.last!=='Resting in her bunk')chosen=liveMoments.find(x=>x[0]==='Resting in her bunk');
 if(!chosen&&food<32&&hour>=6&&hour<23&&liveJourney.last!=='Lunch break')chosen=liveMoments.find(x=>x[0]==='Lunch break');
 if(!chosen&&safety<45&&liveJourney.last!=='Checking the door latch')chosen=liveMoments.find(x=>x[0]==='Checking the door latch');
 if(!chosen&&liveJourney.count%6===5&&hour>=6&&hour<22)chosen=liveMoments.find(x=>x[0]==='Listening to the radio');
 if(!chosen&&liveJourney.count===1&&hour>=6&&hour<18)chosen=liveMoments.find(x=>x[0]==='Watering the plants');
 if(!chosen)chosen=choices[Math.floor(Math.random()*choices.length)];
 const [name,cls,art,car,prop,thought,,,task='']=chosen;
 liveJourney.count++;liveJourney.last=name;liveJourney.recent=[name,...liveJourney.recent].slice(0,5);liveJourney.remaining=(cls==='sleeping'?60000:19000)+Math.random()*22000;
 manualCarLockUntil=0;applyRoutine({name,cls,art,car,prop});girl.dataset.liveTask=task;document.getElementById('liveCabProps').dataset.task=task;recordLiveMoment(thought);
 if(task==='door'||task==='wheel')safety=Math.min(100,safety+3+Math.random()*4);
 if(cls==='cooking')food=Math.min(100,food+2+Math.random()*3);
 paintLiveMeters();
 if(cls==='radioing')window.ZOMBIE_TRAIN_AMBIENT?.requestRadio(false);
}
function resetLiveJourney(){delete girl.dataset.liveTask;document.getElementById('liveCabProps').dataset.task='';liveJourney.active=false;liveJourney.remaining=0;backgroundSceneGeneration++;backgroundSceneTransitioning=false;scene.classList.remove('background-cycle-transition','scene-transition');sceneFade.classList.remove('active');clearTimeout(showEvent.t);eventBanner.classList.add('hidden');}
function startLiveJourney(){liveJourney.active=true;liveJourney.count=0;liveJourney.recent=[];chooseLiveMoment(simMinutes>=360&&simMinutes<660?'Morning coffee':null);}
window.LTLiveRadio={
 ready:()=>liveJourney.active&&!paused&&!document.body.classList.contains('lt-cinema'),
 attend:()=>{if(!window.LTLiveRadio.ready())return false;if(!girl.classList.contains('radioing'))chooseLiveMoment('Listening to the radio');liveJourney.remaining=Math.max(liveJourney.remaining,16000);return true;},
 report:(message)=>recordLiveMoment(message)
};
document.getElementById('liveRadioBtn').addEventListener('click',()=>{if(!window.LTLiveRadio.ready())return;window.LTLiveRadio.attend();window.ZOMBIE_TRAIN_AMBIENT?.requestRadio(true);});
setInterval(() => {
  if (paused) return;

  simMinutes += speed;
  if (simMinutes >= 1440) {
    simMinutes = 0;
    day += 1;
  }

  updateClock();
  if(liveJourney.active){liveJourney.remaining-=1500;if(liveJourney.remaining<=0)chooseLiveMoment();}else updateRoutine();
  updateNeeds();

  backgroundSceneRemainingMs -= 1500;
  if (backgroundSceneRemainingMs <= 0 && !backgroundSceneTransitioning) {
    advanceBackgroundScene();
  } else {
    updateBackgroundStatus();
  }

  if (Math.random() < 0.075 * speed) {spawnZombie(1 + Math.floor(Math.random() * 2), 0.55);if(liveJourney.active&&Math.random()<.35)safety=Math.max(0,safety-1-Math.random()*2);}
  if (Math.random() < (liveJourney.active?.0035:.0016) * speed) triggerEvent();
  if(liveJourney.active){safety=Math.max(0,Math.min(100,safety));paintLiveMeters();}
}, 1500);

updateClock();
applyTrainCar('living');
setCharacterArt('reading');
updateRoutine(true);
setWeather('Clear');
setSpeed(1);
changeBackgroundScene(0, true);
setTimeout(() => {if(!document.body.classList.contains('lt-cinema'))showEvent('The steam train keeps moving. Outside, the world is gone.');}, 1200);
