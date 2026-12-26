import { canTriggerRomance } from "./engine.js";

// Pure v1 Base Scope feature state machines (zero DOM access, fully unit-testable).
// Covers all 9 locked v1 features per /workspace/arias-dreamhouse-152-design/contracts/.

export const COFFEE_ORDERS = [
  { id: "coffee_black", icon: "☕", toppings: [] },
  { id: "coffee_cream", icon: "☕🥛", toppings: ["cream"] },
  { id: "coffee_sugar", icon: "☕🍬", toppings: ["sugar"] },
  { id: "coffee_cream_sugar", icon: "☕🥛🍬", toppings: ["cream", "sugar"] },
  { id: "coffee_whipped", icon: "☕🍦", toppings: ["whipped"] },
  { id: "coffee_cream_whipped", icon: "☕🥛🍦", toppings: ["cream", "whipped"] }
];

export const FLOWER_ORDERS = [
  { id: "bouquet_pink", icon: "🌷", stems: ["pink", "pink", "pink"] },
  { id: "bouquet_yellow", icon: "🌻", stems: ["yellow", "yellow", "yellow"] },
  { id: "bouquet_lavender", icon: "🪻", stems: ["lavender", "lavender", "lavender"] },
  { id: "bouquet_mixed", icon: "💐", stems: ["pink", "yellow", "lavender"] }
];

export const DOCTOR_TOOLS = [
  { id: "stethoscope", icon: "🩺", spot: "chest" },
  { id: "thermometer", icon: "🌡️", spot: "mouth" },
  { id: "bandage", icon: "🩹", spot: "arm" }
];

export const DOCTOR_PATIENTS = ["maya", "leo", "sofia", "sunny", "peaches"];

export const SPORTS_GAMES = [
  { id: "basketball", icon: "🏀", control: "flick" },
  { id: "soccer", icon: "⚽", control: "flick" },
  { id: "baseball", icon: "⚾", control: "swing" },
  { id: "softball", icon: "🥎", control: "swing" }
];

export const WINTER_DECORS = [
  { id: "christmas_tree", icon: "🎄" },
  { id: "lights", icon: "💡" },
  { id: "ornaments", icon: "🔮" },
  { id: "snowflakes", icon: "❄️" },
  { id: "snowball_bottom", icon: "⚪" },
  { id: "snowball_middle", icon: "⛄" },
  { id: "hat", icon: "🎩" },
  { id: "carrot_nose", icon: "🥕" },
  { id: "scarf", icon: "🧣" }
];

export const PLAYGROUND_EQUIPMENT = [
  { id: "slide", icon: "🛝", sfx: "sfx_slide_whoosh", allowBaby: false },
  { id: "swings", icon: "🎠", sfx: "sfx_swing_creak", allowBaby: false },
  { id: "baby_swing", icon: "👶", sfx: "sfx_swing_creak", allowBaby: true },
  { id: "sandbox", icon: "🏖️", sfx: "sfx_sand_scoop", allowBaby: true },
  { id: "seesaw", icon: "⚖️", sfx: "sfx_seesaw_boing", allowBaby: false }
];

export const BABY_NEEDS_CYCLE = ["hungry", "diaper", "sleepy", "checkup"];
export const BABY_NEED_ICONS = {
  none: "😊",
  hungry: "🍼",
  diaper: "🧷",
  sleepy: "🌙",
  checkup: "🩺"
};

function ensureV1(house) {
  if (!house.cash || typeof house.cash !== "object") house.cash = { balance: 0, lifetimeEarned: 0 };
  if (!Array.isArray(house.owned)) house.owned = [];
  if (!house.story || typeof house.story !== "object") {
    house.story = { hearts: 0, stage: "friendship", baby: { present: false, need: "none" } };
  }
  if (!house.story.baby) house.story.baby = { present: false, need: "none" };
  if (!house.winter || typeof house.winter !== "object") {
    house.winter = { decorations: ["christmas_tree"], santaActive: false };
  }
  if (!Array.isArray(house.winter.decorations)) house.winter.decorations = ["christmas_tree"];
  if (!house.settings || typeof house.settings !== "object") {
    house.settings = { audio: true, music: true, volume: 0.8, sandboxUnlockAll: false, santaDecemberHighlight: true };
  }
  return house;
}

// ---------------------------------------------------------------- Cash & Shop Shelf
export function awardCash(house, amount) {
  ensureV1(house);
  const delta = Math.max(0, Math.floor(Number(amount) || 0));
  house.cash.balance += delta;
  house.cash.lifetimeEarned += delta;
  return { earned: delta, balance: house.cash.balance, lifetimeEarned: house.cash.lifetimeEarned };
}

export function isItemUnlocked(house, itemId) {
  if (!itemId) return true;
  ensureV1(house);
  if (house.settings.sandboxUnlockAll) return true;
  return house.owned.includes(itemId);
}

export function buyShopItem(house, data, itemId) {
  ensureV1(house);
  const item = (data.shopItems || []).find((it) => it.id === itemId);
  if (!item) return { ok: false, reason: "unknown-item" };
  if (house.owned.includes(itemId)) return { ok: true, alreadyOwned: true, balance: house.cash.balance };
  if (house.settings.sandboxUnlockAll) {
    house.owned.push(itemId);
    return { ok: true, free: true, balance: house.cash.balance };
  }
  if (house.cash.balance < item.price) {
    return { ok: false, reason: "not-enough-cash", missing: item.price - house.cash.balance, balance: house.cash.balance };
  }
  house.cash.balance -= item.price;
  house.owned.push(itemId);
  return { ok: true, spent: item.price, balance: house.cash.balance };
}

// ---------------------------------------------------------------- Feature 2: Coffee Shop
export function createCoffeeState(orderIndex = 0) {
  const order = COFFEE_ORDERS[orderIndex % COFFEE_ORDERS.length];
  return {
    stage: "idle", // idle -> cup_placed -> brewing -> brewed -> topping -> ready -> served
    order,
    toppings: [],
    orderIndex: orderIndex % COFFEE_ORDERS.length,
    customer: DOCTOR_PATIENTS[orderIndex % DOCTOR_PATIENTS.length],
    isKenDate: false
  };
}

export function placeCoffeeCup(coffee) {
  if (coffee.stage === "idle") coffee.stage = "cup_placed";
  return coffee.stage;
}

export function brewCoffee(coffee) {
  if (coffee.stage === "idle") coffee.stage = "cup_placed";
  if (coffee.stage === "cup_placed") {
    coffee.stage = "brewed";
    coffee.toppings = [];
  }
  return coffee.stage;
}

export function addCoffeeTopping(coffee, topping) {
  if (coffee.stage !== "brewed" && coffee.stage !== "topping" && coffee.stage !== "ready") return false;
  if (!["cream", "sugar", "whipped"].includes(topping)) return false;
  if (!coffee.toppings.includes(topping)) coffee.toppings.push(topping);
  coffee.stage = "topping";
  return true;
}

export function isCoffeeExactMatch(coffee) {
  const want = [...coffee.order.toppings].sort();
  const got = [...coffee.toppings].sort();
  return want.length === got.length && want.every((t, i) => t === got[i]);
}

export function serveCoffee(house, coffee, actorId = undefined) {
  if (coffee.stage === "idle" || coffee.stage === "cup_placed") {
    return { ok: false, reason: "not-brewed" };
  }
  const exact = isCoffeeExactMatch(coffee);
  const reward = 2 + (exact ? 1 : 0);
  const cashRes = awardCash(house, reward);
  let kenHeart = null;
  if (coffee.isKenDate) kenHeart = addKenHeart(house, "coffee_date", actorId);
  coffee.stage = "served";
  return { ok: true, exact, reward, ...cashRes, kenHeart };
}

// ---------------------------------------------------------------- Feature 3: Flower Shop
export function createFlowerState(orderIndex = 0) {
  const order = FLOWER_ORDERS[orderIndex % FLOWER_ORDERS.length];
  return {
    stage: "picking", // picking -> wrapping -> wrapped -> delivered
    order,
    stems: [],
    orderIndex: orderIndex % FLOWER_ORDERS.length,
    customer: DOCTOR_PATIENTS[(orderIndex + 1) % DOCTOR_PATIENTS.length]
  };
}

export function pickFlowerStem(flower, color) {
  if (!["pink", "yellow", "lavender"].includes(color)) return false;
  if (flower.stems.length >= 5) return false;
  flower.stems.push(color);
  if (flower.stems.length >= 3) flower.stage = "wrapping";
  return true;
}

export function wrapBouquet(flower) {
  if (flower.stems.length < 1) return false;
  flower.stage = "wrapped";
  return true;
}

export function isBouquetExactMatch(flower) {
  const want = [...flower.order.stems].sort();
  const got = [...flower.stems].slice(0, want.length).sort();
  return want.length === got.length && want.every((c, i) => c === got[i]);
}

export function deliverBouquet(house, flower, toKen = false, actorId = undefined) {
  if (flower.stage !== "wrapped") return { ok: false, reason: "not-wrapped" };
  const exact = isBouquetExactMatch(flower);
  const reward = 2 + (exact ? 1 : 0);
  const cashRes = awardCash(house, reward);
  let kenHeart = null;
  if (toKen) kenHeart = addKenHeart(house, "give_flowers", actorId);
  flower.stage = "delivered";
  return { ok: true, exact, reward, ...cashRes, kenHeart };
}

// ---------------------------------------------------------------- Feature 4: Doctor's Office
export function createDoctorState(patientId = "maya") {
  return {
    stage: "patient_seated", // patient_seated -> examining -> checkup_done
    patient: patientId,
    requiredTools: ["stethoscope", "thermometer", "bandage"],
    doneTools: []
  };
}

export function applyDoctorTool(doc, toolId) {
  if (!doc.requiredTools.includes(toolId)) return { ok: false, reason: "unknown-tool" };
  if (!doc.doneTools.includes(toolId)) doc.doneTools.push(toolId);
  doc.stage = doc.doneTools.length >= doc.requiredTools.length ? "checkup_done" : "examining";
  return { ok: true, stage: doc.stage, done: doc.doneTools.length, total: doc.requiredTools.length };
}

export function completeDoctorCheckup(house, doc) {
  if (doc.doneTools.length < doc.requiredTools.length) {
    return { ok: false, reason: "incomplete" };
  }
  const isBaby = doc.patient === "baby";
  const reward = isBaby ? 3 : 2;
  const cashRes = awardCash(house, reward);
  if (isBaby && house.story && house.story.baby && house.story.baby.present) {
    house.story.baby.need = "none";
  }
  doc.stage = "reward";
  return { ok: true, isBaby, reward, ...cashRes };
}

// ---------------------------------------------------------------- Feature 5: Sports Zone
export function createSportsState(sportId = "basketball") {
  return {
    sport: sportId,
    misses: 0,
    targetScale: 1,
    scores: 0
  };
}

export function attemptSport(house, sports, accuracy01) {
  // Zero-fail aim assist: threshold gets easier after each miss, guaranteed hit by 3rd try.
  const threshold = Math.max(0.1, 0.55 - sports.misses * 0.22);
  const scored = accuracy01 >= threshold || sports.misses >= 2;
  if (scored) {
    sports.misses = 0;
    sports.targetScale = 1;
    sports.scores += 1;
    const cashRes = awardCash(house, 1);
    return { scored: true, reward: 1, ...cashRes };
  }
  sports.misses += 1;
  sports.targetScale = Math.min(1.6, 1 + sports.misses * 0.25);
  return { scored: false, targetScale: sports.targetScale, misses: sports.misses };
}

// ---------------------------------------------------------------- Feature 6: Winter Room + Santa
export function isDecemberHighlight(house, now = new Date()) {
  ensureV1(house);
  return Boolean(house.settings.santaDecemberHighlight) && (now.getMonth() + 1) === 12;
}

export function toggleWinterDecor(house, decorId) {
  ensureV1(house);
  if (!WINTER_DECORS.some((d) => d.id === decorId)) return false;
  const idx = house.winter.decorations.indexOf(decorId);
  if (idx === -1) house.winter.decorations.push(decorId);
  else house.winter.decorations.splice(idx, 1);
  return true;
}

export function triggerSantaEvent(house) {
  ensureV1(house);
  house.winter.santaActive = true;
  if (!house.winter.decorations.includes("christmas_tree")) {
    house.winter.decorations.push("christmas_tree");
  }
  if (!house.winter.decorations.includes("ornaments")) {
    house.winter.decorations.push("ornaments");
  }
  return {
    ok: true,
    sequence: ["santa_arrives", "present_sack_opens", "child_opens_present", "sparkle_celebration"],
    giftIcon: "🎁✨"
  };
}

// ---------------------------------------------------------------- Feature 7: Playground
export function playOnEquipment(equipmentId, characterId = "aria") {
  const eq = PLAYGROUND_EQUIPMENT.find((e) => e.id === equipmentId);
  if (!eq) return { ok: false };
  return {
    ok: true,
    equipment: eq.id,
    character: characterId,
    sfx: eq.sfx,
    emoji: eq.icon
  };
}

// ---------------------------------------------------------------- Feature 9: Ken Romance + Stork + Baby Care
// actorId: the doll performing the romance moment. Defaults to the active doll.
// Hard rule: only adults (Aria, Ken) can trigger romance hearts / the baby bump.
function romanceActor(house, actorId) {
  return actorId === undefined ? (house.activeDollId || "aria") : actorId;
}

export function addKenHeart(house, momentId = "hang_out", actorId = undefined) {
  ensureV1(house);
  const st = house.story;
  const actor = romanceActor(house, actorId);
  if (!canTriggerRomance(actor)) {
    return { momentId, prevHearts: st.hearts, hearts: st.hearts, stage: st.stage, triggeredBelly: false, blocked: true, reason: "adults-only", actorId: actor };
  }
  const prevHearts = st.hearts;
  if (st.hearts < 5) st.hearts += 1;
  let triggeredBelly = false;
  if (st.hearts >= 5 && st.stage === "friendship") {
    st.stage = "belly";
    triggeredBelly = true;
  }
  return {
    momentId,
    prevHearts,
    hearts: st.hearts,
    stage: st.stage,
    triggeredBelly
  };
}

export function advanceStorkDelivery(house, actorId = undefined) {
  ensureV1(house);
  const st = house.story;
  const actor = romanceActor(house, actorId);
  if (!canTriggerRomance(actor)) {
    return { stage: st.stage, delivered: false, blocked: true, reason: "adults-only", actorId: actor };
  }
  if (st.stage === "belly") {
    st.stage = "stork";
    return { stage: "stork", delivered: false };
  }
  if (st.stage === "stork" || (st.hearts >= 5 && !st.baby.present)) {
    st.stage = "baby";
    st.baby.present = true;
    st.baby.need = "hungry";
    // Ensure baby doll is placed in bedroom nursery crib if not already in house
    if (house.rooms && house.rooms.bedroom) {
      const hasBaby = Object.values(house.rooms).some((r) => r.items.some((it) => it.id === "baby"));
      if (!hasBaby) {
        house.rooms.bedroom.items.push({
          uid: "bedroom:baby:stork",
          id: "baby",
          kind: "character",
          x: 1120,
          y: 525,
          decor: false
        });
      }
    }
    return { stage: "baby", delivered: true, need: st.baby.need };
  }
  return { stage: st.stage, delivered: st.baby.present };
}

export function cycleBabyNeed(house) {
  ensureV1(house);
  if (!house.story.baby.present) return "none";
  const cur = house.story.baby.need;
  const idx = BABY_NEEDS_CYCLE.indexOf(cur);
  const next = BABY_NEEDS_CYCLE[(idx + 1) % BABY_NEEDS_CYCLE.length];
  house.story.baby.need = next;
  return next;
}

export function fulfillBabyNeed(house, action) {
  ensureV1(house);
  const baby = house.story.baby;
  if (!baby.present) return { ok: false, reason: "no-baby" };
  const map = {
    bottle: "hungry",
    diaper: "diaper",
    crib: "sleepy",
    checkup: "checkup"
  };
  const matches = map[action] === baby.need || baby.need === "none";
  if (!matches) {
    // Zero-fail: baby smiles and keeps showing the same bubble; never distressed
    return { ok: false, gentleHint: true, need: baby.need };
  }
  let reward = 0;
  if (action === "checkup") {
    awardCash(house, 3);
    reward = 3;
  }
  const idx = BABY_NEEDS_CYCLE.indexOf(map[action]);
  baby.need = BABY_NEEDS_CYCLE[(idx + 1) % BABY_NEEDS_CYCLE.length];
  return { ok: true, fulfilled: action, nextNeed: baby.need, reward };
}

export function replayStoryline(house) {
  ensureV1(house);
  house.story = { hearts: 0, stage: "friendship", baby: { present: false, need: "none" } };
  if (house.rooms) {
    for (const room of Object.values(house.rooms)) {
      room.items = room.items.filter((it) => it.id !== "baby");
    }
  }
  return house.story;
}

// v1b specialty SFX ids (playback lives in main.js / audio.js).
export const SPORT_SFX = Object.freeze({
  basketball: "sfx_sports_swish",
  soccer: "sfx_sports_kick",
  baseball: "sfx_sports_bat_crack",
  softball: "sfx_sports_bat_crack"
});

export const SPECIALTY_SFX = Object.freeze({
  keurigBrew: "sfx_keurig_brew",
  whippedCream: "sfx_whipped_cream",
  cashRegister: "sfx_cash_register",
  flowerWrap: "sfx_flower_wrap",
  stethoscope: "sfx_stethoscope_heartbeat",
  sportsCheer: "sfx_sports_cheer",
  storkSparkle: "sfx_stork_sparkle",
  babyGiggle: "sfx_baby_giggle_chime",
  babyBottle: "sfx_baby_bottle",
  santaSleighBells: "sfx_santa_sleigh_bells"
});
