// What the local filter looks for. Never shown or logged. Lowercase, accents removed.

const list = (words: string): string[] => words.trim().split(/\s+/);

/** Blocked wherever they appear, even inside a longer word. No clean word contains these. */
export const ANYWHERE = list(`
  fuck phuck fcuk motherfucker bullshit asshole cocksuck faggot bitch slut porki
  chutiy chutia chutiya chutya chootiy madarch madarchod maderchod madharchod madrchod
  behench behenchod bhenchod bhenchot behnchod bhanchod benchod banchod penchod panchod
  bhosdi bhosad bhosda gaandu haramzad haramkhor bhadwa bhadwe bhadve bokachod lanjakod
  thevdiya thevidiya thevudiya thayoli erripuku
`);

/** Blocked only as a whole word, because clean words contain some of them: mishit, classic, snigger. */
export const WHOLE_WORDS = list(`
  shit shitty shithead shite shitting shitshow dipshit horseshit sht
  ass arse arsehole ashole dumbass jackass bastard basterd bstrd btch biatch
  cunt dick dickhead prick pussy whore wanker twat tosser scumbag
  fuk fuq fck fcker fcking fking fkin mofo
  retard retarded nigger nigga fag paki chink chinki chinky spic kike tranny
  rape rapist porn porno nude nudes idiot moron imbecile kys

  gandu gand gaand lauda laude loda lode lodu laudu lawda lawde lavda lavde lavdya lund
  chod chodu choda chodna chud chudai chut choot randi raand kutta kutte kutiya
  kamina kamine kameena kameene suar suwar harami haraami haramiyo tatti bhencho pencho
  jhatu jhaatu jhant jhaant hijda hijde katua katue bhimta bhimte chamar chamaar bhangi

  punda pundai ommala mayiru myre kunna koothi lanja dengu modda puku pooku
  kanjar khanki khankir zavadya bhikarchot bolimaga sulemaga
`);

/** Short forms. Only when typed as one word, so that somebody called M C Sharma can be mentioned. */
export const SHORT_FORMS = list('mc mkc tmkc tmkb bkl bsdk bhsdk mdrchd bhnchd stfu gtfo');

/** The same words in the scripts they belong to. No nukta, and one kind of nasal dot. */
export const OTHER_SCRIPTS = list(`
  चूतिय चुतिय मादरचोद बहनचोद भेनचोद भैनचोद भोसड चोदू गांडू गांड रंडी लौडा लौडे लंड हरामी हरामजाद भडवा भडवे झाटू
  புண்டை தேவடியா தேவிடியா தாயோளி லூசுக்கூதி లంజ మొడ్డ పూకు దెంగు മൈര് കുണ്ണ തായോളി
  খানকি বোকাচোদ চোদ ભોસડ ચોદ ਭੈਣਚੋਦ ਕੰਜਰ
`);

/** Rude only when said to somebody: "you are useless" is, "a useless shot" is not. */
export const INSULTS = list(`
  stupid dumb useless worthless pathetic trash garbage rubbish ugly loser fool clown disgusting
  brainless suck scum disgrace joke waste failure noob pig dog donkey monkey rat coward creep
  freak jerk crap nobody
`).join('|');

/** The same in Hinglish. "Pagal" is left out: friends call each other that all day. */
export const DESI_INSULTS = list(`
  gadha gadhe gadhi bewakoof bewkoof bevkoof nalayak nikamma nikamme ghatiya chapri kachra saala
  saale sala jaahil gawar gavar
`).join('|');

const FAMILY = '(self|family|mom|mum|mother|dad|father|parents|kids|sister|brother|wife)';

/** Threats and cruelty, tested against the cleaned-up text. */
export const PHRASES = [
  new RegExp(
    `\\b(kill|murder|stab|shoot|hang|burn|bomb|behead|lynch) ((you|u)(?! an? )\\b|(your|ur) ?${FAMILY}\\b)`,
  ),
  /\b(hope|want|wish) (you|u|he|she|they) (all )?(would )?(die|dies|died|dead|get hurt)\b/,
  /\bgo (and )?die\b/,
  /\bdrop dead\b/,
  /\b(i|we) (will|ll|gonna|am going to|are going to) (find|hurt) (you|u)\b/,
  /\bi know where (you|u) (live|stay|work)\b/,
  /\bi (really )?hate (you|u|all of you)\b/,
  /\b(get|go) back to (the|your) kitchen\b/,
  /\bgo back to (your country|where you came from|pakistan|bangladesh|china)\b/,
  // "I will beat you", "I will come home and beat you", "I will not leave you alive"
  /\b(tujh\w*|tumh\w*|ter[aei])\b.*\b(maa?r|kaa?t|jala|gaa?d)\w*( \w+)?(ung\w*|enge)\b/,
  /\bghar (pe |par )?(aa ?ke?|aakar)\b.*\bma+r/,
  /\bjaan se ma+r/,
  /\bzinda nahi ch\w*unga\b/,
  /\bteri (maa|ma|mummy|behen|behan|bhen)\b/,
  /\bullu k[aei] pat+h?[aei]\b/,
  // "bc" is Hindi abuse, but in English it is short for "because"
  /\bbc$|\bbc (mc|kya|ye|yeh|tu|tum|kaun|kaise|saala|sala|itna|kitna|aaj)\b/,
];
