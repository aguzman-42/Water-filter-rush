const GOAL_CLEAN_CANS = 5;
const CLEAN_THRESHOLD = 80;

const state = {
  coins: 0,
  water: 20,
  health: 70,
  level: 1,

  running: true,
  filtering: false,
  levelComplete: false,

  cleanCans: 0,

  soundOn: true,
  audioReady: false,
  audio: null,

  owned: { hand_dug: 0, drilled: 0, biosand: 0, rainwater: 0, spring: 0 }
};

let tickId = null;

// DOM
const coinsText = document.getElementById("coinsText");
const waterText = document.getElementById("waterText");
const healthText = document.getElementById("healthText");
const cleanText = document.getElementById("cleanText");

const waterBar = document.getElementById("waterBar");
const healthBar = document.getElementById("healthBar");

const messageEl = document.getElementById("message");

const filterBtn = document.getElementById("filterBtn");
const filterIcon = filterBtn.querySelector(".filterIcon");
const toast = document.getElementById("toast");

const upgradeBtn = document.getElementById("upgradeBtn");
const lvlText = document.getElementById("lvlText");
const costText = document.getElementById("costText");

const shopList = document.getElementById("shopList");
const filterModules = document.getElementById("filterModules");

const resetBtn = document.getElementById("resetBtn");
const overlayLose = document.getElementById("gameOver");
const playAgainBtn = document.getElementById("playAgainBtn");

const overlayWin = document.getElementById("levelWin");
const nextLevelBtn = document.getElementById("nextLevelBtn");
const winSummary = document.getElementById("winSummary");

const soundBtn = document.getElementById("soundBtn");
const soundIcon = document.getElementById("soundIcon");

const scene = document.getElementById("scene");
const person = document.getElementById("person");

// Helpers
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function setMessage(msg) { messageEl.textContent = msg; }

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 900);
}

function setBar(fillEl, value, type) {
  fillEl.style.width = `${value}%`;
  const c =
    type === "water"
      ? (value >= 80 ? "#77A8BB" : value >= 45 ? "#FFC907" : "#BF6C46")
      : (value >= 70 ? "#77A8BB" : value >= 40 ? "#FFC907" : "#BF6C46");
  fillEl.style.background = c;
}

function upgradeCost() {
  return Math.round(40 * Math.pow(1.55, state.level - 1));
}

function mixHex(a, b, t) {
  const ah = a.replace("#",""), bh = b.replace("#","");
  const ar = parseInt(ah.slice(0,2),16), ag = parseInt(ah.slice(2,4),16), ab = parseInt(ah.slice(4,6),16);
  const br = parseInt(bh.slice(0,2),16), bg = parseInt(bh.slice(2,4),16), bb = parseInt(bh.slice(4,6),16);
  const rr = Math.round(ar + (br - ar)*t);
  const rg = Math.round(ag + (bg - ag)*t);
  const rb = Math.round(ab + (bb - ab)*t);
  return "#" + [rr,rg,rb].map(v=>v.toString(16).padStart(2,"0")).join("");
}

function waterBlueBlend() { return clamp(state.water / 100, 0, 1); }

function techPower01() {
  const ownedCount = Object.values(state.owned).reduce((a,b)=>a+b,0);
  const max = 10;
  return clamp((state.level - 1 + ownedCount * 0.85) / max, 0, 1);
}

function updatePersonMood() {
  person.classList.remove("sad","neutral","happy");
  if (state.levelComplete) { person.classList.add("happy"); return; }
  if (state.water < 45) person.classList.add("sad");
  else if (state.water < 80) person.classList.add("neutral");
  else person.classList.add("happy");
}

/* =========================
   Cozy sounds (Web Audio)
   ========================= */
function ensureAudio() {
  if (state.audioReady) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  state.audio = new AudioCtx();
  state.audioReady = true;
}

function playTone({ type="sine", freq=440, duration=0.08, gain=0.08, when=0 } = {}) {
  if (!state.soundOn) return;
  ensureAudio();
  const ctx = state.audio;
  if (ctx.state === "suspended") ctx.resume();

  const t0 = ctx.currentTime + when;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);

  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(g);
  g.connect(ctx.destination);

  osc.start(t0);
  osc.stop(t0 + duration + 0.01);
}

function sfxClick() { playTone({ type:"triangle", freq: 520, duration: 0.06, gain: 0.06 }); }
function sfxDrop()  { playTone({ type:"sine",     freq: 320, duration: 0.09, gain: 0.07 }); }
function sfxSplash(){ playTone({ type:"sine",     freq: 700, duration: 0.05, gain: 0.05 }); }
function sfxBuy()   { playTone({ type:"triangle", freq: 660, duration: 0.07, gain: 0.07 }); playTone({ type:"triangle", freq: 880, duration: 0.08, gain: 0.06, when: 0.06 }); }
function sfxWin()   {
  playTone({ type:"sine", freq: 523, duration: 0.10, gain: 0.08, when: 0.00 });
  playTone({ type:"sine", freq: 659, duration: 0.10, gain: 0.08, when: 0.10 });
  playTone({ type:"sine", freq: 784, duration: 0.14, gain: 0.09, when: 0.20 });
}

/* =========================
   Shop
   ========================= */
const SHOP = [
  { id:"hand_dug",  name:"Hand-dug wells",            cost: 40, desc:"Boosts health and improves filtration progress", effect:{ healthBonus:0.6, cleanBonus:1.0 } },
  { id:"drilled",   name:"Drilled wells",             cost: 90, desc:"Stronger filtration progress per drop",          effect:{ healthBonus:0.2, cleanBonus:2.0 } },
  { id:"biosand",   name:"Biosand filters",           cost:120, desc:"Big filtration boost per drop",                 effect:{ healthBonus:0.1, cleanBonus:2.8 } },
  { id:"rainwater", name:"Rainwater catchments",      cost:150, desc:"Improves health gains and steadier progress",   effect:{ healthBonus:0.8, cleanBonus:1.2 } },
  { id:"spring",    name:"Spring protection systems", cost:180, desc:"Strongest health boost + solid filtration",     effect:{ healthBonus:1.1, cleanBonus:1.6 } }
];

function totalShopBonuses() {
  let healthBonus = 0;
  let cleanBonus = 0;
  for (const item of SHOP) {
    const n = state.owned[item.id] || 0;
    healthBonus += item.effect.healthBonus * n;
    cleanBonus += item.effect.cleanBonus * n;
  }
  return { healthBonus, cleanBonus };
}

function cleanPerDrop() {
  const base = 6 + (state.level - 1) * 1.1;
  return base + totalShopBonuses().cleanBonus;
}

function healthGainPerDrop() {
  const base = 0.8 + (state.level - 1) * 0.18;
  return base + totalShopBonuses().healthBonus;
}

function rewardCoins() {
  const base = 6;
  const lvlBonus = (state.level - 1) * 2;
  return base + lvlBonus;
}

/* =========================
   Jerry cans
   ========================= */
function getCans() {
  return Array.from(document.querySelectorAll(".can"));
}

function canFillColorForCurrentWater() {
  return mixHex("#BF6C46", "#77A8BB", waterBlueBlend());
}

function updateAllCanFills() {
  const color = canFillColorForCurrentWater();
  for (const c of getCans()) {
    const fill = c.querySelector(".jFill");
    if (fill) fill.style.setProperty("--fill", color);
  }
}

function splashCan(canEl) {
  const j = canEl?.querySelector(".jerry");
  if (!j) return;
  j.classList.remove("splash");
  void j.offsetWidth;
  j.classList.add("splash");
  setTimeout(() => j.classList.remove("splash"), 520);
}

function pickTargetCan() {
  const cans = getCans();
  if (cans.length === 0) return null;

  const btnRect = filterBtn.getBoundingClientRect();
  const btnCenterX = btnRect.left + btnRect.width / 2;

  let best = cans[0];
  let bestDist = Infinity;

  for (const c of cans) {
    const r = c.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const d = Math.abs(cx - btnCenterX);
    if (d < bestDist) { bestDist = d; best = c; }
  }
  return best;
}

/* =========================
   Droplet animation
   ========================= */
function spawnDropAt(x, y, color) {
  const d = document.createElement("div");
  d.className = "flyDrop";
  d.style.background = color;
  d.style.left = `${x - 7}px`;
  d.style.top = `${y - 9}px`;
  scene.appendChild(d);
  return d;
}

function animateDropTo(dropEl, dx, dy, duration = 270) {
  return dropEl.animate(
    [
      { transform: `translate(0,0) scale(1)`, opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.95)`, opacity: 1 }
    ],
    { duration, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }
  ).finished;
}

async function animateDropPath(points, startColor, endColor) {
  const d = spawnDropAt(points[0].x, points[0].y, startColor);
  const steps = points.length - 1;

  for (let i = 0; i < steps; i++) {
    const a = points[i], b = points[i+1];
    const t = steps <= 1 ? 1 : (i / (steps - 1));
    d.style.background = mixHex(startColor, endColor, t);

    await animateDropTo(d, b.x - a.x, b.y - a.y, 260);
    d.style.left = `${b.x - 7}px`;
    d.style.top  = `${b.y - 9}px`;
    d.style.transform = "translate(0,0)";
  }

  d.animate(
    [
      { transform: "translate(0,0) scale(0.95)", opacity: 1 },
      { transform: "translate(0,18px) scale(0.75)", opacity: 0 }
    ],
    { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }
  );

  setTimeout(() => d.remove(), 450);
}

function buildDropPathToCan(targetCan) {
  const sceneRect = scene.getBoundingClientRect();
  const btnRect = filterBtn.getBoundingClientRect();

  const start = {
    x: (btnRect.left + btnRect.width / 2) - sceneRect.left,
    y: (btnRect.top + btnRect.height) - sceneRect.top - 6
  };

  const points = [start];

  const modules = Array.from(filterModules.querySelectorAll(".module"));
  if (modules.length === 0) {
    points.push({ x: start.x, y: start.y + 34 });
  } else {
    for (const m of modules) {
      const r = m.getBoundingClientRect();
      points.push({
        x: (r.left + r.width / 2) - sceneRect.left,
        y: (r.top + r.height / 2) - sceneRect.top + 6
      });
    }
  }

  if (targetCan) {
    const j = targetCan.querySelector(".jerry");
    const cr = (j || targetCan).getBoundingClientRect();
    points.push({
      x: (cr.left + cr.width / 2) - sceneRect.left,
      y: (cr.top + cr.height * 0.40) - sceneRect.top
    });
  } else {
    points.push({ x: start.x, y: start.y + 150 });
  }

  return points;
}

/* =========================
   Render
   ========================= */
function renderModules() {
  filterModules.innerHTML = "";
  const ownedItems = SHOP.filter(it => (state.owned[it.id] || 0) > 0);
  if (ownedItems.length === 0) return;

  for (const item of ownedItems) {
    const count = state.owned[item.id];

    for (let i = 0; i < Math.min(count, 3); i++) {
      const m = document.createElement("div");
      m.className = `module module-${item.id}`;
      m.title = `${item.name} (x${count})`;
      filterModules.appendChild(m);
    }

    if (count > 3) {
      const more = document.createElement("div");
      more.className = "module";
      more.style.display = "grid";
      more.style.placeItems = "center";
      more.style.fontWeight = "900";
      more.style.color = "rgba(0,0,0,0.7)";
      more.textContent = `+${count - 3}`;
      filterModules.appendChild(more);
    }
  }
}

function tooltipText(item) {
  const clean = item.effect.cleanBonus;
  const health = item.effect.healthBonus;
  return [
    `${item.name}`,
    `• Filtration +${clean.toFixed(1)} per drop`,
    `• Health +${health.toFixed(1)} per drop`,
    `• Stacks if you buy multiples`
  ].join("\n");
}

function renderShop() {
  shopList.innerHTML = "";
  for (const item of SHOP) {
    const ownedCount = state.owned[item.id] || 0;
    const affordable = state.coins >= item.cost;

    const row = document.createElement("div");
    row.className = "shopItem";

    const left = document.createElement("div");
    const nameRow = document.createElement("div");
    nameRow.className = "nameRow";

    const name = document.createElement("div");
    name.className = "name";
    name.textContent = `${item.name} — Cost ${item.cost}`;

    const info = document.createElement("div");
    info.className = "infoDot";
    info.textContent = "ⓘ";
    info.title = tooltipText(item);

    nameRow.appendChild(name);
    nameRow.appendChild(info);

    const desc = document.createElement("div");
    desc.className = "desc";
    desc.textContent = item.desc;

    const owned = document.createElement("div");
    owned.className = "owned";
    owned.textContent = `Owned: ${ownedCount}`;

    left.appendChild(nameRow);
    left.appendChild(desc);
    left.appendChild(owned);

    const btn = document.createElement("button");
    btn.textContent = "Buy";
    btn.disabled = !affordable || state.levelComplete;
    btn.title = tooltipText(item);
    btn.addEventListener("click", () => buyItem(item.id));

    row.appendChild(left);
    row.appendChild(btn);
    shopList.appendChild(row);
  }
}

function render() {
  coinsText.textContent = state.coins;
  waterText.textContent = Math.round(state.water);
  healthText.textContent = Math.round(state.health);
  cleanText.textContent = state.cleanCans;

  setBar(waterBar, state.water, "water");
  setBar(healthBar, state.health, "health");

  lvlText.textContent = state.level;
  costText.textContent = upgradeCost();

  filterIcon.style.background = canFillColorForCurrentWater();

  renderModules();
  renderShop();
  updatePersonMood();
  updateAllCanFills();

  filterBtn.disabled = state.levelComplete;
  soundIcon.textContent = state.soundOn ? "🔈" : "🔇";
}

/* =========================
   Win/Lose (✅ modalOpen class)
   ========================= */
function winLevel() {
  state.levelComplete = true;
  state.running = false;
  clearInterval(tickId);

  document.body.classList.add("modalOpen"); // ✅ stop overlaps

  winSummary.textContent = `You filled ${GOAL_CLEAN_CANS} clean jerry cans. Nice work.`;
  setMessage("Level complete!");
  showToast("Goal reached!");
  updatePersonMood();
  sfxWin();

  overlayWin.classList.remove("hidden");
  render();
}

function gameOver() {
  state.running = false;
  clearInterval(tickId);

  document.body.classList.add("modalOpen"); // ✅ stop overlaps
  overlayLose.classList.remove("hidden");
}

/* =========================
   Loop
   ========================= */
function tick() {
  if (!state.running) return;

  if (!state.filtering) {
    state.water = clamp(state.water - 2.0, 0, 100);

    if (state.water < 45) state.health = clamp(state.health - 1.2, 0, 100);
    else if (state.water < 80) state.health = clamp(state.health - 0.3, 0, 100);
  }

  if (state.health <= 0) gameOver();
  render();
}

/* =========================
   Clean can counting
   ========================= */
function markCanClean(canEl) {
  if (!canEl) return;
  if (canEl.dataset.counted === "1") return;

  canEl.dataset.counted = "1";
  state.cleanCans = clamp(state.cleanCans + 1, 0, GOAL_CLEAN_CANS);
  showToast("✅ Clean can!");
}

function resetCanCounts() {
  for (const c of getCans()) c.dataset.counted = "0";
}

/* =========================
   Actions
   ========================= */
async function filterOnce() {
  if (!state.running) return;
  if (state.filtering) return;
  if (state.levelComplete) return;

  state.filtering = true;
  sfxClick();

  filterBtn.classList.remove("bounce");
  void filterBtn.offsetWidth;
  filterBtn.classList.add("bounce");

  const target = pickTargetCan();
  const points = buildDropPathToCan(target);

  const startColor = "#BF6C46";
  const endColor = mixHex("#BF6C46", "#77A8BB", techPower01());

  sfxDrop();
  await animateDropPath(points, startColor, endColor);

  if (target) {
    splashCan(target);
    sfxSplash();
  }

  state.water = clamp(state.water + cleanPerDrop(), 0, 100);
  state.health = clamp(state.health + healthGainPerDrop(), 0, 100);

  if (state.water >= CLEAN_THRESHOLD) markCanClean(target);

  const earn = rewardCoins();
  state.coins += earn;
  showToast(`+${earn} coins`);

  if (state.cleanCans >= GOAL_CLEAN_CANS) {
    render();
    setTimeout(winLevel, 200);
    return;
  }

  render();
  setTimeout(() => { state.filtering = false; }, 180);
}

function buyItem(id) {
  if (state.levelComplete) return;
  const item = SHOP.find(x => x.id === id);
  if (!item) return;

  if (state.coins < item.cost) {
    showToast("Not enough coins");
    return;
  }

  state.coins -= item.cost;
  state.owned[id] = (state.owned[id] || 0) + 1;

  sfxBuy();
  showToast(`Bought: ${item.name}`);
  setMessage("Upgrade installed — drops will pass through it.");
  render();
}

function upgradeFilterLevel() {
  if (!state.running || state.levelComplete) return;

  const cost = upgradeCost();
  if (state.coins < cost) {
    showToast(`Need ${cost} coins`);
    return;
  }

  state.coins -= cost;
  state.level += 1;

  playTone({ type:"triangle", freq: 740, duration: 0.08, gain: 0.07 });
  playTone({ type:"triangle", freq: 980, duration: 0.10, gain: 0.06, when: 0.08 });

  showToast(`Filter upgraded to Lvl ${state.level}`);
  setMessage("Filter level increased — stronger filtration per drop.");
  render();
}

function nextLevel() {
  document.body.classList.remove("modalOpen"); // ✅ re-enable UI
  overlayWin.classList.add("hidden");

  state.level += 1;
  state.water = 20;
  state.health = clamp(state.health + 10, 0, 100);
  state.running = true;
  state.filtering = false;
  state.levelComplete = false;

  state.cleanCans = 0;
  resetCanCounts();

  setMessage(`Level ${state.level}: Get ${GOAL_CLEAN_CANS} clean jerry cans!`);
  render();

  clearInterval(tickId);
  tickId = setInterval(tick, 1000);
}

function resetGame() {
  document.body.classList.remove("modalOpen"); // ✅ re-enable UI

  state.coins = 0;
  state.water = 20;
  state.health = 70;
  state.level = 1;

  state.running = true;
  state.filtering = false;
  state.levelComplete = false;

  state.cleanCans = 0;
  state.owned = { hand_dug: 0, drilled: 0, biosand: 0, rainwater: 0, spring: 0 };

  overlayLose.classList.add("hidden");
  overlayWin.classList.add("hidden");

  resetCanCounts();
  setMessage(`Goal: Get ${GOAL_CLEAN_CANS} clean jerry cans to win.`);
  render();

  clearInterval(tickId);
  tickId = setInterval(tick, 1000);
}

/* Sound toggle */
function toggleSound() {
  ensureAudio();
  state.soundOn = !state.soundOn;
  showToast(state.soundOn ? "Sound on" : "Sound off");
  if (state.soundOn) playTone({ type:"sine", freq: 660, duration: 0.06, gain: 0.05 });
  render();
}

/* Events */
filterBtn.addEventListener("click", filterOnce);
upgradeBtn.addEventListener("click", upgradeFilterLevel);
resetBtn.addEventListener("click", resetGame);
playAgainBtn.addEventListener("click", resetGame);
nextLevelBtn.addEventListener("click", nextLevel);
soundBtn.addEventListener("click", toggleSound);

// Start
resetCanCounts();
render();
tickId = setInterval(tick, 1000);
