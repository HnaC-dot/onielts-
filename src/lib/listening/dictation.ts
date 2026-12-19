import { canonicalizeNumberWords, expandAcceptedAnswerVariants } from "../test-grader";
import { listeningDictationTarget } from "./dictation-targets";
import { isListeningInstructionCue, listeningSectionContentStart } from "./playback";
import type { IeltsTest, ListeningCue, ListeningDictationTarget, TestQuestion } from "../types";

export type ClozeSegment = { text: string } | { blank: number };
export type ClozeCue = Omit<ListeningCue, "text"> & { segments: ClozeSegment[] };
export type DictationPlayback = NonNullable<ListeningDictationTarget["playback"]>;
export interface ClozePart {
  id: string;
  partNumber: number;
  title: string;
  audioUrl: string;
  audioDuration?: number;
  audioContentStart?: number;
  fallbackAudioUrls?: string[];
  cues: ClozeCue[];
  questions: number[];
  blankPlayback?: Record<number, DictationPlayback>;
}

interface BlankLocation {
  number: number;
  start: number;
  end: number;
}

const NON_CODE_WORDS = new Set([
  // Units & time markers
  "cm", "mm", "km", "kg", "mg", "ml", "am", "pm", "st", "nd", "rd", "th",
  "yr", "yrs", "hr", "hrs", "min", "mins", "gb", "mb", "kb", "hz", "oz", "lb", "lbs",
  // Common 1-4 letter English words that must never be collapsed into alphanumeric codes
  "a", "an", "at", "by", "in", "is", "it", "of", "on", "or", "to", "no", "so", "up",
  "we", "he", "me", "my", "us", "be", "do", "go", "if", "as", "per", "the", "and",
  "for", "but", "not", "you", "all", "any", "can", "had", "her", "was", "one", "our",
  "out", "day", "get", "has", "him", "his", "how", "man", "new", "now", "old", "see",
  "two", "way", "who", "did", "its", "let", "put", "say", "she", "too", "use", "box",
  "may", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
  "june", "july", "cent", "half", "past", "west", "east", "lane", "road", "park",
  "from", "over", "into", "with", "that", "this", "have", "will", "your", "they",
  "been", "more", "when", "very", "some", "time", "year", "week", "hour", "room",
  "flat", "hall", "gate", "door", "area", "site", "zone", "unit", "part", "line",
  "item", "list", "plan", "form", "card", "code", "name", "date", "cost", "rate",
  "size", "type", "side", "back", "left", "next", "last", "only", "both", "each",
  "much", "many", "most", "such", "less", "than", "then", "here", "just", "also",
  "well", "good", "best", "high", "long", "free", "full", "open", "near", "main",
  "city", "town", "shop", "cafe", "bank", "post", "mail", "book", "film", "show",
  "tour", "trip", "walk", "swim", "bike", "boat", "port", "hill", "lake", "wood",
  "tree", "bird", "fish", "food", "meal", "meat", "milk", "wine", "beer", "salt",
  "cake", "soup", "rice", "corn", "bean", "seed", "leaf", "soil", "rock", "sand",
  "gold", "iron", "coal", "wool", "silk", "heat", "cold", "wind", "rain", "snow",
  "fire", "dark", "blue", "pink", "grey", "gray", "warm", "cool", "safe", "fast",
  "slow", "wide", "deep", "tall", "soft", "hard", "loud", "calm", "rich", "poor",
  "real", "true", "fine", "nice", "kind", "easy", "busy", "late", "soon", "once",
  "ever", "even", "else", "away", "down", "end", "top", "low", "big", "red", "bus",
  "car", "fee", "tax", "age", "job", "pay", "map", "key", "row", "set", "lot", "bit",
  "due", "off", "own", "via", "bar", "gym", "pub", "spa", "zoo", "art", "law", "oil",
  "gas", "ice", "sea", "sun", "sky", "air", "cat", "dog", "pet", "po",
]);

const MONTH_CANON: Record<string, string> = {
  jan: "january", january: "january",
  feb: "february", february: "february",
  mar: "march", march: "march",
  apr: "april", april: "april",
  may: "may",
  jun: "june", june: "june",
  jul: "july", july: "july",
  aug: "august", august: "august",
  sep: "september", sept: "september", september: "september",
  oct: "october", october: "october",
  nov: "november", november: "november",
  dec: "december", december: "december",
};

const ALL_MONTHS_RE =
  "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec";
const UNAMBIGUOUS_MONTHS_RE =
  "january|jan|february|feb|april|apr|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec";

const HAS_PARTICIPLE_FOLLOWERS =
  "been|got|gotten|had|done|made|gone|come|taken|given|seen|known|become|shown|found|left|kept|lost|sent|built|spent|paid|bought|brought|thought|heard|told|felt|held|run|set|put|cut|led|met|grown|drawn|written|spoken|broken|chosen|driven|eaten|fallen|forgotten|hidden|risen|stolen|worn|won|begun|changed|increased|decreased|dropped|improved|developed|created|started|finished|stopped|moved|opened|closed|worked|lived|used|called|tried|asked|needed|wanted|happened|turned|passed|remained|continued|offered|reached|raised|reduced|caused|affected|helped|allowed|decided|planned|expected|agreed|managed|failed|learned|learnt|studied|visited|travelled|traveled|booked|ordered|joined|arrived|returned|waited|watched|looked|listened|talked|mentioned|explained|described|suggested|recommended|introduced|produced|designed|expanded|extended|demolished|removed|replaced|installed|repaired|fixed|cleaned|painted|printed|published|recorded|filmed|saved|shared|checked|confirmed|cancelled|canceled|updated|added|included|involved|required|provided|received|accepted|approved|selected|picked|discovered|identified|missed|damaged|destroyed|sold|earned|donated|collected|gathered|organised|organized|arranged|prepared|completed|achieved|succeeded";

const WOULD_FOLLOWERS =
  "be|have|like|love|prefer|hate|want|say|think|suggest|recommend|go|come|take|make|do|get|see|know|need|try|help|give|find|keep|put|let|call|ask|tell|use|work|wait|start|stop|move|stay|leave|pay|buy|bring|send|read|write|check|book|visit|join|hear|listen|look|watch|talk|speak|meet|enjoy|hope|wish|expect|agree|choose|pick|avoid|consider|advise|rather|never|probably|definitely|really|certainly|gladly|happily";

const HAD_FOLLOWERS =
  "better|been|had|already|done|gone|seen|made|taken|given|got|gotten|known|become|left|found|lost|built|bought|brought|thought|heard|told|felt|started|finished|worked|lived|visited|decided|planned|expected|agreed|managed|failed|learned|learnt|studied|moved|changed|forgotten|missed|written|spoken|eaten|chosen|run|set|put|sent|paid|spent|met|kept";

const UK_TO_US_SPELLING: Record<string, string> = {
  // -our -> -or
  colour: "color", colours: "colors", coloured: "colored", colourful: "colorful",
  favour: "favor", favours: "favors", favourite: "favorite", favourites: "favorites",
  favourable: "favorable", favourably: "favorably",
  behaviour: "behavior", behaviours: "behaviors", behavioural: "behavioral",
  neighbour: "neighbor", neighbours: "neighbors", neighbourhood: "neighborhood", neighbourhoods: "neighborhoods",
  harbour: "harbor", harbours: "harbors", labour: "labor", labours: "labors",
  honour: "honor", honours: "honors", humour: "humor", flavour: "flavor", flavours: "flavors",
  rumour: "rumor", rumours: "rumors", odour: "odor", odours: "odors",
  vigour: "vigor", endeavour: "endeavor", endeavours: "endeavors",
  parlour: "parlor", tumour: "tumor", armour: "armor", valour: "valor", splendour: "splendor",
  // -re -> -er
  centre: "center", centres: "centers", centred: "centered",
  theatre: "theater", theatres: "theaters",
  metre: "meter", metres: "meters", kilometre: "kilometer", kilometres: "kilometers",
  centimetre: "centimeter", centimetres: "centimeters", millimetre: "millimeter", millimetres: "millimeters",
  litre: "liter", litres: "liters", fibre: "fiber", fibres: "fibers",
  meagre: "meager", sombre: "somber", calibre: "caliber", manoeuvre: "maneuver", manoeuvres: "maneuvers",
  // -ise / -yse -> -ize / -yze
  organise: "organize", organises: "organizes", organised: "organized", organising: "organizing",
  organisation: "organization", organisations: "organizations", organiser: "organizer", organisers: "organizers",
  realise: "realize", realises: "realizes", realised: "realized", realising: "realizing", realisation: "realization",
  recognise: "recognize", recognises: "recognizes", recognised: "recognized", recognising: "recognizing", recognisable: "recognizable",
  specialise: "specialize", specialises: "specializes", specialised: "specialized", specialising: "specializing", specialisation: "specialization",
  authorise: "authorize", authorises: "authorizes", authorised: "authorized", authorising: "authorizing", authorisation: "authorization",
  criticise: "criticize", criticises: "criticizes", criticised: "criticized", criticising: "criticizing",
  emphasise: "emphasize", emphasises: "emphasizes", emphasised: "emphasized", emphasising: "emphasizing",
  minimise: "minimize", minimises: "minimizes", minimised: "minimized", minimising: "minimizing",
  maximise: "maximize", maximises: "maximizes", maximised: "maximized", maximising: "maximizing",
  modernise: "modernize", modernises: "modernizes", modernised: "modernized", modernising: "modernizing",
  prioritise: "prioritize", prioritises: "prioritizes", prioritised: "prioritized", prioritising: "prioritizing",
  publicise: "publicize", publicises: "publicizes", publicised: "publicized", publicising: "publicizing",
  summarise: "summarize", summarises: "summarizes", summarised: "summarized", summarising: "summarizing",
  utilise: "utilize", utilises: "utilizes", utilised: "utilized", utilising: "utilizing",
  analyse: "analyze", analyses: "analyzes", analysed: "analyzed", analysing: "analyzing",
  paralyse: "paralyze", paralysed: "paralyzed",
  categorise: "categorize", categorises: "categorizes", categorised: "categorized", categorising: "categorizing",
  commercialise: "commercialize", commercialised: "commercialized",
  customise: "customize", customises: "customizes", customised: "customized", customising: "customizing",
  digitise: "digitize", digitised: "digitized",
  economise: "economize", economised: "economized",
  equalise: "equalize", equalised: "equalized",
  familiarise: "familiarize", familiarised: "familiarized",
  finalise: "finalize", finalises: "finalizes", finalised: "finalized", finalising: "finalizing",
  generalise: "generalize", generalises: "generalizes", generalised: "generalized", generalising: "generalizing",
  globalise: "globalize", globalised: "globalized",
  harmonise: "harmonize", harmonised: "harmonized",
  hospitalise: "hospitalize", hospitalised: "hospitalized",
  industrialise: "industrialize", industrialised: "industrialized",
  legalise: "legalize", legalised: "legalized",
  localise: "localize", localised: "localized",
  memorise: "memorize", memorises: "memorizes", memorised: "memorized", memorising: "memorizing",
  neutralise: "neutralize", neutralised: "neutralized",
  normalise: "normalize", normalised: "normalized",
  optimise: "optimize", optimises: "optimizes", optimised: "optimized", optimising: "optimizing",
  patronise: "patronize", patronised: "patronized",
  penalise: "penalize", penalised: "penalized",
  personalise: "personalize", personalises: "personalizes", personalised: "personalized", personalising: "personalizing",
  polarise: "polarize", polarised: "polarized",
  popularise: "popularize", popularised: "popularized",
  privatise: "privatize", privatised: "privatized",
  rationalise: "rationalize", rationalised: "rationalized",
  revitalise: "revitalize", revitalised: "revitalized",
  revolutionise: "revolutionize", revolutionised: "revolutionized",
  socialise: "socialize", socialises: "socializes", socialised: "socialized", socialising: "socializing",
  stabilise: "stabilize", stabilises: "stabilizes", stabilised: "stabilized", stabilising: "stabilizing",
  standardise: "standardize", standardises: "standardizes", standardised: "standardized", standardising: "standardizing",
  subsidise: "subsidize", subsidises: "subsidizes", subsidised: "subsidized", subsidising: "subsidizing",
  symbolise: "symbolize", symbolises: "symbolizes", symbolised: "symbolized", symbolising: "symbolizing",
  sympathise: "sympathize", sympathises: "sympathizes", sympathised: "sympathized", sympathising: "sympathizing",
  synchronise: "synchronize", synchronises: "synchronizes", synchronised: "synchronized", synchronising: "synchronizing",
  urbanise: "urbanize", urbanised: "urbanized",
  visualise: "visualize", visualises: "visualizes", visualised: "visualized", visualising: "visualizing",
  vocalise: "vocalize", vocalised: "vocalized",
  // Common IELTS UK <-> US pairs
  programme: "program", programmes: "programs",
  licence: "license", licences: "licenses",
  practise: "practice", practises: "practices",
  defence: "defense", offence: "offense", pretence: "pretense",
  jewellery: "jewelry",
  catalogue: "catalog", catalogues: "catalogs",
  dialogue: "dialog", dialogues: "dialogs",
  travelling: "traveling", travelled: "traveled", traveller: "traveler", travellers: "travelers",
  cancelled: "canceled", cancelling: "canceling",
  modelling: "modeling", modelled: "modeled",
  labelled: "labeled", labelling: "labeling",
  counsellor: "counselor", counsellors: "counselors", counselling: "counseling",
  marvellous: "marvelous", woollen: "woolen",
  fulfil: "fulfill", fulfils: "fulfills", fulfilment: "fulfillment",
  enrol: "enroll", enrols: "enrolls", enrolment: "enrollment",
  skilful: "skillful", wilful: "willful",
  grey: "gray",
  aeroplane: "airplane", aeroplanes: "airplanes",
  tyre: "tire", tyres: "tires",
  storey: "story", storeys: "stories",
  artefact: "artifact", artefacts: "artifacts",
  plough: "plow", ploughs: "plows", ploughed: "plowed",
  mould: "mold", moulds: "molds", moulded: "molded",
  cosy: "cozy", kerb: "curb",
  cheque: "check", cheques: "checks",
  pyjamas: "pajamas",
  sceptic: "skeptic", sceptical: "skeptical", scepticism: "skepticism",
  aluminium: "aluminum",
  archaeology: "archeology", archaeological: "archeological", archaeologist: "archeologist", archaeologists: "archeologists",
  encyclopaedia: "encyclopedia", paediatric: "pediatric", anaesthetic: "anesthetic",
  ageing: "aging", judgement: "judgment", acknowledgement: "acknowledgment",
  yoghurt: "yogurt", omelette: "omelet", moustache: "mustache", axe: "ax",
  maths: "math", adviser: "advisor", advisers: "advisors",
  enquiry: "inquiry", enquiries: "inquiries",
  disc: "disk", discs: "disks",
  doughnut: "donut", doughnuts: "donuts",
  learnt: "learned", burnt: "burned", dreamt: "dreamed", spoilt: "spoiled",
};

const HAS_CONTRACTION_RE = new RegExp(
  `\\b(it|that|there|here|what|who|where|he|she)'s(?=\\s+(?:${HAS_PARTICIPLE_FOLLOWERS})\\b)`,
  "g",
);
const WOULD_CONTRACTION_RE = new RegExp(
  `\\b(i|you|he|she|it|we|they|that|there|who)'d(?=\\s+(?:${WOULD_FOLLOWERS})\\b)`,
  "g",
);
const HAD_CONTRACTION_RE = new RegExp(
  `\\b(i|you|he|she|it|we|they|that|there|who)'d(?=\\s+(?:${HAD_FOLLOWERS})\\b)`,
  "g",
);

const DAY_MONTH_RE = new RegExp(
  `\\b0?([1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${ALL_MONTHS_RE})\\b`,
  "g",
);
const UNAMBIGUOUS_MONTH_DAY_RE = new RegExp(
  `\\b(${UNAMBIGUOUS_MONTHS_RE})\\s+(?:the\\s+)?0?([1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?\\b`,
  "g",
);
const AMBIGUOUS_MONTH_DAY_RE =
  /\b(may|march|mar)\s+(?:the\s+0?([1-9]|[12]\d|3[01])(?:st|nd|rd|th)?|0?([1-9]|[12]\d|3[01])(?:st|nd|rd|th)?(?=$|\s+(?:19\d\d|20\d\d|in|on|at|to|from|until|till|by|and|or|this|next|last)\b))\b/g;

function expandContractions(input: string): string {
  return input
    .replace(/\bcan't\b|\bcannot\b|\bcant\b/g, "can not")
    .replace(/\bwon't\b|\bwont\b/g, "will not")
    .replace(/\bshan't\b/g, "shall not")
    .replace(/\b(do|does|did|is|are|was|were|have|has|had|would|could|should|might|must|need)n'?t\b/g, "$1 not")
    .replace(/\bi'm\b/g, "i am")
    .replace(/\b(you|we|they)'re\b/g, "$1 are")
    .replace(/\b(i|you|we|they|could|would|should|might|must)'ve\b/g, "$1 have")
    .replace(/\b(i|you|he|she|it|we|they|that|there|who)'ll\b/g, "$1 will")
    .replace(/\blet's\b/g, "let us")
    .replace(HAS_CONTRACTION_RE, "$1 has")
    .replace(/\b(it|that|there|here|what|who|where|he|she)'s\b/g, "$1 is")
    .replace(HAD_CONTRACTION_RE, "$1 had")
    .replace(WOULD_CONTRACTION_RE, "$1 would");
}

function isAlphanumericCodeTokens(tokens: string[]): boolean {
  if (tokens.length < 2) return false;
  const compact = tokens.join("");
  if (compact.length < 4 || compact.length > 12) return false;
  if (!(/\d/.test(compact) && /[a-z]/.test(compact))) return false;
  // Standard UK/alphanumeric postcode: e.g. "pe9 7qt", "dw30 7yz", "gt8 2lc"
  if (tokens.length === 2 && /^[a-z]{1,2}\d[a-z0-9]?$/.test(tokens[0]) && /^\d[a-z]{2}$/.test(tokens[1])) {
    return true;
  }
  // Spelled-out / segmented reference codes: e.g. "g t 8 2 l c", "9 9 4 5 7 8 e d", "e 738 2991 tp", "ch 409"
  for (const token of tokens) {
    if (!/^[a-z0-9]{1,4}$/.test(token)) return false;
    if (NON_CODE_WORDS.has(token)) return false;
    // Ordinals ("1st", "15th") and decades ("65s", "1950s") are not code tokens.
    if (/^\d+(?:st|nd|rd|th|s)$/.test(token)) return false;
    // Pure alphabetic tokens in codes are single letters or 2-letter prefixes/suffixes (not 3-4 letter words).
    if (/^[a-z]+$/.test(token) && token.length > 2) return false;
  }
  return true;
}

export function normalizeDictationPhrase(value: string): string {
  const lowered = value
    .normalize("NFKC")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'");

  const withUnitsAndFormats = expandContractions(lowered)
    // Remove thousands commas and space-grouped thousands: "2,020" / "1 100" -> "2020" / "1100"
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(?<!\d)(\d{1,3}(?: \d{3})+)(?!\d)/g, (match) => match.replace(/ /g, ""))
    // Percentages: "20%", "20 %", "20 per cent" -> "20 percent"
    .replace(/(\d)\s*%/g, "$1 percent")
    .replace(/\bper\s+cent\b/g, "percent")
    // Currencies: "£15" -> "15 pounds", "$50" -> "50 dollars", "€20" -> "20 euros"
    .replace(/£\s*(\d+(?:\.\d+)?)/g, "$1 pounds")
    .replace(/\$\s*(\d+(?:\.\d+)?)/g, "$1 dollars")
    .replace(/€\s*(\d+(?:\.\d+)?)/g, "$1 euros")
    .replace(/\b(\d+(?:\.\d+)?)\s+(pound|dollar|euro)\b/g, "$1 $2s")
    // Clock times with am/pm: "10.00 p.m." / "10:00 pm" / "10pm" -> "10 pm"; "09:30a.m." -> "9 30 am"
    .replace(/\b0?([1-9]|1[0-2])[:.]00\s*([ap])\.?m\.?\b/g, "$1 $2m")
    .replace(/\b0?([1-9]|1[0-2])[:.]([0-5]\d)\s*([ap])\.?m\.?\b/g, "$1 $2 $3m")
    .replace(/\b0?([1-9]|1[0-2])\s*([ap])\.?m\.?\b/g, "$1 $2m")
    .replace(/\b([ap])\.m\.?(?![a-z])/g, "$1m")
    // Colon times without am/pm: "9:00" -> "9", "08:30" -> "8 30", "8:30" -> "8 30"
    .replace(/\b0?(\d{1,2}):00\b/g, "$1")
    .replace(/\b0?(\d{1,2}):([0-5]\d)\b/g, "$1 $2")
    // Dot-format whole numbers & decimals: "2.00" -> "2", "09.30" -> "9 30", "67.50" -> "67.5", "7.20 pounds" -> "7.2 pounds"
    .replace(/\b0?(\d+)\.00\b/g, "$1")
    .replace(/\b0([1-9])\.([0-5]\d)\b/g, "$1 $2")
    .replace(
      /\b(\d+)\.(\d*[1-9])0+(?=\s*(?:percent|pounds|dollars|euros|cm|mm|km|kg|mg|ml|metres?|meters?|litres?|liters?|million|thousand)\b)/g,
      "$1.$2",
    )
    .replace(/\b(0|[1-9]\d{2,}|1[3-9]|[2-9]\d)\.(\d*[1-9])0+\b/g, "$1.$2");

  const preNormalized = withUnitsAndFormats
    .replace(/'/g, "")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const withNumbers = canonicalizeNumberWords(preNormalized)
    // Spoken clock expressions: "half past 9" -> "9 30", "quarter past 9" -> "9 15", "quarter to 10" -> "9 45", "9 o clock" -> "9"
    .replace(/\bhalf past (1[0-2]|[1-9])\b/g, "$1 30")
    .replace(/\b(?:a )?quarter past (1[0-2]|[1-9])\b/g, "$1 15")
    .replace(/\b(?:a )?quarter to (1[0-2]|[1-9])\b/g, (_, h: string) => {
      const hour = Number(h);
      return `${hour === 1 ? 12 : hour - 1} 45`;
    })
    .replace(/\b(1[0-2]|[1-9])\s+o\s*clock\b/g, "$1")
    // Dates: "15th of May" / "15th May" / "May 15" / "May the 15th" -> "15 may"
    .replace(DAY_MONTH_RE, (_, day: string, month: string) => `${Number(day)} ${MONTH_CANON[month] ?? month}`)
    .replace(UNAMBIGUOUS_MONTH_DAY_RE, (_, month: string, day: string) => `${Number(day)} ${MONTH_CANON[month] ?? month}`)
    .replace(AMBIGUOUS_MONTH_DAY_RE, (_, month: string, dayA: string | undefined, dayB: string | undefined) => {
      const day = dayA ?? dayB ?? "";
      return `${Number(day)} ${MONTH_CANON[month] ?? month}`;
    })
    // Common compound variants in IELTS Listening (hyphenated/spaced <-> joined)
    .replace(/\bwi fi\b/g, "wifi")
    .replace(/\be (mails?)\b/g, "e$1")
    .replace(/\bweb (sites?)\b/g, "web$1")
    .replace(/\b(north|south) (east|west)(ern)?\b/g, "$1$2$3")
    .replace(/\bhalf way\b/g, "halfway")
    .replace(/\bphoto (cards?)\b/g, "photo$1")
    .replace(/\bon line\b/g, "online")
    .replace(/\boff line\b/g, "offline")
    .replace(/\bweek (ends?)\b/g, "week$1");

  const tokens = withNumbers
    .split(" ")
    .filter(Boolean)
    .map((token) => UK_TO_US_SPELLING[token] ?? token);

  // Collapse phone numbers / multi-group digit sequences (>= 7 digits, e.g. "07788 136711").
  if (tokens.length >= 2 && tokens.every((t) => /^\d+$/.test(t))) {
    const compact = tokens.join("");
    if (compact.length >= 7) return compact;
  }
  // Collapse postcodes / spelled-out alphanumeric reference codes (e.g. "G-T-8, 2-L-C", "GT8 2LC", "9 9 4 5 7 8 E D")
  if (isAlphanumericCodeTokens(tokens)) {
    return tokens.join("");
  }
  return tokens.join(" ");
}

export function isDictationAnswerCorrect(
  userAnswer: string,
  expected: string,
  accepted?: readonly string[],
): boolean {
  const normalizedUser = normalizeDictationPhrase(userAnswer);
  if (!normalizedUser) return false;
  const candidates = accepted?.length ? accepted : [expected];
  return candidates.some((candidate) => normalizeDictationPhrase(candidate) === normalizedUser);
}

/**
 * Resolve the playable audio range for a dictation cue line, honoring per-blank
 * `blankPlayback` overrides on both single-blank and multi-blank cues so spoken
 * answers extending past the raw cue bounds are never cut off.
 */
export function resolveDictationCuePlayback(
  cue: Pick<ClozeCue, "startTime" | "endTime" | "segments">,
  blankPlayback?: Record<number, DictationPlayback>,
): DictationPlayback {
  const blanks = cue.segments.flatMap((segment) => ("blank" in segment ? [segment.blank] : []));
  const overrides = blanks
    .map((n) => blankPlayback?.[n])
    .filter(
      (pb): pb is DictationPlayback =>
        Boolean(pb) &&
        Number.isFinite(pb!.startTime) &&
        Number.isFinite(pb!.endTime) &&
        pb!.endTime > pb!.startTime,
    );

  if (blanks.length === 1 && overrides.length === 1) {
    return overrides[0];
  }
  if (overrides.length > 0) {
    const startTimes = overrides.map((pb) => pb.startTime);
    const endTimes = overrides.map((pb) => pb.endTime);
    if (cue.endTime - cue.startTime < 0.4) {
      return {
        startTime: Math.min(...startTimes),
        endTime: Math.max(...endTimes),
      };
    }
    return {
      startTime: Math.min(cue.startTime, ...startTimes),
      endTime: Math.max(cue.endTime, ...endTimes),
    };
  }
  return { startTime: cue.startTime, endTime: cue.endTime };
}

export function phraseMatch(text: string, phrase: string): { index: number; length: number } | undefined {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").exec(text);
  if (exact) return { index: exact.index, length: exact[0].length };
  const wanted = normalizeDictationPhrase(phrase);
  if (!wanted) return undefined;
  // Keep the original offsets so the transcript keeps its spelling and punctuation.
  // Tokenize currency symbols separately from formatted numbers so bare numeric answers
  // (e.g. "1100") match "$1,100" -> "1,100" without swallowing the leading "$", while
  // currency phrases (e.g. "$1,100" or "50 dollars") span both tokens cleanly.
  const tokens = [
    ...text.matchAll(
      /[£$€]|(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?(?![\p{L}])|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*%?/gu,
    ),
  ];
  const maxTokens = wanted.split(" ").length + 4;
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens[i].index;
    for (let j = i; j < Math.min(tokens.length, i + maxTokens); j++) {
      const end = tokens[j].index + tokens[j][0].length;
      if (normalizeDictationPhrase(text.slice(start, end)) === wanted) {
        return { index: start, length: end - start };
      }
    }
  }
  // Match spelled-out postcodes or reference codes (e.g. "G-T-8, 2-L-C" for "GT8 2LC").
  const compactWanted = wanted.replace(/\s+/g, "");
  if (/^(?=.*\d)(?=.*[a-z])[a-z0-9]{4,12}$/i.test(compactWanted)) {
    for (let i = 0; i < tokens.length; i++) {
      const start = tokens[i].index;
      let joined = "";
      for (let j = i; j < Math.min(tokens.length, i + compactWanted.length + 2); j++) {
        if (tokens[j][0].length > 4) break;
        joined += tokens[j][0].toLowerCase();
        if (joined === compactWanted) {
          const end = tokens[j].index + tokens[j][0].length;
          return { index: start, length: end - start };
        }
        if (joined.length >= compactWanted.length) break;
      }
    }
  }
  return undefined;
}

const wordCount = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;

function extractExplanationQuote(explanationVi?: string): string | undefined {
  if (!explanationVi) return undefined;
  // 1. Legacy single-line format: `Đáp án đúng: A. Trích dẫn: "..."`
  const legacy = explanationVi.match(/^Đáp án đúng: [^\n]+? Trích dẫn: "([^"\n]+)"$/)?.[1]?.trim();
  if (legacy) return legacy;
  // 2. Structured Markdown format (upgraded 242+ tests):
  //    `- **Trích dẫn câu thoại:** *"..."*` or `Trích dẫn câu thoại: “...”`
  const structured =
    explanationVi.match(/\*\*Trích dẫn(?:\s+câu\s+thoại)?:\*\*\s*\*{0,2}[“"]([^”"\n]+)[”"]\*{0,2}/i)?.[1]?.trim() ??
    explanationVi.match(/Trích dẫn(?:\s+câu\s+thoại)?\s*:\s*\*{0,2}[“"]([^”"\n]+)[”"]\*{0,2}/i)?.[1]?.trim();
  return structured || undefined;
}

function cleanQuoteClause(raw: string): string {
  return raw
    .replace(/^[*_"'“”\s]+|[*_"'“”\s]+$/g, "")
    .replace(/^[A-Z][A-Za-z .'-]{0,24}:\s+/, "")
    .replace(/[.!?;,:\s]+$/, "")
    .trim();
}

export function quotedClues(question: TestQuestion, section: IeltsTest["sections"][number]): string[] {
  const group = section.groups?.find((g) => g.questionIds.includes(question.id));
  if (group?.type === "mcq_multi" || !(question.options?.length || group?.answerBank?.length)) return [];
  const rawQuote = extractExplanationQuote(question.explanation_vi);
  if (!rawQuote) return [];

  const cleanedFull = cleanQuoteClause(rawQuote);
  const fullSize = wordCount(cleanedFull);
  if (fullSize < 4) return [];

  // Short, clean quote without question marks or ellipsis can be used directly
  if (!/(?:\.\.\.|…|\?)/.test(cleanedFull) && fullSize <= 14) {
    return [cleanedFull];
  }

  // Split multi-sentence / punctuated / dashed quotes into dictation-sized clauses (4–14 words)
  const clauses = rawQuote
    .split(/(?<!\d)[.!?;](?=\s|$)|\.\.\.|…|,(?=\s|$)|\s+[–—-]\s+/)
    .map(cleanQuoteClause)
    .filter((clause) => {
      if (!clause || /\?/.test(clause)) return false;
      const n = wordCount(clause);
      return n >= 4 && n <= 14;
    });

  if (clauses.length > 0) {
    return [...new Set(clauses)];
  }

  // Fallback for a single unpunctuated clause of 15–24 words: split on major conjunctions, else keep if <= 20 words
  const conjClauses = cleanedFull
    .split(/\s+(?:and|but|so|because|while|although)\s+/i)
    .map(cleanQuoteClause)
    .filter((clause) => {
      if (!clause || /\?/.test(clause)) return false;
      const n = wordCount(clause);
      return n >= 4 && n <= 14;
    });
  if (conjClauses.length > 0) {
    return [...new Set(conjClauses)];
  }

  if (!/(?:\.\.\.|…|\?)/.test(cleanedFull) && fullSize <= 20) {
    return [cleanedFull];
  }
  return [];
}

function answerCandidates(q: TestQuestion, testPart: IeltsTest["sections"][number]) {
  const group = testPart.groups?.find((g) => g.questionIds.includes(q.id));
  // Multi-select stores a shared answer list per row. Use the original slot order.
  const keys =
    group?.type === "mcq_multi" && group.questionIds.length > 1
      ? q.correctAnswers.slice(group.questionIds.indexOf(q.id), group.questionIds.indexOf(q.id) + 1)
      : q.correctAnswers;
  const isChoice = Boolean(q.options?.length || group?.answerBank?.length);
  return keys.flatMap((answer) => {
    if (!isChoice || !/^[a-z]$/i.test(answer)) return [answer];
    const id = answer.toUpperCase();
    const option = q.options?.find((item) => item.startsWith(`${id}. `));
    const item = group?.answerBank?.find((option) => option.id === id);
    return option ? [option.slice(3)] : item ? [item.text] : [];
  });
}

function buildAcceptedVariantsForBlank(
  question: TestQuestion,
  section: IeltsTest["sections"][number],
  expected: string,
  matchedViaAnswer: boolean,
): string[] {
  const out = [expected];
  const group = section.groups?.find((g) => g.questionIds.includes(question.id));
  const isChoice = Boolean(question.options?.length || group?.answerBank?.length);
  if (isChoice) return out;
  // For non-choice completion blanks, accept official IELTS answer variants unless the blank
  // is a long multi-word spoken clause (> 4 words) that must be transcribed in full.
  if (matchedViaAnswer || wordCount(expected) <= 4) {
    for (const variant of expandAcceptedAnswerVariants(question.correctAnswers)) {
      if (variant.trim() && !out.includes(variant)) {
        out.push(variant);
      }
    }
  }
  return out;
}

/** Build numbered blanks from cues that contain the actual spoken answer. */
export function buildListeningDictation(test: IeltsTest) {
  if (test.skill !== "listening") return null;
  const key: Record<number, string> = {};
  const accepted: Record<number, string[]> = {};
  const parts: ClozePart[] = [];

  for (const [index, section] of test.sections.entries()) {
    if (!section.audioUrl) continue;
    const transcript = section.transcript ?? [];
    const cues = new Map(transcript.map((cue) => [cue.id, cue]));
    const locations = new Map<string, BlankLocation[]>();
    const blankPlayback: Record<number, DictationPlayback> = {};

    function reserve(
      question: TestQuestion,
      cue: ListeningCue,
      phrase: string,
      matchedViaAnswer: boolean,
    ): boolean {
      const match = phraseMatch(cue.text, phrase);
      if (!match) return false;
      const start = match.index;
      const end = start + match.length;
      const existing = locations.get(cue.id) ?? [];
      if (existing.some((item) => start < item.end && end > item.start)) return false;
      existing.push({ number: question.number, start, end });
      locations.set(cue.id, existing);
      const expected = cue.text.slice(start, end);
      key[question.number] = expected;
      accepted[question.number] = buildAcceptedVariantsForBlank(
        question,
        section,
        expected,
        matchedViaAnswer,
      );
      return true;
    }

    // Reserve imported question-level dictation targets and legacy manual targets first.
    for (const question of section.questions) {
      const imported = question.dictation?.find((item) => (item.questionNumber ?? question.number) === question.number);
      if (imported) {
        const cue = cues.get(imported.transcriptId);
        if (cue && reserve(question, cue, imported.phrase, false)) {
          if (imported.playback) blankPlayback[question.number] = imported.playback;
          continue;
        }
      }
      const chosen = listeningDictationTarget(test.slug, question.number);
      if (!chosen) continue;
      const cue = cues.get(chosen[0]);
      if (cue) reserve(question, cue, chosen[1], false);
    }
    for (const question of section.questions) {
      if (key[question.number]) continue;
      const candidates = answerCandidates(question, section).filter((value) => value.trim());
      for (const evidence of question.evidence ?? []) {
        const cue = cues.get(evidence.transcriptId);
        if (cue && candidates.some((phrase) => reserve(question, cue, phrase, true))) break;
      }
    }
    for (const question of section.questions) {
      if (key[question.number]) continue;
      const ids = [...new Set((question.evidence ?? []).map((evidence) => evidence.transcriptId))];
      const clauses = quotedClues(question, section);
      // Prefer clauses that appear unambiguously in a single evidence cue.
      for (const phrase of clauses) {
        const matchedCues = ids.flatMap((id) => {
          const cue = cues.get(id);
          return cue && !isListeningInstructionCue(cue.text) && phraseMatch(cue.text, phrase) ? [cue] : [];
        });
        if (matchedCues.length === 1 && reserve(question, matchedCues[0], phrase, false)) {
          break;
        }
      }
    }

    parts.push({
      id: section.id,
      partNumber: index + 1,
      title: section.title,
      audioUrl: section.audioUrl,
      audioDuration: section.audioDuration,
      audioContentStart: listeningSectionContentStart(section),
      ...(Object.keys(blankPlayback).length ? { blankPlayback } : {}),
      fallbackAudioUrls: section.fallbackAudioUrls,
      questions: section.questions.filter((q) => key[q.number]).map((q) => q.number),
      cues: transcript.map(({ text, ...cue }) => {
        const segments: ClozeSegment[] = [];
        let cursor = 0;
        for (const item of [...(locations.get(cue.id) ?? [])].sort((a, b) => a.start - b.start)) {
          if (item.start > cursor) segments.push({ text: text.slice(cursor, item.start) });
          segments.push({ blank: item.number });
          cursor = item.end;
        }
        if (cursor < text.length) segments.push({ text: text.slice(cursor) });
        return { ...cue, segments };
      }),
    });
  }
  return { parts, key, accepted };
}
