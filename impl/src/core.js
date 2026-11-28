// Pure game logic for "さわれる！QQゴマちゃん 3D"
// Zero DOM or localStorage dependencies so it can be unit-tested with node --test.

import {
  INITIAL_STATS,
  DECAY_RATES,
  BODY_PARTS,
  FOODS,
  EVOLUTION_FORMS,
  COLOR_VARIANTS,
  VOICE_VARIANTS,
  SEASON_ACCESSORIES,
  RENDER_STYLES
} from "./config.js";

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function createInitialState(nowMs = Date.now()) {
  const seasonAcc = detectSeasonalAccessory(new Date(nowMs));
  return {
    schema: 2,
    name: "ゴマちゃん",
    createdAt: nowMs,
    lastUpdatedAt: nowMs,
    fullness: INITIAL_STATS.fullness,
    mood: INITIAL_STATS.mood,
    affection: INITIAL_STATS.affection,
    form: "baby",
    colorVariant: "white",
    voiceVariant: "normal",
    accessory: seasonAcc,
    renderStyle: "illust",
    activeEventBanner: seasonAcc !== "none" ? getSeasonalBannerText(seasonAcc) : null,
    careStats: {
      headPets: 0,
      facePets: 0,
      bellyPets: 0,
      backPets: 0,
      tailPokes: 0,
      healthyFeeds: 0,
      snackFeeds: 0,
      overfeeds: 0,
      hungryMinutes: 0
    }
  };
}

/**
 * Safely migrates and normalizes a loaded save object from localStorage.
 */
export function normalizeState(raw, nowMs = Date.now()) {
  const base = createInitialState(nowMs);
  if (!raw || typeof raw !== "object" || typeof raw.fullness !== "number") {
    return base;
  }

  const form = EVOLUTION_FORMS[raw.form] ? raw.form : base.form;
  const colorVariant = COLOR_VARIANTS[raw.colorVariant] ? raw.colorVariant : base.colorVariant;
  const voiceVariant = VOICE_VARIANTS[raw.voiceVariant] ? raw.voiceVariant : base.voiceVariant;
  const accessory = SEASON_ACCESSORIES[raw.accessory] ? raw.accessory : base.accessory;
  const renderStyle = RENDER_STYLES[raw.renderStyle] ? raw.renderStyle : base.renderStyle;

  return {
    ...base,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name : base.name,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : base.createdAt,
    lastUpdatedAt: typeof raw.lastUpdatedAt === "number" ? raw.lastUpdatedAt : nowMs,
    fullness: clamp(raw.fullness, 0, 100),
    mood: clamp(typeof raw.mood === "number" ? raw.mood : base.mood, 0, 100),
    affection: Math.max(0, Math.round(typeof raw.affection === "number" ? raw.affection : 0)),
    form,
    colorVariant,
    voiceVariant,
    accessory,
    renderStyle,
    activeEventBanner: typeof raw.activeEventBanner === "string" ? raw.activeEventBanner : null,
    careStats: {
      ...base.careStats,
      ...(raw.careStats && typeof raw.careStats === "object" ? raw.careStats : {})
    }
  };
}

export function detectSeasonalAccessory(dateObj) {
  const month = dateObj.getMonth() + 1;
  const day = dateObj.getDate();
  if (month === 12 && day <= 26) {
    return "santa";
  }
  if (month === 1 && day <= 15) {
    return "mikan";
  }
  return "none";
}

export function getSeasonalBannerText(accessoryId) {
  if (accessoryId === "santa") {
    return "🎄 シーズンイベント：クリスマスサンタ帽をかぶっているキュー！";
  }
  if (accessoryId === "mikan") {
    return "🍊 シーズンイベント：お正月のかがみもちミカンを乗せているキュー！";
  }
  return null;
}

/**
 * Advances game state from state.lastUpdatedAt to nowMs.
 */
export function applyTimePassage(state, nowMs = Date.now()) {
  const elapsedMs = Math.max(0, nowMs - (state.lastUpdatedAt || nowMs));
  const elapsedHoursRaw = elapsedMs / (1000 * 60 * 60);
  const elapsedHours = Math.min(elapsedHoursRaw, DECAY_RATES.maxOfflineHours);

  if (elapsedHours < 0.001) {
    return { ...state, lastUpdatedAt: nowMs };
  }

  const fullnessDrop = elapsedHours * DECAY_RATES.fullnessPerHour;
  const nextFullness = clamp(Math.round((state.fullness - fullnessDrop) * 10) / 10, 0, 100);

  // Calculate how much time was spent hungry
  const avgFullness = (state.fullness + nextFullness) / 2;
  const isHungryDuringPeriod = avgFullness <= DECAY_RATES.hungryThreshold;
  const moodRate = isHungryDuringPeriod
    ? DECAY_RATES.moodPerHour * DECAY_RATES.hungryMoodPenaltyFactor
    : DECAY_RATES.moodPerHour;

  const moodDrop = elapsedHours * moodRate;
  const nextMood = clamp(Math.round((state.mood - moodDrop) * 10) / 10, 0, 100);

  let additionalHungryMinutes = 0;
  if (nextFullness <= DECAY_RATES.hungryThreshold) {
    additionalHungryMinutes = Math.round(elapsedHours * 60);
  }

  const nextCareStats = {
    ...state.careStats,
    hungryMinutes: (state.careStats?.hungryMinutes || 0) + additionalHungryMinutes
  };

  return {
    ...state,
    fullness: nextFullness,
    mood: nextMood,
    lastUpdatedAt: nowMs,
    careStats: nextCareStats
  };
}

/**
 * Handles tapping or stroking a 3D body part.
 * @param {object} state
 * @param {string} partId - "head" | "face" | "belly" | "back" | "tail"
 * @param {"tap"|"stroke"} actionType
 * @param {number} nowMs
 * @param {number} randomVal - [0, 1) deterministic injection for testing
 */
export function interactWithPart(state, partId, actionType = "tap", nowMs = Date.now(), randomVal = Math.random()) {
  const part = BODY_PARTS[partId] || BODY_PARTS.head;
  const isStroke = actionType === "stroke";
  const isHungry = state.fullness <= DECAY_RATES.hungryThreshold;

  // When very hungry, mood increase from petting is halved and Gomachan asks for food
  const hungerMultiplier = isHungry ? 0.5 : 1.0;
  const rawMoodDelta = isStroke ? part.strokeMoodDelta : part.tapMoodDelta;
  const moodDelta = Math.max(1, Math.round(rawMoodDelta * hungerMultiplier));
  const affectionDelta = isStroke ? part.affectionDelta + 1 : part.affectionDelta;

  const nextMood = clamp(Math.round(state.mood + moodDelta), 0, 100);
  const nextAffection = (state.affection || 0) + affectionDelta;

  const careStats = { ...state.careStats };
  if (part.id === "head") careStats.headPets = (careStats.headPets || 0) + 1;
  else if (part.id === "face") careStats.facePets = (careStats.facePets || 0) + 1;
  else if (part.id === "belly") careStats.bellyPets = (careStats.bellyPets || 0) + 1;
  else if (part.id === "back") careStats.backPets = (careStats.backPets || 0) + 1;
  else if (part.id === "tail") careStats.tailPokes = (careStats.tailPokes || 0) + 1;

  const nextState = {
    ...state,
    mood: nextMood,
    affection: nextAffection,
    lastUpdatedAt: nowMs,
    careStats
  };

  // Pick message based on form, hunger, and body part
  let message = "";
  let cryType = part.cryType;

  if (isHungry && randomVal < 0.45) {
    message = "キュウぅ〜…（撫でられるの嬉しいけど、おなかがペコペコだキュー！）";
    cryType = "hungry";
  } else if (state.form === "delinquent") {
    if (part.id === "belly" || isStroke) {
      message = "キュ、キュ〜〜♡（ツッパってるけど撫でられてデレデレになってる！）";
      cryType = "delinquent_dere";
    } else if (part.id === "tail") {
      message = "キュァッ！？（おい、しっぽ気安く触るなキュー！）";
      cryType = "delinquent_cool";
    } else {
      message = "キュァ〜♪（フン、まあ悪くないなで心地だキュー）";
      cryType = "delinquent_cool";
    }
  } else if (state.form === "angel") {
    message = `キュルルン♪（${part.label}をなでなで！天使の笑顔で輝いてる♡）`;
    cryType = "angel_joy";
  } else {
    const idx = Math.floor(randomVal * part.messages.length) % part.messages.length;
    message = part.messages[idx];
  }

  return {
    state: nextState,
    reaction: {
      partId: part.id,
      partLabel: part.label,
      actionType,
      moodDelta,
      affectionDelta,
      cryType,
      message,
      rollBelly: part.id === "belly" && isStroke
    }
  };
}

/**
 * Feeds Gomachan with a selected food item.
 */
export function feedGomachan(state, foodId, nowMs = Date.now()) {
  const food = FOODS[foodId] || FOODS.fish;
  const wasFull = state.fullness >= 95;

  const nextFullness = clamp(Math.round(state.fullness + food.fullnessDelta), 0, 100);
  const nextMood = clamp(Math.round(state.mood + food.moodDelta), 0, 100);
  const nextAffection = (state.affection || 0) + food.affectionDelta;

  const careStats = { ...state.careStats };
  if (food.category === "healthy") {
    careStats.healthyFeeds = (careStats.healthyFeeds || 0) + 1;
  } else {
    careStats.snackFeeds = (careStats.snackFeeds || 0) + 1;
  }
  if (wasFull || nextFullness >= 100) {
    careStats.overfeeds = (careStats.overfeeds || 0) + 1;
  }

  let message = `もぐもぐ…キューー♪（${food.name}、とってもおいしいキュー！）`;
  if (state.form === "delinquent") {
    message = `ガツガツ…キュァ〜♪（${food.name}うめぇキュー！ありがとな！）`;
  } else if (wasFull) {
    message = `もぐもぐ…キュフゥ〜！（おなかパンパンでまんまるになりそうキュー！）`;
  }

  const nextState = {
    ...state,
    fullness: nextFullness,
    mood: nextMood,
    affection: nextAffection,
    lastUpdatedAt: nowMs,
    careStats
  };

  return {
    state: nextState,
    feedResult: {
      food,
      fullnessDelta: nextFullness - state.fullness,
      moodDelta: nextMood - state.mood,
      affectionDelta: food.affectionDelta,
      wasFull,
      message,
      cryType: "eating"
    }
  };
}

/**
 * Evaluates whether Gomachan qualifies to evolve based on careStats and affection.
 */
export function evaluateEvolution(state) {
  const stats = state.careStats || {};
  const affection = state.affection || 0;

  // Minimum affection threshold to evolve automatically from baby
  if (affection < 45) {
    return {
      canEvolve: false,
      recommendedForm: state.form || "baby",
      reason: `あと ${45 - affection} なかよしポイントで進化できるキュー！`
    };
  }

  const delinquentScore =
    (stats.tailPokes || 0) * 2.2 +
    (stats.snackFeeds || 0) * 3.0 +
    Math.floor((stats.hungryMinutes || 0) / 15) * 2.5;

  const chubbyScore =
    (stats.overfeeds || 0) * 4.0 +
    ((stats.healthyFeeds || 0) + (stats.snackFeeds || 0)) * 1.5;

  const angelScore =
    ((stats.headPets || 0) + (stats.facePets || 0) + (stats.bellyPets || 0)) * 1.8 +
    (stats.healthyFeeds || 0) * 3.0;

  if (delinquentScore >= 14 && delinquentScore >= angelScore * 0.7) {
    return {
      canEvolve: true,
      recommendedForm: "delinquent",
      reason: "しっぽツンツンやおやつ・ちょっぴりワイルドな育成で「ツッパリ不良ゴマちゃん」に進化！"
    };
  }

  if (chubbyScore >= 16 && (stats.overfeeds || 0) >= 3) {
    return {
      canEvolve: true,
      recommendedForm: "chubby",
      reason: "いつもお腹いっぱい食べたので「まんまる大福ゴマちゃん」に進化！"
    };
  }

  return {
    canEvolve: true,
    recommendedForm: "angel",
    reason: "たっぷりのなでなでと美味しいご飯で「てんしゴマちゃん」に進化！"
  };
}

/**
 * Triggers a random fun event (color change or voice change).
 */
export function triggerRandomEvent(state, randomVal = Math.random()) {
  const eventPool = [
    {
      type: "color",
      colorVariant: "sakura",
      banner: "🌸 突然イベント：お昼寝してたら「さくらピンク色」になっちゃったキュー！"
    },
    {
      type: "color",
      colorVariant: "gold",
      banner: "✨ 突然イベント：キラキラ輝く「ラッキーゴールデン」に変身したキュー！"
    },
    {
      type: "color",
      colorVariant: "mint",
      banner: "❄️ 突然イベント：ひんやり不思議な「オーロラミント色」になったキュー！"
    },
    {
      type: "color",
      colorVariant: "tan",
      banner: "☀️ 突然イベント：日向ぼっこしすぎて「こんがり日焼けゴマちゃん」になったキュー！"
    },
    {
      type: "voice",
      voiceVariant: "fairy",
      banner: "🎵 突然イベント：不思議な氷を食べて「妖精ハイトーンボイス」に声変わりしたキュー！"
    },
    {
      type: "voice",
      voiceVariant: "husky",
      banner: "🎸 突然イベント：寝起きで「ハスキー低音ボイス」になっちゃったキュー！"
    },
    {
      type: "voice",
      voiceVariant: "opera",
      banner: "🎭 突然イベント：歌に目覚めて「オペラ歌手ビブラート声」になったキュー！"
    }
  ];

  const picked = eventPool[Math.floor(randomVal * eventPool.length) % eventPool.length];
  const nextState = {
    ...state,
    colorVariant: picked.colorVariant || state.colorVariant,
    voiceVariant: picked.voiceVariant || state.voiceVariant,
    activeEventBanner: picked.banner
  };

  return {
    state: nextState,
    event: picked
  };
}

/**
 * Gets current status summary text for the UI bubble.
 */
export function getStatusSummary(state) {
  if (state.fullness <= DECAY_RATES.starvingThreshold) {
    return {
      statusTag: "おなかペコペコ限界！",
      statusColor: "#ff5c5c",
      bubbleText: "キュウぅぅ…おなかが減って力が出ないキュー…ごはんちょうだい…🐟"
    };
  }
  if (state.fullness <= DECAY_RATES.hungryThreshold) {
    return {
      statusTag: "おなかすいた",
      statusColor: "#ff9f43",
      bubbleText: "キュウ〜…おなかがグゥ〜って鳴ったキュー！おさかな食べたいな♪"
    };
  }
  if (state.mood <= 30) {
    return {
      statusTag: "さみしい",
      statusColor: "#6c8cff",
      bubbleText: "キュウ…なんだかさみしいキュー。なでなでしてほしいな…"
    };
  }
  if (state.form === "delinquent") {
    return {
      statusTag: "夜露死苦キュー！",
      statusColor: "#a55eea",
      bubbleText: "キュァ〜！今日もバリバリつっぱってるぜ！（でも撫でてくれてもいいんだぜ…）"
    };
  }
  if (state.form === "angel") {
    return {
      statusTag: "幸せいっぱい♡",
      statusColor: "#ff7eb6",
      bubbleText: "キュルルン♪ いつもかわいがってくれてありがとうキュー♡"
    };
  }
  if (state.fullness >= 85 && state.mood >= 85) {
    return {
      statusTag: "超ごきげん♪",
      statusColor: "#2ed573",
      bubbleText: "キューキュー♪ おなかもいっぱいで最高にごきげんだキュー！"
    };
  }
  return {
    statusTag: "元気いっぱい",
    statusColor: "#38ada9",
    bubbleText: "キューキュー♪ 画面をタッチしてなでたり、向きを変えて触ってね！"
  };
}

export {
  BODY_PARTS,
  FOODS,
  EVOLUTION_FORMS,
  COLOR_VARIANTS,
  VOICE_VARIANTS,
  SEASON_ACCESSORIES,
  RENDER_STYLES
};
