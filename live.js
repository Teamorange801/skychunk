// Gift Storm — TikTok LIVE gift game (browser side).
//
// How gifts reach this page:
//   TikTok LIVE ──(unofficial connector)──▶ gift-bridge/server.mjs ──Socket.IO──▶ here
// This file also works standalone as a rehearsal simulator (the buttons in the
// setup panel feed pretend gifts through exactly the same code path).
//
// Pure gift/roll maths lives at the top and is exported for Node tests;
// everything DOM-related is inside init() and only runs in a browser.
"use strict";

/* ------------------------------ pure logic ------------------------------- */

// Auras in ascending rank order. `weight` is the base roll weight at luck ×1;
// bigger gifts raise "luck", which multiplies the rarer weights.
const AURAS = [
  { id: "common",    name: "Common",    odds: "1 in 2",   weight: 62,  colors: ["#ffffff", "#bcd4f8"] },
  { id: "uncommon",  name: "Uncommon",  odds: "1 in 5",   weight: 22,  colors: ["#7dff9a", "#1fae5f"] },
  { id: "rare",      name: "Rare",      odds: "1 in 10",  weight: 10,  colors: ["#6ec3ff", "#2456ff"] },
  { id: "epic",      name: "Epic",      odds: "1 in 25",  weight: 4,   colors: ["#e08cff", "#8b2eff"] },
  { id: "legendary", name: "Legendary", odds: "1 in 67",  weight: 1.5, colors: ["#ffe27a", "#ff9500"] },
  { id: "mythic",    name: "Mythic",    odds: "1 in 200", weight: 0.5, colors: ["#ff8fd1", "#37e0ff"] },
];

// How many rolls a gift buys, from its TOTAL diamond value (streak final count
// included). Gift prices are read from the event itself — never hard-coded per
// gift name — so new/pricier TikTok gifts just work.
function rollsForDiamonds(totalDiamonds) {
  const td = Math.max(0, Number(totalDiamonds) || 0);
  if (td >= 10000) return 20;
  if (td >= 1000) return 12;
  if (td >= 100) return 8;
  if (td >= 50) return 5;
  if (td >= 10) return 3;
  if (td >= 5) return 2;
  return 1;
}

// Luck multiplier: 1💎→×1, 10💎→×2, 100💎→×3, 1,000💎→×4, 29,999💎→×5.
function luckForDiamonds(totalDiamonds) {
  const td = Math.max(0, Number(totalDiamonds) || 0);
  return 1 + Math.floor(Math.log10(td + 1));
}

// Guaranteed minimum aura rank for huge gifts (rank index into AURAS, or null).
function minRankForDiamonds(totalDiamonds) {
  const td = Math.max(0, Number(totalDiamonds) || 0);
  if (td >= 10000) return 4; // Legendary
  if (td >= 1000) return 3;  // Epic
  if (td >= 100) return 2;   // Rare
  return null;
}

// Visual/audio intensity tier for a gift.
function tierForDiamonds(totalDiamonds) {
  const td = Math.max(0, Number(totalDiamonds) || 0);
  if (td >= 1000) return { id: "legendary", label: "LEGENDARY SUPERNOVA", particles: 120, shake: true, flash: true };
  if (td >= 100) return { id: "epic", label: "EPIC STORM", particles: 70, shake: true, flash: false };
  if (td >= 50) return { id: "big", label: "BIG BURST", particles: 40, shake: false, flash: false };
  if (td >= 10) return { id: "pop", label: "POWER POP", particles: 22, shake: false, flash: false };
  return { id: "sparkle", label: "GIFT!", particles: 10, shake: false, flash: false };
}

function auraWeight(aura, luck) {
  const rank = AURAS.indexOf(aura);
  if (rank <= 0) return aura.weight;
  // Rarity compounds with luck: Mythic odds grow faster than Rare odds.
  return aura.weight * Math.min(30, Math.pow(luck, 0.75 + rank * 0.25));
}

function rollAura(luck, rng) {
  const random = typeof rng === "function" ? rng : Math.random;
  let total = 0;
  for (const aura of AURAS) total += auraWeight(aura, luck);
  let pick = random() * total;
  for (const aura of AURAS) {
    pick -= auraWeight(aura, luck);
    if (pick <= 0) return aura;
  }
  return AURAS[0];
}

// Roll `totalDiamonds`-worth of rolls. Returns the rolls, the best one, and
// whether the guaranteed-minimum rule had to upgrade the best roll.
function makeRolls(totalDiamonds, rng) {
  const luck = luckForDiamonds(totalDiamonds);
  const count = rollsForDiamonds(totalDiamonds);
  const rolls = [];
  for (let i = 0; i < count; i++) rolls.push(rollAura(luck, rng));
  let best = rolls[0];
  for (const aura of rolls) if (AURAS.indexOf(aura) > AURAS.indexOf(best)) best = aura;
  let forced = false;
  const minRank = minRankForDiamonds(totalDiamonds);
  if (minRank !== null && AURAS.indexOf(best) < minRank) {
    best = AURAS[minRank];
    rolls[0] = best;
    forced = true;
  }
  return { rolls, best, luck, forced };
}

// Normalise a gift in either connector shape into one internal shape:
//   modern (v2): { user:{id,displayId,nickname}, gift:{name,diamondCount,type}, repeatCount, repeatEnd:0|1 }
//   legacy (v1): { userId, uniqueId, nickname, giftName, diamondCount, giftType, repeatEnd:boolean }
function normalizeGift(data) {
  const d = data || {};
  const user = d.user || {};
  const gift = d.gift || {};
  const extended = d.extendedGiftInfo || {};
  const diamondCount =
    d.diamondCount ?? gift.diamondCount ?? gift.diamond_count ??
    extended.diamondCount ?? extended.diamond_count ?? null;
  const repeatCount = Math.max(1, Math.floor(Number(d.repeatCount) || 1));
  const repeatEndRaw = d.repeatEnd;
  const repeatEnd = repeatEndRaw === true || repeatEndRaw === 1 || repeatEndRaw === "1";
  const giftType = Number(d.giftType ?? gift.type ?? 2);
  const diamondCountKnown = diamondCount !== null && Number.isFinite(Number(diamondCount));
  // Unknown-cost gifts still count as a 1💎-each gift so nobody is short-changed.
  const effectiveDiamondCount = diamondCountKnown ? Number(diamondCount) : 1;
  return {
    userId: String(d.userId ?? user.id ?? user.userId ?? ""),
    uniqueId: String(d.uniqueId ?? user.displayId ?? user.uniqueId ?? ""),
    nickname: String(d.nickname ?? user.nickname ?? user.nickName ?? ""),
    giftName: String(d.giftName ?? gift.name ?? extended.name ?? "Gift"),
    giftId: d.giftId ?? gift.id ?? gift.gift_id ?? null,
    diamondCount: effectiveDiamondCount,
    diamondCountKnown,
    repeatCount,
    repeatEnd,
    giftType,
    totalDiamonds: Number(d.totalDiamonds ?? effectiveDiamondCount * repeatCount),
  };
}

function displayName(user) {
  if (!user) return "Someone";
  return user.nickname || user.uniqueId || user.userId || "Someone";
}

function playerKey(user) {
  return user.uniqueId || user.userId || user.nickname || "someone";
}

/* ------------------------------- browser --------------------------------- */

function init() {
  const params = new URLSearchParams(window.location.search);
  const overlay = params.has("overlay");
  if (overlay) document.body.classList.add("overlay");

  const $ = (id) => document.getElementById(id);
  const els = {
    stage: $("stage"), fx: $("fx"),
    viewerCount: $("viewerCount"), likeCount: $("likeCount"), diamondCount: $("diamondCount"),
    heroLevel: $("heroLevel"), powerNext: $("powerNext"), powerFill: $("powerFill"),
    heroWrap: $("heroWrap"), hero: $("hero"),
    revealCard: $("revealCard"), revealTier: $("revealTier"), revealAura: $("revealAura"),
    revealOdds: $("revealOdds"), revealFrom: $("revealFrom"), revealDetail: $("revealDetail"),
    giftBanner: $("giftBanner"), giftBannerIcon: $("giftBannerIcon"),
    giftBannerText: $("giftBannerText"), giftBannerMeta: $("giftBannerMeta"),
    leaderboard: $("leaderboard"), feed: $("feed"),
    bridgeDot: $("bridgeDot"), bridgeStatus: $("bridgeStatus"),
    tiktokDot: $("tiktokDot"), tiktokStatus: $("tiktokStatus"),
    status: $("status"), saveStatus: $("saveStatus"),
    connectForm: $("connectForm"), usernameInput: $("usernameInput"),
    connectBtn: $("connectBtn"), disconnectBtn: $("disconnectBtn"),
    simLikeBtn: $("simLikeBtn"), simFollowBtn: $("simFollowBtn"), rushToggle: $("rushToggle"),
    soundBtn: $("soundBtn"), resetBtn: $("resetBtn"),
    statGifts: $("statGifts"), statRolls: $("statRolls"), statBest: $("statBest"),
  };
  if (params.has("user")) els.usernameInput.value = params.get("user");

  /* ------------------------------ save/state ------------------------------ */
  const SAVE_KEY = "gift-storm-save-v1";
  let save = loadSave();
  let lastGifter = null; // {key, nickname, uniqueId} of the most recent gifter

  function loadSave() {
    const fresh = { totalDiamonds: 0, gifts: 0, rolls: 0, likes: 0, likeProgress: 0, viewers: null, players: {} };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fresh;
      const p = JSON.parse(raw);
      return {
        totalDiamonds: p.totalDiamonds | 0, gifts: p.gifts | 0, rolls: p.rolls | 0,
        likes: p.likes | 0, likeProgress: p.likeProgress | 0,
        viewers: typeof p.viewers === "number" ? p.viewers : null,
        players: (p.players && typeof p.players === "object") ? p.players : {},
      };
    } catch (e) { return fresh; }
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
  }

  function levelFor(diamonds) { return Math.floor(diamonds / 100) + 1; }

  function renderStats() {
    els.diamondCount.textContent = String(save.totalDiamonds);
    els.likeCount.textContent = String(save.likes);
    els.viewerCount.textContent = save.viewers === null ? "—" : String(save.viewers);
    const level = levelFor(save.totalDiamonds);
    els.heroLevel.textContent = "LV " + level;
    const into = save.totalDiamonds % 100;
    els.powerFill.style.width = into + "%";
    els.powerNext.textContent = (100 - into) + " TO LV " + (level + 1);
    els.statGifts.textContent = String(save.gifts);
    els.statRolls.textContent = String(save.rolls);
    let best = null;
    for (const p of Object.values(save.players)) {
      if (p.bestRank > (best === null ? -1 : best.bestRank)) best = p;
    }
    els.statBest.textContent = best && best.bestAura ? best.bestAura : "—";
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const top = Object.entries(save.players)
      .map(([key, p]) => ({ key, ...p }))
      .sort((a, b) => b.diamonds - a.diamonds)
      .slice(0, 5);
    els.leaderboard.textContent = "";
    if (top.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No gifts yet — be the first!";
      els.leaderboard.appendChild(li);
      return;
    }
    for (const p of top) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = p.nickname || p.uniqueId || p.key;
      const diamonds = document.createElement("span");
      diamonds.className = "lb-diamonds";
      diamonds.textContent = " [" + p.diamonds + " DIA]";
      const best = document.createElement("span");
      best.textContent = p.bestAura ? " · " + p.bestAura : "";
      li.append(name, diamonds, best);
      els.leaderboard.appendChild(li);
    }
  }

  /* ------------------------------ particles ------------------------------- */
  const ctx = els.fx.getContext("2d");
  let particles = [];
  let rafId = null;

  function resizeCanvas() {
    const rect = els.stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    els.fx.width = Math.max(1, Math.round(rect.width * dpr));
    els.fx.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  function spawnParticles(count, colors, power) {
    const rect = els.stage.getBoundingClientRect();
    const heroRect = els.heroWrap.getBoundingClientRect();
    const originX = heroRect.left - rect.left + heroRect.width / 2;
    const originY = heroRect.top - rect.top + heroRect.height * 0.35;
    const cap = 220;
    const room = Math.max(0, cap - particles.length);
    const n = Math.min(count, room);
    for (let i = 0; i < n; i++) {
      particles.push({
        x: originX + (Math.random() - 0.5) * rect.width * 0.35,
        y: originY + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * (3 + power * 6),
        vy: -(2 + Math.random() * (4 + power * 6)),
        size: 3 + Math.random() * (5 + power * 5),
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.25,
        life: 1,
        decay: 0.008 + Math.random() * 0.012,
      });
    }
    if (!rafId) tickParticles();
  }
  function tickParticles() {
    rafId = requestAnimationFrame(tickParticles);
    const rect = els.stage.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    particles = particles.filter((p) => p.life > 0);
    if (particles.length === 0) { cancelAnimationFrame(rafId); rafId = null; return; }
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.vx *= 0.985;
      p.rot += p.vr; p.life -= p.decay;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = 8;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.62);
      ctx.restore();
    }
  }

  /* -------------------------------- sound --------------------------------- */
  let soundOn = true;
  let audioCtx = null;
  let userGestured = false;
  // Browsers block AudioContext until a user gesture; stay silent (and keep
  // the console clean) until the streamer clicks/keys anywhere on the page.
  for (const evt of ["pointerdown", "keydown"]) {
    window.addEventListener(evt, () => { userGestured = true; ensureAudio(); }, { passive: true });
  }
  function ensureAudio() {
    if (!soundOn || !userGestured) return null;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function playTone(freq, when, dur, type) {
    const ac = audioCtx;
    if (!ac) return;
    const t = ac.currentTime + when;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  function playGiftSound(tierId, bestRank) {
    if (!ensureAudio()) return;
    const base = 440 + bestRank * 60;
    playTone(base, 0, 0.18);
    playTone(base * 1.25, 0.08, 0.18);
    if (tierId === "legendary" || tierId === "epic" || bestRank >= 3) {
      playTone(base * 1.5, 0.16, 0.22);
      playTone(base * 2, 0.24, 0.3, "triangle");
    }
    if (tierId === "legendary" || bestRank >= 4) playTone(base * 2.5, 0.34, 0.4, "triangle");
  }

  /* --------------------------- banner / feed ------------------------------ */
  function setBanner(icon, text, meta) {
    els.giftBannerIcon.textContent = icon;
    els.giftBannerText.textContent = text;
    els.giftBannerMeta.textContent = meta;
    els.giftBanner.classList.remove("pulse");
    void els.giftBanner.offsetWidth;
    els.giftBanner.classList.add("pulse");
  }

  function addFeed(text, kind) {
    if (kind === "chat" && overlay) return; // keep the stream view calm
    const li = document.createElement("li");
    if (kind) li.className = "feed-" + kind;
    li.textContent = text;
    els.feed.prepend(li);
    while (els.feed.children.length > 7) els.feed.lastElementChild.remove();
  }

  /* ------------------------------ reveal queue ---------------------------- */
  const revealQueue = [];
  let revealing = false;

  function enqueueReveal(job) {
    if (revealQueue.length > 30) { // gift flood: settle stats without ceremony
      settleJob(job, null);
      return;
    }
    revealQueue.push(job);
    if (!revealing) processQueue();
  }

  async function processQueue() {
    revealing = true;
    while (revealQueue.length > 0) {
      const job = revealQueue.shift();
      await revealJob(job);
    }
    revealing = false;
  }

  function delay(ms) { return new Promise((r) => window.setTimeout(r, ms)); }

  function creditPlayer(user, diamonds, rollsCount, best) {
    const key = playerKey(user);
    const p = save.players[key] || {
      nickname: user.nickname || "", uniqueId: user.uniqueId || "",
      diamonds: 0, gifts: 0, rolls: 0, bestRank: -1, bestAura: "",
    };
    if (user.nickname) p.nickname = user.nickname;
    if (user.uniqueId) p.uniqueId = user.uniqueId;
    p.diamonds += diamonds;
    p.rolls += rollsCount;
    const rank = AURAS.indexOf(best);
    if (rank > p.bestRank) { p.bestRank = rank; p.bestAura = best.name; }
    save.players[key] = p;
    return p;
  }

  // Stats-only settle (used when the reveal queue overflows).
  function settleJob(job, result) {
    const rolled = result || makeRolls(job.totalDiamonds || 0);
    if (job.kind === "gift") {
      save.gifts += 1;
      save.totalDiamonds += job.totalDiamonds || 0;
      creditPlayer(job.user, job.totalDiamonds || 0, rolled.rolls.length, rolled.best).gifts += 1;
    } else {
      creditPlayer(job.user, 0, rolled.rolls.length, rolled.best);
    }
    save.rolls += rolled.rolls.length;
    persist();
    renderStats();
  }

  async function revealJob(job) {
    let tier, result, tierLabel, detailBits;
    if (job.kind === "gift") {
      tier = tierForDiamonds(job.totalDiamonds);
      result = makeRolls(job.totalDiamonds);
      const gifter = job.user;
      lastGifter = { key: playerKey(gifter), nickname: gifter.nickname, uniqueId: gifter.uniqueId, userId: gifter.userId };
      save.gifts += 1;
      save.totalDiamonds += job.totalDiamonds;
      creditPlayer(gifter, job.totalDiamonds, result.rolls.length, result.best).gifts += 1;
      save.rolls += result.rolls.length;
      tierLabel = tier.label;
      detailBits = [
        "+" + result.rolls.length + (result.rolls.length === 1 ? " roll" : " rolls"),
        "luck x" + result.luck,
        job.totalDiamonds + (job.totalDiamonds === 1 ? " diamond" : " diamonds"),
      ];
      if (result.forced) detailBits.push("guaranteed " + result.best.name + "+");
      setBanner("◆",
        displayName(gifter) + " sent " + job.giftName + (job.repeatCount > 1 ? " x" + job.repeatCount : ""),
        job.totalDiamonds + " DIA = " + result.rolls.length + (result.rolls.length === 1 ? " roll" : " rolls"));
      addFeed(">> " + displayName(gifter) + " sent " + job.giftName + " x" + job.repeatCount + " (" + job.totalDiamonds + " DIA)", "gift");
    } else if (job.kind === "follow") {
      tier = tierForDiamonds(1);
      result = makeRolls(1);
      creditPlayer(job.user, 0, result.rolls.length, result.best);
      save.rolls += result.rolls.length;
      tierLabel = "NEW FOLLOWER BONUS";
      detailBits = ["+1 roll", "thanks for following!"];
      setBanner("+", displayName(job.user) + " followed!", "+1 bonus roll");
      addFeed(">> " + displayName(job.user) + " followed the LIVE", "follow");
    } else { // hype: 100 likes
      tier = tierForDiamonds(1);
      result = makeRolls(1);
      creditPlayer(job.user, 0, result.rolls.length, result.best);
      save.rolls += result.rolls.length;
      tierLabel = "HYPE BONUS — 100 LIKES!";
      detailBits = ["+1 roll", "keep tapping that screen!"];
      setBanner("♥", "100 likes! Bonus roll for " + displayName(job.user), "+1 roll");
      addFeed(">> Hype bonus roll triggered by likes", "like");
    }

    persist();
    renderStats();

    const best = result.best;
    const rank = AURAS.indexOf(best);
    els.stage.style.setProperty("--aura1", best.colors[0]);
    els.stage.style.setProperty("--aura2", best.colors[1]);
    els.stage.style.setProperty("--aura", best.colors[0]);
    els.stage.classList.toggle("aura-strong", rank >= 3);
    els.revealTier.textContent = tierLabel;
    els.revealAura.textContent = best.name.toUpperCase();
    els.revealOdds.textContent = "✦ " + best.odds.toUpperCase() + " ✦" +
      (result.rolls.length > 1 ? " · best of " + result.rolls.length + " rolls" : "");
    els.revealFrom.textContent = job.fromText || "";
    els.revealDetail.textContent = detailBits.join(" • ");
    els.revealCard.classList.add("show");

    els.hero.classList.remove("wrap-burst");
    void els.hero.offsetWidth;
    els.hero.classList.add("wrap-burst");
    spawnParticles(tier.particles, best.colors.concat(["#ffffff", "#ffd75e"]), Math.min(3, 0.6 + rank * 0.5));
    if (tier.shake) {
      els.stage.classList.remove("shake"); void els.stage.offsetWidth; els.stage.classList.add("shake");
    }
    if (tier.flash) {
      els.stage.classList.remove("legendary-flash"); void els.stage.offsetWidth; els.stage.classList.add("legendary-flash");
    }
    playGiftSound(tier.id, rank);

    await delay(tier.id === "legendary" || tier.id === "epic" ? 2100 : 1500);
    els.revealCard.classList.remove("show");
    await delay(180);
  }

  /* --------------------------- event handling ----------------------------- */
  function handleGift(data) {
    const g = normalizeGift(data);
    const user = { userId: g.userId, uniqueId: g.uniqueId, nickname: g.nickname };
    if (g.giftType === 1 && !g.repeatEnd) {
      // Streak still running: show progress only, reward lands on repeatEnd
      // with the final cumulative count (counting updates would overpay).
      setBanner("◆", displayName(user) + " is sending " + g.giftName + " x" + g.repeatCount + "...",
        g.diamondCount + " DIA EACH");
      spawnParticles(4, ["#ffd75e", "#ffffff"], 0.3);
      return;
    }
    enqueueReveal({
      kind: "gift", user, giftName: g.giftName, repeatCount: g.repeatCount,
      totalDiamonds: g.totalDiamonds,
      fromText: displayName(user) + " sent " + g.giftName + " ×" + g.repeatCount,
    });
  }

  function handleLike(data) {
    const d = data || {};
    const total = d.totalLikeCount ?? d.total;
    const count = Math.max(0, Math.floor(Number(d.likeCount ?? d.count) || 0));
    if (typeof total === "number" && Number.isFinite(total) && total > 0) {
      save.likes = Math.max(save.likes, total);
    } else {
      save.likes += count;
    }
    save.likeProgress += count;
    while (save.likeProgress >= 100) {
      save.likeProgress -= 100;
      const user = lastGifter
        ? { userId: lastGifter.userId || "", uniqueId: lastGifter.uniqueId || "", nickname: lastGifter.nickname || "" }
        : { userId: "", uniqueId: "", nickname: "Hype train" };
      enqueueReveal({ kind: "hype", user, totalDiamonds: 0, fromText: "100 likes → bonus roll for " + displayName(user) });
    }
    persist();
    renderStats();
  }

  function handleFollow(data) {
    const d = data || {};
    const u = d.user || {};
    const user = {
      userId: String(d.userId ?? u.id ?? ""),
      uniqueId: String(d.uniqueId ?? u.displayId ?? ""),
      nickname: String(d.nickname ?? u.nickname ?? ""),
    };
    enqueueReveal({ kind: "follow", user, totalDiamonds: 0, fromText: displayName(user) + " followed — bonus roll!" });
  }

  function handleChat(data) {
    const d = data || {};
    const u = d.user || {};
    const name = displayName({
      nickname: String(d.nickname ?? u.nickname ?? ""),
      uniqueId: String(d.uniqueId ?? u.displayId ?? ""),
    });
    const text = String(d.comment ?? d.content ?? "");
    if (text) addFeed(name + ": " + text, "chat");
  }

  function handleEvent(data) {
    if (!data || typeof data !== "object") return;
    switch (data.type) {
      case "gift": handleGift(data); break;
      case "like": handleLike(data); break;
      case "follow": handleFollow(data); break;
      case "chat": handleChat(data); break;
      case "share": {
        const u = data.user || {};
        addFeed(">> " + displayName({ nickname: String(data.nickname ?? u.nickname ?? ""), uniqueId: String(data.uniqueId ?? u.displayId ?? "") }) + " shared the stream", "share");
        break;
      }
      case "roomUser": {
        const v = data.viewerCount ?? data.total ?? data.totalUser;
        if (typeof v === "number" && Number.isFinite(v)) { save.viewers = v; persist(); renderStats(); }
        break;
      }
      case "status": handleBridgeStatus(data); break;
      default: break;
    }
  }

  /* --------------------------- bridge (real TikTok) ----------------------- */
  let socket = null;
  const bridgeBase = params.get("bridge") ||
    ((window.location.protocol === "http:" && (window.location.port === "3000" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"))
      ? window.location.origin
      : "http://localhost:3000");

  function setStatus(dotEl, textEl, state, text) {
    dotEl.className = "dot" + (state ? " " + state : "");
    textEl.textContent = text;
  }

  function handleBridgeStatus(data) {
    const d = data || {};
    if (d.tiktokConnected !== undefined) {
      if (d.tiktokConnected) {
        setStatus(els.tiktokDot, els.tiktokStatus, "on",
          "connected to @" + (d.username || "") + " (LIVE)");
      } else if (d.state === "connecting") {
        setStatus(els.tiktokDot, els.tiktokStatus, "warn", "connecting…");
      } else {
        setStatus(els.tiktokDot, els.tiktokStatus, "", d.message || "not connected");
      }
    }
    if (d.message && !d.tiktokConnected) els.status.textContent = d.message;
  }

  function loadScript(src) {
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  async function connectBridge() {
    let ok = await loadScript(bridgeBase + "/socket.io/socket.io.js");
    if (!ok || typeof window.io !== "function") {
      ok = await loadScript("https://cdn.socket.io/4.8.1/socket.io.min.js");
    }
    if (!ok || typeof window.io !== "function") {
      setStatus(els.bridgeDot, els.bridgeStatus, "", "demo mode (bridge client failed to load)");
      return;
    }
    socket = window.io(bridgeBase, {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 4,
      timeout: 4000,
    });
    socket.on("connect", () => {
      setStatus(els.bridgeDot, els.bridgeStatus, "on", "connected (" + bridgeBase + ")");
      els.status.textContent = "Bridge connected. Connect your TikTok @username above, or rehearse with the simulator.";
    });
    socket.on("disconnect", () => {
      setStatus(els.bridgeDot, els.bridgeStatus, "warn", "bridge disconnected — demo mode still works");
      setStatus(els.tiktokDot, els.tiktokStatus, "", "not connected");
    });
    socket.on("connect_error", () => {
      setStatus(els.bridgeDot, els.bridgeStatus, "", "demo mode (no bridge found — see docs/tiktok-live.md)");
    });
    socket.on("event", handleEvent);
    socket.on("bridgeStatus", handleBridgeStatus);
  }

  function sanitizeUsername(raw) {
    let name = String(raw || "").trim();
    const urlMatch = name.match(/@([\w.\-]+)/);
    if (urlMatch) name = urlMatch[1];
    return name.replace(/^@/, "").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 24);
  }

  function postToBridge(path, body) {
    return fetch(bridgeBase + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  els.connectForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = sanitizeUsername(els.usernameInput.value);
    if (!username) { els.status.textContent = "Type your TikTok @username first."; return; }
    els.usernameInput.value = "@" + username;
    setStatus(els.tiktokDot, els.tiktokStatus, "warn", "connecting…");
    try {
      if (socket && socket.connected) {
        socket.emit("connect:tiktok", { username });
      } else {
        const res = await postToBridge("/api/connect", { username });
        if (!res.ok) throw new Error("bridge HTTP " + res.status);
      }
      els.status.textContent = "Asking the bridge to join @" + username + " — you must already be LIVE for this to succeed.";
    } catch (err) {
      setStatus(els.tiktokDot, els.tiktokStatus, "", "not connected");
      els.status.textContent = "Could not reach the bridge at " + bridgeBase + ". Start it with: cd gift-bridge && npm install && npm start -- @" + username + " — or just rehearse in demo mode.";
    }
  });

  els.disconnectBtn.addEventListener("click", async () => {
    try {
      if (socket && socket.connected) socket.emit("disconnect:tiktok");
      else await postToBridge("/api/disconnect", {});
    } catch (e) { /* demo mode: nothing to disconnect */ }
    setStatus(els.tiktokDot, els.tiktokStatus, "", "not connected");
    els.status.textContent = "Disconnected from TikTok LIVE in the bridge. Demo mode still works.";
  });

  /* ------------------------------ simulator ------------------------------- */
  const SIM_PRESETS = {
    rose:   { giftName: "Rose",   diamondCount: 1 },
    tiktok: { giftName: "TikTok", diamondCount: 5 },
    heart:  { giftName: "Heart",  diamondCount: 25 },
    gem:    { giftName: "Gem",    diamondCount: 100 },
    galaxy: { giftName: "Galaxy", diamondCount: 1000 },
    lion:   { giftName: "Lion",   diamondCount: 29999 },
  };
  const SIM_NAMES = [
    ["skyfan_07", "SkyFan"], ["moon.bubbles", "Moon Bubbles"], ["kai_gaming", "Kai"],
    ["luna.wav", "Luna"], ["prompt_sam", "Sam"], ["nova_plays", "Nova"],
    ["cozy.milo", "Milo"], ["zara.tt", "Zara"],
  ];
  function randomSimUser() {
    const [uniqueId, nickname] = SIM_NAMES[Math.floor(Math.random() * SIM_NAMES.length)];
    return { userId: "sim-" + uniqueId, uniqueId, nickname };
  }
  function simulateGift(preset) {
    ensureAudio();
    const u = randomSimUser();
    handleEvent({
      type: "gift", ...u,
      giftName: preset.giftName, diamondCount: preset.diamondCount,
      repeatCount: 1, giftType: 2, repeatEnd: true,
    });
  }

  document.querySelectorAll("[data-sim]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = SIM_PRESETS[btn.getAttribute("data-sim")];
      if (preset) simulateGift(preset);
    });
  });

  els.simLikeBtn.addEventListener("click", () => {
    ensureAudio();
    const u = randomSimUser();
    handleEvent({ type: "like", ...u, likeCount: 100 });
  });
  els.simFollowBtn.addEventListener("click", () => {
    ensureAudio();
    handleEvent({ type: "follow", ...randomSimUser() });
  });

  let rushTimer = null;
  function stopRush() { if (rushTimer) { clearTimeout(rushTimer); rushTimer = null; } }
  function scheduleRush() {
    stopRush();
    const keys = Object.keys(SIM_PRESETS).filter((k) => k !== "lion" && k !== "galaxy");
    const key = keys[Math.floor(Math.random() * keys.length)];
    rushTimer = window.setTimeout(() => {
      simulateGift(SIM_PRESETS[key]);
      if (els.rushToggle.checked) scheduleRush();
    }, 1800 + Math.random() * 2400);
  }
  els.rushToggle.addEventListener("change", () => {
    if (els.rushToggle.checked) scheduleRush(); else stopRush();
  });

  els.soundBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    els.soundBtn.textContent = soundOn ? "Sound: ON" : "Sound: OFF";
    els.soundBtn.setAttribute("aria-pressed", String(soundOn));
    if (soundOn) ensureAudio();
  });

  els.resetBtn.addEventListener("click", () => {
    save = loadSaveEmpty();
    persist();
    renderStats();
    els.feed.textContent = "";
    setBanner(">", "Waiting for the first gift...", "ROSE x1 = 1 ROLL");
    els.status.textContent = "Session reset. Send a pretend gift to start again!";
  });
  function loadSaveEmpty() {
    return { totalDiamonds: 0, gifts: 0, rolls: 0, likes: 0, likeProgress: 0, viewers: null, players: {} };
  }

  /* --------------------------------- boot --------------------------------- */
  renderStats();
  persist();
  connectBridge();
  if (params.has("demo")) {
    els.rushToggle.checked = true;
    scheduleRush();
  }
  if (overlay) els.status.textContent = "Overlay mode: this exact view is what viewers see.";
}

// Exports for Node-based tests; in the browser only init() runs.
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    AURAS, rollsForDiamonds, luckForDiamonds, minRankForDiamonds,
    tierForDiamonds, rollAura, makeRolls, normalizeGift,
  };
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
