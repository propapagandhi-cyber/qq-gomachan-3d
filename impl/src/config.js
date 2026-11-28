// Configuration and constants for "さわれる！QQゴマちゃん 3D"

export const APP_TITLE = "さわれる！QQゴマちゃん 3D";
export const STORAGE_KEY = "qq_gomachan_3d_state_v1";

export const INITIAL_STATS = {
  fullness: 75,
  mood: 80,
  affection: 0,
  energy: 100
};

export const DECAY_RATES = {
  fullnessPerHour: 10,       // Decreases by 10 per hour
  moodPerHour: 8,            // Decreases by 8 per hour
  hungryThreshold: 30,       // Below 30% is hungry ("おなかペコペコ")
  starvingThreshold: 10,     // Below 10% is very hungry
  hungryMoodPenaltyFactor: 1.8, // Mood drops faster when hungry
  maxOfflineHours: 24        // Cap single offline calculation
};

export const BODY_PARTS = {
  head: {
    id: "head",
    label: "あたま",
    tapMoodDelta: 4,
    strokeMoodDelta: 8,
    affectionDelta: 3,
    cryType: "happy_long",
    messages: [
      "キュ〜〜♪（あたま撫でられてうっとり！）",
      "キューキュー♡（もっと撫でて〜！）",
      "キュルルン♪（ごきげん！）"
    ]
  },
  face: {
    id: "face",
    label: "ほっぺ・お顔",
    tapMoodDelta: 4,
    strokeMoodDelta: 7,
    affectionDelta: 3,
    cryType: "cute_short",
    messages: [
      "キュー♪（ほっぺがぷにぷに！）",
      "キュッ♡（首をかしげて甘えてる）",
      "キュ〜〜♪（おひげがピクピクしてる）"
    ]
  },
  belly: {
    id: "belly",
    label: "おなか",
    tapMoodDelta: 5,
    strokeMoodDelta: 10,
    affectionDelta: 4,
    cryType: "belly_joy",
    messages: [
      "キュルル〜〜♡（コロンと仰向けでおなか見せてる！）",
      "キューキュー♪（おなかポンポン気持ちいい〜！）",
      "キュ〜〜ン♡（手足をパタパタして大喜び！）"
    ]
  },
  back: {
    id: "back",
    label: "せなか",
    tapMoodDelta: 3,
    strokeMoodDelta: 6,
    affectionDelta: 2,
    cryType: "purr",
    messages: [
      "キュルル…♪（せなかがモチモチ揺れてる）",
      "キュー♪（安心してるみたい）",
      "キュ〜♡（すべすべで気持ちいい！）"
    ]
  },
  tail: {
    id: "tail",
    label: "しっぽ（後ろヒレ）",
    tapMoodDelta: 2,
    strokeMoodDelta: 3,
    affectionDelta: 1,
    cryType: "surprised",
    messages: [
      "キュッ！？（しっぽがくすぐったくてビクッとした！）",
      "キュキュー！（パタパタ後ろヒレを振ってる）",
      "キュァ！（あんまりツンツンすると怒っちゃうかも？）"
    ]
  }
};

export const FOODS = {
  fish: {
    id: "fish",
    name: "新鮮おさかな",
    icon: "🐟",
    description: "ゴマちゃんの大好物！おなかがしっかり膨れます",
    fullnessDelta: 35,
    moodDelta: 10,
    affectionDelta: 5,
    category: "healthy",
    color: "#5ab4ff"
  },
  shrimp: {
    id: "shrimp",
    name: "ぷりぷり甘エビ",
    icon: "🦐",
    description: "甘くておいしいエビ！かわいさ＆ごきげんアップ",
    fullnessDelta: 22,
    moodDelta: 18,
    affectionDelta: 6,
    category: "healthy",
    color: "#ff7e6b"
  },
  cake: {
    id: "cake",
    name: "氷のスペシャルおやつ",
    icon: "🧁",
    description: "甘〜いおやつ！食べすぎると不良や食いしん坊になるかも？",
    fullnessDelta: 15,
    moodDelta: 25,
    affectionDelta: 4,
    category: "snack",
    color: "#ff9ad5"
  }
};

export const EVOLUTION_FORMS = {
  baby: {
    id: "baby",
    name: "ベビーゴマちゃん",
    badge: "🍼 ベビー期",
    description: "生まれたての真っ白でもちもちなゴマちゃん。キューキュー鳴いて甘えます。",
    scale: [1.0, 1.0, 1.0],
    pitchMultiplier: 1.0
  },
  angel: {
    id: "angel",
    name: "てんしゴマちゃん",
    badge: "👼 ますますかわいい進化",
    description: "愛情たっぷりに育てられた究極にかわいい姿！天使の輪とキラキラおめめで甘えます。",
    scale: [1.02, 1.02, 1.02],
    pitchMultiplier: 1.15
  },
  delinquent: {
    id: "delinquent",
    name: "ツッパリ不良ゴマちゃん",
    badge: "🕶️ 不良ゴマちゃん進化",
    description: "おやつ過多やしっぽツンツン・空腹でちょいワルに進化！でも撫でるとすぐデレます。",
    scale: [1.05, 1.0, 1.05],
    pitchMultiplier: 0.78
  },
  chubby: {
    id: "chubby",
    name: "まんまる大福ゴマちゃん",
    badge: "🍡 食いしん坊進化",
    description: "いつもおなかいっぱい！大福みたいにモチモチまんまるに育った幸せゴマちゃん。",
    scale: [1.26, 1.12, 1.22],
    pitchMultiplier: 0.92
  }
};

export const COLOR_VARIANTS = {
  white: {
    id: "white",
    name: "純白ゴマちゃん",
    bodyColor: [1.0, 1.0, 1.0],
    bellyColor: [1.0, 1.0, 1.0],
    spotColor: [0.85, 0.88, 0.92]
  },
  sakura: {
    id: "sakura",
    name: "さくらピンク",
    bodyColor: [1.0, 0.88, 0.93],
    bellyColor: [1.0, 0.95, 0.97],
    spotColor: [0.95, 0.72, 0.82]
  },
  gold: {
    id: "gold",
    name: "ラッキーゴールデン",
    bodyColor: [1.0, 0.93, 0.68],
    bellyColor: [1.0, 0.97, 0.85],
    spotColor: [0.92, 0.78, 0.38]
  },
  mint: {
    id: "mint",
    name: "オーロラミント",
    bodyColor: [0.85, 0.98, 0.95],
    bellyColor: [0.94, 1.0, 0.98],
    spotColor: [0.65, 0.88, 0.84]
  },
  tan: {
    id: "tan",
    name: "こんがり日焼け",
    bodyColor: [0.88, 0.74, 0.60],
    bellyColor: [0.95, 0.86, 0.76],
    spotColor: [0.68, 0.52, 0.38]
  }
};

export const VOICE_VARIANTS = {
  normal: {
    id: "normal",
    name: "いつものキューキュー声",
    pitchOffset: 1.0,
    vibratoDepth: 15,
    vibratoRate: 12,
    waveform: "sine"
  },
  fairy: {
    id: "fairy",
    name: "妖精ハイトーンボイス",
    pitchOffset: 1.32,
    vibratoDepth: 25,
    vibratoRate: 16,
    waveform: "sine"
  },
  husky: {
    id: "husky",
    name: "寝起きハスキー低音ボイス",
    pitchOffset: 0.72,
    vibratoDepth: 10,
    vibratoRate: 8,
    waveform: "triangle"
  },
  opera: {
    id: "opera",
    name: "オペラ歌手ビブラート",
    pitchOffset: 1.08,
    vibratoDepth: 55,
    vibratoRate: 7,
    waveform: "triangle"
  }
};

export const SEASON_ACCESSORIES = {
  none: { id: "none", name: "なし" },
  santa: { id: "santa", name: "🎄 クリスマスサンタ帽" },
  mikan: { id: "mikan", name: "🍊 お正月かがみもちミカン" },
  ribbon: { id: "ribbon", name: "🎀 おめかしピンクリボン" },
  crown: { id: "crown", name: "👑 なかよしキング王冠" }
};

export const RENDER_STYLES = {
  illust: {
    id: "illust",
    name: "イラスト風（フラット）",
    shortLabel: "🎨 イラスト風",
    description: "参照イラストに忠実な真っ白ボディ＋くっきり焦げ茶輪郭線"
  },
  plush: {
    id: "plush",
    name: "ぬいぐるみ風（立体ツヤ）",
    shortLabel: "🧸 ぬいぐるみ風",
    description: "イラストの可愛さにふんわり立体陰影とやわらかな毛並みツヤを追加"
  }
};
