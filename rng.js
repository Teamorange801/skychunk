// Aura RNG — roll mechanic.
// AURAS is the whole rarity table. Add future auras here (rarest first)
// and rollAura() will pick from it; Commons stay the fallback so every
// finished roll gives the player an aura.
const AURAS = [
  {
    id: "common",
    name: "Common",
    chanceText: "1 IN 2", // displayed rarity label
    chance: 0.5, // 1 in 2
    mistClass: "mist-equipped", // white mist, see rng.css
  },
  // Future auras go above Common, e.g.:
  // { id: "uncommon", name: "Uncommon", chanceText: "1 IN 5", chance: 0.2 },
];

const COMMON = AURAS[AURAS.length - 1];
const SAVE_KEY = "aura-rng-save-v1";
const ROLL_MS = 900;

const els = {
  stage: document.getElementById("stage"),
  ambient: document.getElementById("ambient"),
  shockwave: document.getElementById("shockwave"),
  mistFront: document.getElementById("mistFront"),
  rollBtn: document.getElementById("rollBtn"),
  autoToggle: document.getElementById("autoToggle"),
  equipToggle: document.getElementById("equipToggle"),
  soundBtn: document.getElementById("soundBtn"),
  resetBtn: document.getElementById("resetBtn"),
  auraName: document.getElementById("auraName"),
  auraRarity: document.getElementById("auraRarity"),
  auraSub: document.getElementById("auraSub"),
  mist: document.getElementById("mist"),
  characterWrap: document.getElementById("characterWrap"),
  particles: document.getElementById("particles"),
  statRolls: document.getElementById("statRolls"),
  statCommon: document.getElementById("statCommon"),
  statStreak: document.getElementById("statStreak"),
  commonCount: document.getElementById("commonCount"),
  status: document.getElementById("status"),
};

// Pick an aura: rarity checks rarest-style, Common is the guaranteed base result.
function rollAura() {
  return COMMON;
}

let save = loadSave();
let rolling = false;
let soundOn = true;
let audioCtx = null;

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        rolls: parsed.rolls | 0,
        common: parsed.common | 0,
        streak: parsed.streak | 0,
      };
    }
  } catch (e) { /* fresh save below */ }
  return { rolls: 0, common: 0, streak: 0 };
}

function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}

function renderStats() {
  els.statRolls.textContent = save.rolls;
  els.statCommon.textContent = save.common;
  els.statStreak.textContent = save.streak;
  els.commonCount.textContent = "×" + save.common;
}

function applyEquip() {
  const equipped = els.equipToggle.checked && save.common > 0;
  els.mist.classList.toggle("mist-equipped", equipped || rolling);
  if (els.mistFront) els.mistFront.classList.toggle("mist-equipped", equipped || rolling);
  if (els.stage) els.stage.classList.toggle("aura-on", equipped || rolling);
  els.characterWrap.classList.toggle("bobbing", equipped);
}

function playPop() {
  if (!soundOn) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.12);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  } catch (e) { /* sound is optional */ }
}

function burstParticles() {
  els.particles.innerHTML = "";
  for (let i = 0; i < 26; i++) {
    const p = document.createElement("span");
    p.className = "particle";
    const angle = (i / 26) * Math.PI * 2;
    const dist = 80 + Math.random() * 110;
    const size = 6 + Math.random() * 8;
    p.style.width = size + "px";
    p.style.height = size + "px";
    p.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    p.style.setProperty("--dy", Math.sin(angle) * dist - 50 + "px");
    p.style.animationDelay = Math.random() * 0.1 + "s";
    els.particles.appendChild(p);
  }
  window.setTimeout(() => { els.particles.innerHTML = ""; }, 1300);
  if (els.shockwave) {
    els.shockwave.classList.remove("go");
    void els.shockwave.offsetWidth; // restart the animation
    els.shockwave.classList.add("go");
  }
}

// Ambient dust motes drifting up through the stage light.
function spawnAmbientMotes() {
  if (!els.ambient || !els.ambient.appendChild) return;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;
  for (let i = 0; i < 24; i++) {
    const m = document.createElement("span");
    m.className = "mote";
    const size = 3 + Math.random() * 6;
    m.style.width = size + "px";
    m.style.height = size + "px";
    m.style.left = Math.random() * 96 + "%";
    m.style.setProperty("--sway", (Math.random() * 44 - 22) + "px");
    m.style.animationDuration = 7 + Math.random() * 8 + "s";
    m.style.animationDelay = -Math.random() * 12 + "s";
    els.ambient.appendChild(m);
  }
}

function roll() {
  if (rolling) return;
  rolling = true;
  els.rollBtn.disabled = true;
  els.rollBtn.textContent = "ROLLING…";
  els.mist.classList.add("rolling");
  if (els.mistFront) els.mistFront.classList.add("rolling");
  if (els.stage) els.stage.classList.add("rolling");
  els.auraName.classList.add("rolling");
  els.auraName.classList.remove("revealed");
  els.auraSub.textContent = "Rolling your luck…";

  // Slot-machine flicker: cycle odds numbers, then settle on the result.
  const flicker = window.setInterval(() => {
    const n = 1 + Math.floor(Math.random() * 24);
    els.auraRarity.textContent = "✦ 1 IN " + n + " ✦";
    els.auraName.textContent = "???";
  }, 60);

  window.setTimeout(() => {
    window.clearInterval(flicker);
    const aura = rollAura();

    save.rolls += 1;
    save.streak += 1;
    if (aura.id === "common") save.common += 1;
    persist();
    renderStats();

    els.auraName.textContent = aura.name.toUpperCase();
    els.auraRarity.textContent = "✦ " + aura.chanceText + " ✦";
    els.auraSub.textContent = "White mist wraps around you!";
    els.status.textContent = "You rolled " + aura.name + " (" + aura.chanceText.toLowerCase() + ")!";
    els.auraName.classList.remove("rolling");
    els.auraName.classList.add("revealed");
    els.mist.classList.remove("rolling");
    if (els.mistFront) els.mistFront.classList.remove("rolling");
    if (els.stage) els.stage.classList.remove("rolling");

    // First-ever Common auto-equips so the player sees the mist.
    if (save.common === 1) els.equipToggle.checked = true;
    applyEquip();
    burstParticles();
    playPop();

    rolling = false;
    els.rollBtn.disabled = false;
    els.rollBtn.textContent = "🎲 ROLL";
    if (els.autoToggle.checked) {
      window.setTimeout(() => { if (els.autoToggle.checked) roll(); }, 650);
    }
  }, ROLL_MS);
}

els.rollBtn.addEventListener("click", roll);
els.autoToggle.addEventListener("change", () => {
  els.status.textContent = els.autoToggle.checked ? "Auto-roll on — keep those rolls coming!" : "Auto-roll off.";
  if (els.autoToggle.checked) roll();
});
els.equipToggle.addEventListener("change", applyEquip);
els.soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  els.soundBtn.textContent = soundOn ? "🔊 Sound on" : "🔇 Sound off";
  els.soundBtn.setAttribute("aria-pressed", String(soundOn));
  if (soundOn) playPop();
});
els.resetBtn.addEventListener("click", () => {
  save = { rolls: 0, common: 0, streak: 0 };
  persist();
  renderStats();
  els.auraName.textContent = "COMMON";
  els.auraRarity.textContent = "✦ " + COMMON.chanceText + " ✦";
  els.auraSub.textContent = "Roll to reveal your aura";
  els.status.textContent = "Save reset. Press ROLL to try your luck!";
  applyEquip();
});

document.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.key === "r" || e.key === "R") {
    if (e.target && (e.target.tagName === "INPUT" && e.target.type !== "checkbox")) return;
    if (e.code === "Space") e.preventDefault();
    roll();
  }
});

// Initial state: show Common as a preview, mist appears once equipped/rolled.
spawnAmbientMotes();
renderStats();
applyEquip();
if (save.common > 0) {
  els.auraSub.textContent = "White mist wraps around you!";
  els.status.textContent = "Welcome back! You have Common ×" + save.common + ".";
}
