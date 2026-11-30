"use strict";
/* =====================================================================
   SOLSTICE CLASH — an original two-player festival fighting game.
   Two guardians duel on a lantern-lit rooftop at dusk.
   One classic script: no modules, no network, no external assets.
   Art is drawn with canvas calls; sound is synthesised with WebAudio.
   ===================================================================== */

// ---------- constants ----------
const W = 960;
const H = 540;
const GROUND = 468;            // feet line for both fighters
const GRAV = 0.85;
const ROUND_TIME = 60;         // seconds per round
const WIN_ROUNDS = 2;          // first to 2 round wins takes the match
const METER_MAX = 100;
const METER_START = 25;
const SPECIAL_COST = 50;
const STAGE_LEFT = 36;
const STAGE_RIGHT = 924;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---------- tiny synth (WebAudio) ----------
let AC = null;
function audio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { AC = null; }
  }
  if (AC && AC.state === "suspended") AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slideTo) {
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type || "square";
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(vol || 0.08, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(ac.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noiseBurst(dur, vol, freq) {
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime;
  const len = Math.max(1, (ac.sampleRate * dur) | 0);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq || 900;
  const g = ac.createGain(); g.gain.value = vol || 0.12;
  src.connect(f); f.connect(g); g.connect(ac.destination);
  src.start(t);
}
const sfx = {
  swing:  () => tone(620, 0.09, "sawtooth", 0.035, 140),
  swingH: () => tone(340, 0.14, "sawtooth", 0.05, 90),
  hit:    () => { noiseBurst(0.09, 0.16, 800); tone(160, 0.09, "square", 0.07, 60); },
  hitH:   () => { noiseBurst(0.16, 0.22, 520); tone(110, 0.16, "square", 0.1, 40); },
  guard:  () => { noiseBurst(0.05, 0.08, 2400); tone(880, 0.05, "triangle", 0.05); },
  jump:   () => tone(280, 0.14, "sine", 0.06, 560),
  bolt:   () => tone(980, 0.22, "sine", 0.07, 240),
  dash:   () => noiseBurst(0.18, 0.07, 1400),
  ko:     () => { tone(70, 0.7, "sawtooth", 0.16, 32); noiseBurst(0.5, 0.14, 300); },
  blip:   () => tone(660, 0.06, "square", 0.05),
  bell:   () => { tone(1175, 0.5, "sine", 0.09); tone(1568, 0.4, "sine", 0.05); },
};

// ---------- input ----------
const keys = {};
const prevKeys = {};
const GAME_CODES = [
  "KeyA", "KeyD", "KeyW", "KeyS", "KeyF", "KeyG", "KeyH", "KeyM",
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
  "KeyK", "KeyL", "KeyO", "Enter",
];
addEventListener("keydown", (e) => {
  if (GAME_CODES.indexOf(e.code) >= 0) e.preventDefault();
  keys[e.code] = true;
  audio(); // unlock audio on first gesture
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
function down(code) { return !!keys[code]; }
function pressed(code) { return !!keys[code] && !prevKeys[code]; }

// ---------- fighter definitions ----------
const BARA_DEF = {
  name: "BARA", title: "the Ember Brawler", kind: "bara",
  speed: 3.4, jumpVel: -14.5, width: 46, height: 118,
  main: "#e2483d", dark: "#8f2318", light: "#ffb37a", accent: "#ffcf4d",
  skin: "#f2c79b", hair: "#3a1408",
};
const SORA_DEF = {
  name: "SORA", title: "the Gale Dancer", kind: "sora",
  speed: 3.9, jumpVel: -15.2, width: 42, height: 122,
  main: "#2f9fd8", dark: "#14507e", light: "#aee6ff", accent: "#7df0ff",
  skin: "#ffe3c2", hair: "#123a5e",
};

// Move tables. Frames are at 60 fps. range = reach in px from the
// attacker's front edge; the HUD and the in-game reach arc both read it.
function moveSet(kind) {
  if (kind === "bara") {
    return {
      light:   { name: "Lantern Jab",        startup: 5,  active: 6,  recovery: 9,  range: 64, dmg: 5,  cost: 0 },
      heavy:   { name: "Kiln Fist",          startup: 12, active: 7,  recovery: 16, range: 82, dmg: 11, cost: 0 },
      special: { name: "Ember Rush Uppercut", startup: 9, active: 16, recovery: 20, range: 96, dmg: 14, cost: SPECIAL_COST, dash: true },
    };
  }
  return {
    light:   { name: "Ribbon Flick",    startup: 4,  active: 6, recovery: 8,  range: 86,  dmg: 4,  cost: 0 },
    heavy:   { name: "Gale Ribbon Arc", startup: 11, active: 8, recovery: 15, range: 118, dmg: 9,  cost: 0 },
    special: { name: "Wind Bolt",       startup: 10, active: 6, recovery: 18, range: 0,   dmg: 10, cost: SPECIAL_COST, projectile: true },
  };
}

const P1_KEYS = { left: "KeyA", right: "KeyD", jump: "KeyW", guard: "KeyS", light: "KeyF", heavy: "KeyG", special: "KeyH" };
const P2_KEYS = { left: "ArrowLeft", right: "ArrowRight", jump: "ArrowUp", guard: "ArrowDown", light: "KeyK", heavy: "KeyL", special: "KeyO" };
const P1_LABELS = { light: "F", heavy: "G", special: "H" };
const P2_LABELS = { light: "K", heavy: "L", special: "O" };

// ---------- fighter factory ----------
function makeFighter(def, x, facing, controls, labels) {
  return {
    def: def,
    x: x, y: GROUND, vx: 0, vy: 0,
    facing: facing,
    hp: 100, meter: METER_START,
    state: "idle",           // idle | attack | hitstun | ko | win
    stateT: 0,
    stunFor: 0,
    move: null, moveKey: null, moveT: 0, moveStruck: false, moveSpawned: false,
    onGround: true,
    roundsWon: 0,
    controls: controls, labels: labels,
    isCPU: false,
    ai: { state: "approach", t: 0 },
    flash: 0,                 // white hit-flash frames remaining
    ghostHp: 100,             // lagging damage bar
    walkPhase: 0,
  };
}

var p1 = makeFighter(BARA_DEF, 300, 1, P1_KEYS, P1_LABELS);
var p2 = makeFighter(SORA_DEF, 660, -1, P2_KEYS, P2_LABELS);
var projectiles = [];
var particles = [];
var floaters = [];

var game = {
  screen: "title",      // title | intro | fight | roundEnd | matchEnd
  mode: "solo",         // solo (P2 = CPU) | versus
  round: 1,
  timer: ROUND_TIME,
  introT: 0,
  endT: 0,
  hitstop: 0,
  shake: 0,
  timeScale: 1,
  slowT: 0,
  koLoser: null,
  roundWinner: null,    // fighter object, or null for a draw
  matchWinner: null,
  banner: "",
  fightFlash: 0,
  frame: 0,
};

// ---------- scenery state: lanterns ----------
const hangingLanterns = [];
const driftLanterns = [];
(function initLanterns() {
  const cols = ["#ff9d5c", "#ffd97a", "#ff7a6b", "#aee6ff", "#ffc4e1"];
  for (let i = 0; i < 9; i++) {
    hangingLanterns.push({
      x: 70 + i * 102 + ((i * 37) % 23),
      wireY: 26 + ((i * 29) % 40),
      len: 26 + ((i * 17) % 30),
      r: 11 + ((i * 13) % 6),
      color: cols[i % cols.length],
      sway: i * 1.37,
    });
  }
  for (let i = 0; i < 7; i++) {
    driftLanterns.push({
      x: (i * 149 + 60) % W,
      y: 120 + ((i * 83) % 240),
      r: 7 + ((i * 7) % 5),
      color: cols[(i + 2) % cols.length],
      sp: 0.22 + ((i * 11) % 10) / 40,
      ph: i * 2.1,
    });
  }
})();

// ---------- match / round flow ----------
function resetFighter(f, x, facing) {
  f.x = x; f.y = GROUND; f.vx = 0; f.vy = 0;
  f.facing = facing;
  f.hp = 100; f.ghostHp = 100; f.meter = METER_START;
  f.state = "idle"; f.stateT = 0;
  f.move = null; f.moveKey = null; f.moveT = 0;
  f.moveStruck = false; f.moveSpawned = false;
  f.onGround = true; f.flash = 0;
  f.ai.state = "approach"; f.ai.t = 0;
}

function startMatch() {
  p1.roundsWon = 0;
  p2.roundsWon = 0;
  game.round = 1;
  game.matchWinner = null;
  p2.isCPU = game.mode === "solo";
  startRound();
}

function startRound() {
  resetFighter(p1, 300, 1);
  resetFighter(p2, 660, -1);
  projectiles = [];
  particles = [];
  floaters = [];
  game.timer = ROUND_TIME;
  game.screen = "intro";
  game.introT = 0;
  game.hitstop = 0;
  game.shake = 0;
  game.timeScale = 1;
  game.slowT = 0;
  game.koLoser = null;
  game.roundWinner = null;
  game.fightFlash = 0;
}

function endRound(winner) {
  game.roundWinner = winner;
  if (winner) winner.roundsWon += 1;
  game.screen = "roundEnd";
  game.endT = 0;
  if (winner && winner.state !== "ko") winner.state = "win";
  sfx.bell();
}

function finishMatchIfDecided() {
  if (p1.roundsWon >= WIN_ROUNDS || p2.roundsWon >= WIN_ROUNDS) {
    game.matchWinner = p1.roundsWon > p2.roundsWon ? p1 : p2;
    game.screen = "matchEnd";
    return true;
  }
  return false;
}

// ---------- combat ----------
function startMove(f, key) {
  if (f.state !== "idle") return false;
  const mv = moveSet(f.def.kind)[key];
  if (!mv) return false;
  if (mv.cost > 0) {
    if (f.meter < mv.cost) return false;
    f.meter -= mv.cost;
  }
  f.state = "attack";
  f.move = mv;
  f.moveKey = key;
  f.moveT = 0;
  f.moveStruck = false;
  f.moveSpawned = false;
  if (key === "heavy") sfx.swingH(); else if (key === "light") sfx.swing();
  if (mv.dash) sfx.dash();
  return true;
}

function bodyRect(f) {
  return {
    l: f.x - f.def.width / 2,
    r: f.x + f.def.width / 2,
    t: f.y - f.def.height,
    b: f.y,
  };
}

function isGuarding(f, foe) {
  if (f.state !== "idle" || !f.onGround) return false;
  if (down(f.controls.guard)) return true;
  // holding away from the opponent also guards
  if (foe.x > f.x && down(f.controls.left)) return true;
  if (foe.x < f.x && down(f.controls.right)) return true;
  return false;
}

function spawnSparks(x, y, color, n, power) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (0.6 + Math.random() * 2.6) * (power || 1);
    particles.push({
      x: x, y: y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
      life: 14 + Math.random() * 12, t: 0,
      color: color, r: 1.4 + Math.random() * 2.2,
    });
  }
}

function addFloater(x, y, text, color, size) {
  floaters.push({ x: x, y: y, text: text, color: color, size: size || 17, t: 0, life: 46 });
}

function applyHit(att, def, mv) {
  const foe = def;
  const guarded = foe.isCPU ? cpuGuardCheck(foe, att) : isGuarding(foe, att);
  const midY = foe.y - foe.def.height * 0.58;
  if (guarded) {
    const chip = Math.max(1, Math.min(3, Math.round(mv.dmg * 0.25)));
    foe.hp = Math.max(1, foe.hp - chip); // chip can never kill
    foe.vx = att.facing * (1.2 + mv.dmg * 0.08);
    foe.meter = Math.min(METER_MAX, foe.meter + 4);
    att.meter = Math.min(METER_MAX, att.meter + 2);
    spawnSparks(foe.x - att.facing * foe.def.width * 0.4, midY, "#ffe9a8", 7, 0.8);
    addFloater(foe.x, foe.y - foe.def.height - 14, "GUARD -" + chip, "#ffe9a8", 13);
    game.shake = Math.max(game.shake, 2);
    sfx.guard();
    return;
  }
  const dmg = mv.dmg;
  foe.hp = Math.max(0, foe.hp - dmg);
  foe.flash = 5;
  foe.state = "hitstun";
  foe.stateT = 0;
  foe.stunFor = 7 + dmg;
  foe.move = null; foe.moveKey = null;
  foe.vx = att.facing * (1.6 + dmg * 0.42);
  if (dmg >= 11 && foe.onGround) foe.vy = -3.6; // heavies pop the victim up a little
  att.meter = Math.min(METER_MAX, att.meter + dmg);
  foe.meter = Math.min(METER_MAX, foe.meter + Math.ceil(dmg * 0.7));
  spawnSparks(foe.x - att.facing * foe.def.width * 0.3, midY, att.def.accent, 12 + dmg, 1 + dmg * 0.05);
  addFloater(foe.x, foe.y - foe.def.height - 16, "-" + dmg, dmg >= 11 ? "#ffcf4d" : "#ffffff", dmg >= 11 ? 21 : 16);
  game.shake = Math.max(game.shake, dmg >= 11 ? 7 : 4);
  game.hitstop = dmg >= 11 ? 5 : 3;
  if (dmg >= 11) sfx.hitH(); else sfx.hit();
  if (foe.hp <= 0) doKO(att, foe);
}

function cpuGuardCheck(f, att) {
  // The CPU guards through its AI state rather than held keys.
  return f.isCPU && f.state === "idle" && f.ai.state === "guard" && f.onGround;
}

function doKO(winner, loser) {
  loser.hp = 0;
  loser.state = "ko";
  loser.stateT = 0;
  loser.vx = winner.facing * 5.2;
  loser.vy = -6.5;
  game.koLoser = loser;
  game.timeScale = 0.22;      // slow motion
  game.slowT = 95;
  game.shake = 12;
  spawnSparks(loser.x, loser.y - loser.def.height * 0.6, "#ffffff", 30, 1.8);
  sfx.ko();
}

function spawnProjectile(f) {
  const mv = f.move;
  projectiles.push({
    x: f.x + f.facing * (f.def.width / 2 + 12),
    y: f.y - f.def.height * 0.62,
    vx: f.facing * 7.4,
    owner: f,
    dmg: mv.dmg,
    r: 11,
    t: 0,
    life: 130,
  });
  sfx.bolt();
}

function updateProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.t += 1;
    pr.x += pr.vx;
    particles.push({
      x: pr.x - pr.vx * 0.6, y: pr.y + (Math.random() * 8 - 4),
      vx: -pr.vx * 0.08, vy: 0, life: 12, t: 0, color: "#7df0ff", r: 2.4,
    });
    const foe = pr.owner === p1 ? p2 : p1;
    const r = bodyRect(foe);
    const hit = foe.state !== "ko" &&
      pr.x + pr.r > r.l && pr.x - pr.r < r.r &&
      pr.y + pr.r > r.t && pr.y - pr.r < r.b;
    if (hit) {
      applyHit(pr.owner, foe, { dmg: pr.dmg, name: "Wind Bolt" });
      projectiles.splice(i, 1);
      continue;
    }
    if (pr.x < -30 || pr.x > W + 30 || pr.t > pr.life) projectiles.splice(i, 1);
  }
}

// ---------- per-fighter update ----------
function fighterInput(f, foe) {
  const c = f.controls;
  if (f.state !== "idle") return;
  // attacks (edge-triggered)
  if (pressed(c.light)) { startMove(f, "light"); return; }
  if (pressed(c.heavy)) { startMove(f, "heavy"); return; }
  if (pressed(c.special)) { startMove(f, "special"); return; }
  // jump
  if (pressed(c.jump) && f.onGround) {
    f.vy = f.def.jumpVel;
    f.onGround = false;
    sfx.jump();
  }
  // horizontal movement (ground + air control)
  let mvx = 0;
  if (down(c.left)) mvx -= 1;
  if (down(c.right)) mvx += 1;
  const sp = f.def.speed * (f.onGround ? 1 : 0.82);
  f.vx = mvx * sp;
  if (mvx !== 0) f.walkPhase += 0.22;
}

function cpuThink(f, foe) {
  const ai = f.ai;
  ai.t -= 1;
  const dist = Math.abs(foe.x - f.x);
  const myMoves = moveSet(f.def.kind);
  const reach = myMoves.light.range + f.def.width / 2;
  if (ai.t <= 0) {
    const r = Math.random();
    if (foe.state === "attack" && dist < 190 && r < 0.55) {
      ai.state = "guard"; ai.t = 22 + (Math.random() * 14 | 0);
    } else if (f.meter >= SPECIAL_COST && dist < 320 && r < 0.5) {
      ai.state = "special"; ai.t = 10;
    } else if (dist > reach + 26) {
      ai.state = r < 0.24 ? "jumpin" : "approach";
      ai.t = 26 + (Math.random() * 20 | 0);
    } else {
      ai.state = "strike"; ai.t = 12;
    }
  }
  if (f.state !== "idle") return;
  if (ai.state === "approach") {
    f.vx = (foe.x > f.x ? 1 : -1) * f.def.speed;
    f.walkPhase += 0.22;
  } else if (ai.state === "jumpin") {
    f.vx = (foe.x > f.x ? 1 : -1) * f.def.speed;
    if (f.onGround && Math.random() < 0.09) {
      f.vy = f.def.jumpVel; f.onGround = false; sfx.jump();
    }
  } else if (ai.state === "strike") {
    f.vx = 0;
    if (dist <= reach + 14) {
      startMove(f, Math.random() < 0.62 ? "light" : "heavy");
      ai.t = 16;
    } else {
      ai.state = "approach";
    }
  } else if (ai.state === "special") {
    f.vx = 0;
    startMove(f, "special");
    ai.state = "approach"; ai.t = 30;
  } else if (ai.state === "guard") {
    f.vx = 0; // cpuGuardCheck reads this state
  }
}

function updateFighter(f, foe) {
  f.stateT += 1;
  if (f.flash > 0) f.flash -= 1;

  if (f.state === "attack" && f.move) {
    const mv = f.move;
    f.moveT += 1;
    const activeStart = mv.startup;
    const activeEnd = mv.startup + mv.active;
    const total = mv.startup + mv.active + mv.recovery;
    // Bara's special dashes forward during its active frames
    if (mv.dash && f.moveT >= activeStart && f.moveT < activeEnd) {
      f.vx = f.facing * 6.4;
    } else if (f.onGround) {
      f.vx = 0;
    }
    if (f.moveT >= activeStart && f.moveT < activeEnd) {
      if (mv.projectile) {
        if (!f.moveSpawned) { spawnProjectile(f); f.moveSpawned = true; }
      } else if (!f.moveStruck) {
        // melee hit test: front edge sweeping out to range
        const front = f.x + f.facing * (f.def.width / 2);
        const tip = front + f.facing * mv.range;
        const r = bodyRect(foe);
        const lo = Math.min(front, tip), hi = Math.max(front, tip);
        const overlapX = r.r > lo && r.l < hi;
        const myTop = f.y - f.def.height, myBot = f.y;
        const overlapY = r.b > myTop - 26 && r.t < myBot + 10;
        if (overlapX && overlapY && foe.state !== "ko") {
          f.moveStruck = true;
          applyHit(f, foe, mv);
        }
      }
    }
    if (f.moveT >= total) {
      f.state = "idle";
      f.move = null; f.moveKey = null; f.moveT = 0;
    }
  } else if (f.state === "hitstun") {
    if (f.onGround) f.vx *= 0.86;
    if (f.stateT >= f.stunFor) { f.state = "idle"; f.stateT = 0; }
  } else if (f.state === "ko") {
    if (f.onGround) f.vx *= 0.9;
  }

  // physics
  f.x += f.vx;
  f.y += f.vy;
  if (!f.onGround || f.vy < 0) f.vy += GRAV;
  if (f.y >= GROUND) {
    f.y = GROUND; f.vy = 0; f.onGround = true;
  } else if (f.y < GROUND) {
    f.onGround = false;
  }
  if (f.x < STAGE_LEFT) f.x = STAGE_LEFT;
  if (f.x > STAGE_RIGHT) f.x = STAGE_RIGHT;

  // face the opponent while free on the ground
  if (f.state === "idle" && f.onGround && foe.state !== "ko") {
    f.facing = foe.x >= f.x ? 1 : -1;
  }
  // lagging ghost bar for damage display
  if (f.ghostHp > f.hp) f.ghostHp = Math.max(f.hp, f.ghostHp - 0.35);
}

function separateFighters() {
  if (p1.state === "ko" || p2.state === "ko") return;
  const minDist = (p1.def.width + p2.def.width) / 2 + 2;
  const d = p2.x - p1.x;
  if (Math.abs(d) < minDist) {
    const push = (minDist - Math.abs(d)) / 2;
    const dir = d >= 0 ? 1 : -1;
    p1.x -= dir * push;
    p2.x += dir * push;
    p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p1.x));
    p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p2.x));
  }
}

// ---------- main update ----------
function update() {
  game.frame += 1;
  // drifting lanterns always float
  for (const L of driftLanterns) {
    L.y -= L.sp;
    L.x += Math.sin(game.frame * 0.01 + L.ph) * 0.18;
    if (L.y < 40) { L.y = 470; L.x = (L.x + 173) % W; }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += 1; p.x += p.vx; p.y += p.vy; p.vy += 0.05;
    if (p.t >= p.life) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const fl = floaters[i];
    fl.t += 1; fl.y -= 0.7;
    if (fl.t >= fl.life) floaters.splice(i, 1);
  }
  if (game.shake > 0) game.shake *= 0.88;
  if (game.shake < 0.2) game.shake = 0;

  if (game.screen === "title") {
    if (pressed("KeyM")) {
      game.mode = game.mode === "solo" ? "versus" : "solo";
      sfx.blip();
    }
    if (pressed("Enter")) { startMatch(); sfx.bell(); }
  } else if (game.screen === "intro") {
    game.introT += 1;
    if (game.introT === 78) sfx.bell();
    if (game.introT > 112) {
      game.screen = "fight";
      game.fightFlash = 26;
    }
  } else if (game.screen === "fight") {
    if (game.fightFlash > 0) game.fightFlash -= 1;
    if (game.slowT > 0) {
      game.slowT -= 1;
      if (game.slowT === 0) game.timeScale = 1;
    }
    if (game.hitstop > 0) {
      game.hitstop -= 1;
    } else {
      const steps = game.timeScale < 1 ? (game.frame % 4 === 0 ? 1 : 0) + (Math.random() < game.timeScale ? 1 : 0) : 1;
      for (let s = 0; s < steps; s++) {
        fighterInput(p1, p2);
        if (p2.isCPU) cpuThink(p2, p1); else fighterInput(p2, p1);
        updateFighter(p1, p2);
        updateFighter(p2, p1);
        separateFighters();
        updateProjectiles();
      }
      if (!game.koLoser) {
        game.timer -= 1 / 60;
        if (game.timer <= 0) {
          game.timer = 0;
          if (p1.hp === p2.hp) endRound(null);
          else endRound(p1.hp > p2.hp ? p1 : p2);
        }
      } else if (game.slowT === 0 || (p1.state === "ko" || p2.state === "ko") && game.koLoser && game.frame % 90 === 0) {
        // K.O. pause finished — settle the round
        if (game.slowT === 0) endRound(game.koLoser === p1 ? p2 : p1);
      }
    }
  } else if (game.screen === "roundEnd") {
    game.endT += 1;
    // let the winner idle-bob and the loser lie still
    if (game.endT > 165) {
      if (!finishMatchIfDecided()) {
        game.round += 1;
        startRound();
      }
    }
  } else if (game.screen === "matchEnd") {
    if (pressed("Enter")) { startMatch(); sfx.bell(); }
  }

  for (const k in keys) prevKeys[k] = keys[k];
}

// ---------- drawing: scenery ----------
function drawBackground() {
  // dusk sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#241040");
  sky.addColorStop(0.42, "#5c2350");
  sky.addColorStop(0.72, "#b34a3c");
  sky.addColorStop(1, "#e8874f");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // setting sun
  const sunX = 480, sunY = 356, sunR = 64;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, sunR * 2.6);
  glow.addColorStop(0, "rgba(255,214,130,0.85)");
  glow.addColorStop(0.35, "rgba(255,166,88,0.35)");
  glow.addColorStop(1, "rgba(255,166,88,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - sunR * 2.6, sunY - sunR * 2.6, sunR * 5.2, sunR * 5.2);
  ctx.fillStyle = "#ffd97a";
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffbe6b";
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 0.82, 0, Math.PI * 2); ctx.fill();

  // far rooftops silhouette
  ctx.fillStyle = "#2a1130";
  const roofs = [
    [0, 372, 130, 96], [118, 388, 120, 80], [238, 360, 110, 108],
    [612, 366, 120, 102], [724, 384, 116, 84], [838, 358, 122, 110],
  ];
  for (const r of roofs) {
    ctx.fillRect(r[0], r[1], r[2], r[3]);
    ctx.beginPath();
    ctx.moveTo(r[0] - 8, r[1]);
    ctx.lineTo(r[0] + r[2] / 2, r[1] - 22);
    ctx.lineTo(r[0] + r[2] + 8, r[1]);
    ctx.closePath(); ctx.fill();
  }
  // tiny lit windows
  ctx.fillStyle = "rgba(255,205,110,0.75)";
  for (let i = 0; i < roofs.length; i++) {
    const r = roofs[i];
    for (let j = 0; j < 3; j++) {
      if ((i * 7 + j * 3) % 2 === 0) ctx.fillRect(r[0] + 16 + j * 34, r[1] + 26 + (j % 2) * 22, 7, 10);
    }
  }

  // hanging lantern wires + lanterns
  ctx.strokeStyle = "rgba(20,8,26,0.85)";
  ctx.lineWidth = 2;
  for (let wLine = 0; wLine < 2; wLine++) {
    const yBase = 18 + wLine * 26;
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    ctx.quadraticCurveTo(W / 2, yBase + 30, W, yBase - 4);
    ctx.stroke();
  }
  for (const L of hangingLanterns) drawLantern(L.x + Math.sin(game.frame * 0.012 + L.sway) * 3, L.wireY + L.len, L.r, L.color, true);

  // drifting lanterns rising through the dusk
  for (const L of driftLanterns) drawLantern(L.x, L.y, L.r, L.color, false);

  // the rooftop we fight on
  ctx.fillStyle = "#1c0d24";
  ctx.fillRect(0, GROUND + 26, W, H - GROUND - 26);
  const deck = ctx.createLinearGradient(0, GROUND, 0, GROUND + 30);
  deck.addColorStop(0, "#4a2438");
  deck.addColorStop(1, "#2a1428");
  ctx.fillStyle = deck;
  ctx.fillRect(0, GROUND, W, 30);
  ctx.fillStyle = "#e8b64c";
  ctx.fillRect(0, GROUND, W, 3);
  // roof tiles
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1;
  for (let x = 12; x < W; x += 42) {
    ctx.beginPath(); ctx.moveTo(x, GROUND + 5); ctx.lineTo(x - 8, GROUND + 28); ctx.stroke();
  }
  // standing lanterns at the roof edges
  drawLantern(52, GROUND - 6, 13, "#ff9d5c", false);
  drawLantern(W - 52, GROUND - 6, 13, "#aee6ff", false);
}

function drawLantern(x, y, r, color, hang) {
  if (hang) {
    ctx.strokeStyle = "rgba(20,8,26,0.9)";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x, y - r - 14); ctx.lineTo(x, y - r); ctx.stroke();
  }
  const g = ctx.createRadialGradient(x, y, 1, x, y, r * 1.9);
  g.addColorStop(0, "rgba(255,240,200,0.95)");
  g.addColorStop(0.4, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.78, r, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(90,40,10,0.55)";
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.abs(r * 0.78 * Math.cos(i * 0.7)), r, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = "#7a4a12";
  ctx.fillRect(x - r * 0.4, y - r - 3, r * 0.8, 4);
  ctx.fillRect(x - r * 0.4, y + r - 1, r * 0.8, 4);
}

// ---------- drawing: fighters ----------
function drawReachArc(f) {
  if (f.state !== "attack" || !f.move || f.move.projectile) return;
  const mv = f.move;
  if (f.moveT < mv.startup || f.moveT >= mv.startup + mv.active) return;
  const cx = f.x;
  const cy = f.y - f.def.height * 0.58;
  const radius = f.def.width / 2 + mv.range;
  const a0 = f.facing > 0 ? -0.95 : Math.PI - 0.95;
  const a1 = f.facing > 0 ? 0.95 : Math.PI + 0.95;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, radius, a0, a1, f.facing < 0);
  ctx.closePath();
  ctx.fillStyle = f.def.kind === "bara" ? "rgba(255,140,60,0.16)" : "rgba(110,220,255,0.16)";
  ctx.fill();
  ctx.strokeStyle = f.def.accent;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawFighter(f) {
  const d = f.def;
  const dir = f.facing;
  const cx = f.x;
  const feet = f.y;
  const hgt = d.height;
  const wid = d.width;
  const ko = f.state === "ko";

  // soft contact shadow on the roof, drawn first so it sits under the feet
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(cx, GROUND + 16, wid * 0.72, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, feet);
  if (ko) {
    ctx.rotate(dir * -1.35);
    ctx.translate(0, -6);
  }
  ctx.scale(dir, 1);

  const flash = f.flash > 0;
  const main = flash ? "#ffffff" : d.main;
  const dark = flash ? "#f2f2f2" : d.dark;
  const light = flash ? "#ffffff" : d.light;
  const skin = flash ? "#ffffff" : d.skin;

  const bob = f.state === "idle" && f.onGround ? Math.sin(game.frame * 0.09 + f.walkPhase + (d.kind === "sora" ? 2 : 0)) * 2 : 0;
  const hipY = -hgt * 0.52 + bob;
  const chestY = -hgt * 0.78 + bob;
  const headY = -hgt + bob;

  // legs
  ctx.strokeStyle = dark;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  let step = 0;
  if (f.onGround && Math.abs(f.vx) > 0.4 && f.state === "idle") step = Math.sin(f.walkPhase * 2.4) * 9;
  ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(-8 + step, -hgt * 0.26); ctx.lineTo(-9 + step, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(9 - step, -hgt * 0.26); ctx.lineTo(10 - step, 0); ctx.stroke();

  // torso
  ctx.fillStyle = main;
  ctx.beginPath();
  ctx.moveTo(-wid * 0.34, hipY + 4);
  ctx.lineTo(-wid * 0.28, chestY);
  ctx.lineTo(wid * 0.28, chestY);
  ctx.lineTo(wid * 0.34, hipY + 4);
  ctx.closePath(); ctx.fill();
  // sash / belt
  ctx.fillStyle = d.accent;
  ctx.fillRect(-wid * 0.34, hipY - 2, wid * 0.68, 5);

  // arms + weapon, posed by state
  ctx.strokeStyle = skin;
  ctx.lineWidth = 8;
  const shoulderX = wid * 0.2, shoulderY = chestY + 8;
  let handX = wid * 0.42, handY = hipY - 6;
  let backHandX = -wid * 0.4, backHandY = hipY - 2;
  const guarding = f.state === "idle" && f.onGround && (down(f.controls.guard) || f.ai.state === "guard" && f.isCPU);
  if (f.state === "attack" && f.move) {
    const mv = f.move;
    const t = f.moveT;
    const striking = t >= mv.startup && t < mv.startup + mv.active;
    const windup = t < mv.startup;
    if (f.moveKey === "light") {
      handX = striking ? mv.range * 0.72 : windup ? wid * 0.1 : wid * 0.5;
      handY = chestY + 12;
    } else if (f.moveKey === "heavy") {
      handX = striking ? mv.range * 0.8 : windup ? -wid * 0.3 : wid * 0.55;
      handY = striking ? chestY + 4 : windup ? headY + 16 : chestY + 16;
    } else {
      handX = striking ? mv.range * 0.66 : wid * 0.2;
      handY = striking ? chestY - 6 : hipY - 10;
    }
  } else if (guarding) {
    handX = wid * 0.3; handY = chestY + 14;
    backHandX = wid * 0.12; backHandY = hipY - 12;
  } else if (f.state === "hitstun") {
    handX = -wid * 0.2; handY = chestY + 2;
    backHandX = -wid * 0.55; backHandY = hipY - 16;
  } else if (f.state === "win") {
    handX = wid * 0.3; handY = headY - 12;
    backHandX = -wid * 0.3; backHandY = hipY - 14;
  }
  // back arm
  ctx.beginPath(); ctx.moveTo(-shoulderX, shoulderY); ctx.lineTo(backHandX, backHandY); ctx.stroke();
  // front arm
  ctx.beginPath(); ctx.moveTo(shoulderX, shoulderY); ctx.lineTo(handX, handY); ctx.stroke();

  if (d.kind === "bara") {
    // ember fist glow on the striking hand
    if (f.state === "attack") {
      const g = ctx.createRadialGradient(handX, handY, 1, handX, handY, 20);
      g.addColorStop(0, "rgba(255,220,130,0.95)");
      g.addColorStop(0.5, "rgba(255,120,40,0.55)");
      g.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(handX, handY, 20, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#ff8c42";
    ctx.beginPath(); ctx.arc(handX, handY, 6.5, 0, Math.PI * 2); ctx.fill();
  } else {
    // Sora's ribbon blade: a flowing ribbon from her hand
    ctx.strokeStyle = flash ? "#ffffff" : d.accent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    const ext = f.state === "attack" && f.move ? f.move.range * 0.62 : 26;
    const sway = Math.sin(game.frame * 0.16) * 7;
    ctx.quadraticCurveTo(handX + ext * 0.5, handY - 14 + sway, handX + ext, handY + 4 + sway);
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.quadraticCurveTo(handX + ext * 0.5, handY - 8 + sway, handX + ext, handY + 9 + sway);
    ctx.stroke();
  }

  // head
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(wid * 0.06, headY + 12, 11.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = flash ? "#ffffff" : d.hair;
  ctx.beginPath(); ctx.arc(wid * 0.06, headY + 8, 12, Math.PI * 0.95, Math.PI * 2.02); ctx.fill();
  if (d.kind === "bara") {
    // headband with a knot
    ctx.fillStyle = d.accent;
    ctx.fillRect(wid * 0.06 - 12, headY + 6, 24, 5);
    ctx.fillRect(wid * 0.06 - 16, headY + 8, 5, 12);
  } else {
    // hair ribbon
    ctx.strokeStyle = d.accent;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(wid * 0.06 - 8, headY + 4);
    ctx.quadraticCurveTo(wid * 0.06 - 20, headY + 14, wid * 0.06 - 15, headY + 26);
    ctx.stroke();
  }
  // eye
  if (!ko) {
    ctx.fillStyle = "#22131f";
    ctx.fillRect(wid * 0.06 + 5, headY + 11, 3, 4);
  }

  ctx.restore();

  // guard shield bubble
  if (guarding && !ko) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,233,168,0.85)";
    ctx.fillStyle = "rgba(255,233,168,0.12)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + dir * (wid * 0.42), feet - hgt * 0.55, hgt * 0.42, -1.1, 1.1, dir < 0);
    ctx.stroke();
    ctx.restore();
  }
}

function drawProjectiles() {
  for (const pr of projectiles) {
    const g = ctx.createRadialGradient(pr.x, pr.y, 1, pr.x, pr.y, pr.r * 2.1);
    g.addColorStop(0, "rgba(240,255,255,0.98)");
    g.addColorStop(0.4, "rgba(125,240,255,0.8)");
    g.addColorStop(1, "rgba(125,240,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r * 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#dffaff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r * 0.62, pr.t * 0.4, pr.t * 0.4 + 4.2);
    ctx.stroke();
  }
}

function drawParticlesAndFloaters() {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const fl of floaters) {
    ctx.globalAlpha = Math.max(0, 1 - fl.t / fl.life);
    ctx.font = "bold " + fl.size + "px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(20,6,16,0.8)";
    ctx.strokeText(fl.text, fl.x, fl.y);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y);
  }
  ctx.globalAlpha = 1;
}

// ---------- drawing: HUD ----------
function drawHealthBar(f, x, y, w, alignRight) {
  const d = f.def;
  ctx.fillStyle = "rgba(12,5,18,0.78)";
  ctx.fillRect(x - 4, y - 4, w + 8, 24);
  ctx.fillStyle = "#3a0f14";
  ctx.fillRect(x, y, w, 16);
  const gw = w * Math.max(0, f.ghostHp) / 100;
  const hw = w * Math.max(0, f.hp) / 100;
  ctx.fillStyle = "#f5f0e6";
  if (alignRight) ctx.fillRect(x + w - gw, y, gw, 16); else ctx.fillRect(x, y, gw, 16);
  const grad = ctx.createLinearGradient(x, y, x, y + 16);
  grad.addColorStop(0, d.light);
  grad.addColorStop(0.5, d.main);
  grad.addColorStop(1, d.dark);
  ctx.fillStyle = grad;
  if (alignRight) ctx.fillRect(x + w - hw, y, hw, 16); else ctx.fillRect(x, y, hw, 16);
  ctx.strokeStyle = "#e8b64c";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x, y, w, 16);
  // name + title
  ctx.font = "bold 15px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#ffe9b0";
  ctx.textAlign = alignRight ? "right" : "left";
  ctx.fillText(d.name + "  ·  " + d.title, alignRight ? x + w : x, y - 9);
  // round-win pips
  for (let i = 0; i < WIN_ROUNDS; i++) {
    const px = alignRight ? x + w - 12 - i * 22 : x + 12 + i * 22;
    ctx.beginPath();
    ctx.arc(px, y + 34, 6, 0, Math.PI * 2);
    if (i < f.roundsWon) {
      ctx.fillStyle = d.accent;
      ctx.fill();
      ctx.strokeStyle = "#fff2c8";
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(232,182,76,0.6)";
      ctx.stroke();
    }
  }
  // meter bar under the health bar
  const my = y + 46;
  ctx.fillStyle = "rgba(12,5,18,0.78)";
  ctx.fillRect(x - 4, my - 3, w + 8, 13);
  ctx.fillStyle = "#22122e";
  ctx.fillRect(x, my, w, 8);
  const mw = w * f.meter / METER_MAX;
  const ready = f.meter >= SPECIAL_COST;
  ctx.fillStyle = ready && (game.frame % 30 < 20) ? "#ffe066" : "#e8a33d";
  if (alignRight) ctx.fillRect(x + w - mw, my, mw, 8); else ctx.fillRect(x, my, mw, 8);
  ctx.strokeStyle = "rgba(232,182,76,0.7)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, my, w, 8);
  // 50-meter tick
  const tickX = x + w / 2;
  ctx.fillStyle = "#fff2c8";
  ctx.fillRect(tickX - 1, my - 2, 2, 12);
  ctx.font = "10px 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(255,233,176,0.85)";
  ctx.fillText("METER — special at 50", alignRight ? x + w : x, my + 22);
}

function drawTimerMedallion() {
  const cx = W / 2, cy = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(16,6,24,0.88)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#e8b64c";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(232,182,76,0.5)";
  ctx.stroke();
  const t = Math.max(0, Math.ceil(game.timer));
  ctx.font = "bold 30px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = t <= 10 && game.screen === "fight" ? "#ff7a6b" : "#ffe9b0";
  ctx.fillText(String(t), cx, cy + 7);
  ctx.font = "bold 10px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#e8b64c";
  ctx.fillText("ROUND " + game.round, cx, cy + 22);
  ctx.restore();
}

function moveListLine(f) {
  const m = moveSet(f.def.kind);
  const L = f.labels;
  const reach = (mv) => mv.projectile ? "projectile" : "reach " + mv.range;
  return f.def.name + " — " +
    L.light + " " + m.light.name + " (" + reach(m.light) + ") · " +
    L.heavy + " " + m.heavy.name + " (" + reach(m.heavy) + ") · " +
    L.special + " " + m.special.name + " (" + reach(m.special) + ", " + m.special.cost + " meter)";
}

function drawMoveStrip() {
  ctx.fillStyle = "rgba(10,4,16,0.82)";
  ctx.fillRect(0, H - 34, W, 34);
  ctx.fillStyle = "#e8b64c";
  ctx.fillRect(0, H - 34, W, 1.6);
  ctx.font = "12.5px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd9a0";
  ctx.fillText(moveListLine(p1), W / 2, H - 20);
  ctx.fillStyle = "#bfe9ff";
  ctx.fillText(moveListLine(p2), W / 2, H - 6);
}

function drawHUD() {
  drawHealthBar(p1, 26, 30, 372, false);
  drawHealthBar(p2, W - 26 - 372, 30, 372, true);
  drawTimerMedallion();
  drawMoveStrip();
}

// ---------- drawing: screens & banners ----------
function bigText(text, y, size, color) {
  ctx.font = "bold " + size + "px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = Math.max(3, size / 9);
  ctx.strokeStyle = "rgba(24,6,18,0.9)";
  ctx.strokeText(text, W / 2, y);
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, y);
}

function drawTitle() {
  ctx.fillStyle = "rgba(14,5,22,0.45)";
  ctx.fillRect(0, 0, W, H);
  bigText("SOLSTICE CLASH", 128, 64, "#ffd97a");
  ctx.font = "italic 17px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe9c9";
  ctx.fillText("Two guardians. One lantern-lit rooftop. The last lantern standing wins.", W / 2, 160);

  // the face-off (fighters are drawn by the main draw pass underneath)
  ctx.font = "bold 15px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#ffb37a";
  ctx.textAlign = "center";
  ctx.fillText("BARA · the Ember Brawler", 300, 300);
  ctx.fillStyle = "#aee6ff";
  ctx.fillText("SORA · the Gale Dancer", 660, 300);
  ctx.fillStyle = "#ffd97a";
  ctx.font = "bold 22px 'Segoe UI', sans-serif";
  ctx.fillText("VS", W / 2, 316);

  const modeLine = game.mode === "solo"
    ? "MODE: SOLO — you are BARA, SORA is the CPU  (press M for Versus)"
    : "MODE: VERSUS — two players, one keyboard  (press M for Solo)";
  ctx.font = "bold 16px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(modeLine, W / 2, 356);

  ctx.font = "14.5px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#f3e3bb";
  ctx.fillText("Player 1:  A/D move · W jump · S guard · F light · G heavy · H special", W / 2, 388);
  ctx.fillText("Player 2:  Arrows move/jump · Down guard · K light · L heavy · O special", W / 2, 410);
  ctx.fillText("Guard with your guard key or by holding away — blocked hits only chip for 1–3.", W / 2, 432);

  ctx.font = "bold 17px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#ffcf4d";
  ctx.fillText("First to win 2 rounds takes the festival.", W / 2, 462);
  if (game.frame % 70 < 44) {
    ctx.font = "bold 19px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("PRESS ENTER TO START", W / 2, 496);
  }
}

function drawIntro() {
  if (game.introT < 74) {
    bigText("ROUND " + game.round, 240, 58, "#ffd97a");
  } else {
    bigText("FIGHT!", 240, 66, "#ff8c42");
  }
}

function drawFightFlash() {
  if (game.fightFlash > 0) bigText("FIGHT!", 240, 66, "#ff8c42");
}

function drawRoundEnd() {
  ctx.fillStyle = "rgba(14,5,22,0.4)";
  ctx.fillRect(0, 150, W, 130);
  if (game.koLoser) {
    bigText("K.O.!", 226, 72, "#ff5f4a");
    const winner = game.koLoser === p1 ? p2 : p1;
    ctx.font = "bold 21px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.fillText(winner.def.name + " takes the round", W / 2, 262);
  } else if (game.roundWinner) {
    bigText("TIME UP", 226, 54, "#ffd97a");
    ctx.font = "bold 21px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.fillText(game.roundWinner.def.name + " takes the round on health", W / 2, 262);
  } else {
    bigText("DRAW", 226, 60, "#ffd97a");
    ctx.font = "bold 21px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.fillText("Dead even — nobody takes the round", W / 2, 262);
  }
}

function drawMatchEnd() {
  ctx.fillStyle = "rgba(14,5,22,0.55)";
  ctx.fillRect(0, 0, W, H);
  const w = game.matchWinner;
  bigText(w.def.name + " WINS THE FESTIVAL", 218, 46, w.def.accent);
  ctx.font = "17px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe9c9";
  ctx.fillText(w.def.name + " " + w.def.title + " — final rounds " + p1.roundsWon + " : " + p2.roundsWon, W / 2, 256);
  if (game.frame % 70 < 44) {
    ctx.font = "bold 18px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("PRESS ENTER FOR A REMATCH", W / 2, 320);
  }
}

// ---------- main draw + loop ----------
function draw() {
  ctx.save();
  if (game.shake > 0.3) {
    ctx.translate((Math.random() * 2 - 1) * game.shake, (Math.random() * 2 - 1) * game.shake);
  }
  drawBackground();
  // reach arcs sit behind the fighters' bodies but in front of the stage
  drawReachArc(p1);
  drawReachArc(p2);
  drawFighter(p2);
  drawFighter(p1);
  drawProjectiles();
  drawParticlesAndFloaters();
  ctx.restore();

  if (game.screen === "title") {
    drawHUD();
    drawTitle();
  } else {
    drawHUD();
    if (game.screen === "intro") drawIntro();
    if (game.screen === "fight") drawFightFlash();
    if (game.screen === "roundEnd") drawRoundEnd();
    if (game.screen === "matchEnd") drawMatchEnd();
  }
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
