// What the local filter looks for. Never shown or logged. Lowercase, accents removed.

/** Blocked wherever they appear, even inside a longer word. No clean word contains these. */
export const ANYWHERE = [
  'fuck',
  'motherf',
  'bullshit',
  'asshole',
  'cocksuck',
  'faggot',
  'chutiy',
  'chutia',
  'madarch',
  'madarchod',
  'behench',
  'bhench',
  'bhenchod',
  'gaandu',
  'bhosdi',
  'bhosad',
  'harami',
];

/** Blocked only as a whole word, because clean words contain some of them: mishit, classic, snigger. */
export const WHOLE_WORDS = [
  'shit',
  'shitty',
  'shithead',
  'ass',
  'arsehole',
  'bastard',
  'bitch',
  'cunt',
  'dick',
  'dickhead',
  'prick',
  'slut',
  'whore',
  'wanker',
  'twat',
  'retard',
  'retarded',
  'nigger',
  'nigga',
  'fag',
  'paki',
  'chink',
  'spic',
  'kike',
  'tranny',
  'rape',
  'rapist',
  'porn',
  'nude',
  'idiot',
  'moron',
  'imbecile',
  'scumbag',
  'kys',
  'gandu',
  'lauda',
  'loda',
  'randi',
  'kutta',
  'kutte',
  'kamina',
  'kamine',
  'saala',
  'suar',
  'chod',
];

/** Rude only when said to somebody: "you are useless" is, "a useless shot" is not. */
export const INSULTS =
  'stupid|dumb|useless|worthless|pathetic|trash|garbage|ugly|loser|fool|clown|disgusting|brainless|suck|scum|disgrace';

/** Threats and cruelty, tested against the cleaned-up text. */
export const PHRASES = [
  /\b(kill|murder|stab|shoot|hang|burn|bomb|behead|lynch) (you|u|yourself|urself|your|ur)\b/,
  /\b(hope|want|wish) (you|u|he|she|they) (all )?(would )?(die|dies|died|dead|get hurt)\b/,
  /\bgo (and )?die\b/,
  /\bdrop dead\b/,
  /\b(i|we) (will|ll|gonna|am going to|are going to) (find|hurt) (you|u)\b/,
  /\bi (really )?hate (you|u|all of you)\b/,
];
