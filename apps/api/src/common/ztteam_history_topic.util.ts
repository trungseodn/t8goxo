/**
 * ZTTeam Smart English History Filter & Viral Topic-Affinity Utilities
 * - Tier-1 fast heuristic gatekeeper (English-only + History-only)
 * - Canonical History taxonomy (Era + Subtopic + Entity Tags)
 * - Topic similarity scoring (0..100) for viral-wave matching
 */

export interface ZTTeamTopicMetadata {
  era: string;
  subtopic: string;
  tags: string[];
}

export interface ZTTeamHeuristicCheckResult {
  passed: boolean;
  code?: 'SKIPPED_NON_ENGLISH' | 'SKIPPED_NON_HISTORY';
  reason?: string;
}

export const ZTTEAM_CANONICAL_ERAS = [
  'ww2',
  'ww1',
  'cold_war',
  'vietnam_war',
  'civil_war',
  'ancient',
  'medieval',
  'renaissance_early_modern',
  '19th_century',
  '20th_century',
  'space_age',
  'maritime',
  'american_frontier',
  'other_history',
] as const;

export const ZTTEAM_CANONICAL_SUBTOPICS = [
  'military_battle',
  'generals_leaders',
  'weapons_tanks',
  'aviation',
  'naval',
  'espionage',
  'survival',
  'inventions',
  'archaeology',
  'royalty',
  'disasters',
  'everyday_life',
] as const;

const ERA_LABELS: Record<string, string> = {
  ww2: 'World War II',
  ww1: 'World War I',
  cold_war: 'Cold War',
  vietnam_war: 'Vietnam War',
  civil_war: 'Civil War',
  ancient: 'Ancient History',
  medieval: 'Medieval Era',
  renaissance_early_modern: 'Early Modern',
  '19th_century': '19th Century',
  '20th_century': '20th Century',
  space_age: 'Space Age',
  maritime: 'Maritime History',
  american_frontier: 'American Frontier',
  other_history: 'General History',
};

const SUBTOPIC_LABELS: Record<string, string> = {
  military_battle: 'Battles & Frontline',
  generals_leaders: 'Generals & Leaders',
  weapons_tanks: 'Weapons & Armor',
  aviation: 'Aviation & Air War',
  naval: 'Naval & Submarines',
  espionage: 'Spies & Intelligence',
  survival: 'Survival & Rescue',
  inventions: 'Inventions & Science',
  archaeology: 'Archaeology & Relics',
  royalty: 'Royalty & Empires',
  disasters: 'Historical Disasters',
  everyday_life: 'Everyday Life & Culture',
};

/** Clusters of closely related historical eras for partial affinity credit (+20) */
const ERA_CLUSTERS: string[][] = [
  ['ww1', 'ww2', 'cold_war', 'vietnam_war', '20th_century'],
  ['ancient', 'medieval', 'renaissance_early_modern'],
  ['civil_war', '19th_century', 'american_frontier'],
  ['maritime', 'ww2', '19th_century'],
  ['space_age', 'cold_war', '20th_century'],
];

const ENGLISH_STOPWORDS = new Set([
  'the', 'of', 'and', 'to', 'in', 'a', 'is', 'that', 'was', 'for', 'it', 'with', 'as', 'his', 'on',
  'be', 'at', 'by', 'this', 'had', 'not', 'are', 'but', 'from', 'or', 'have', 'an', 'they', 'which',
  'one', 'were', 'her', 'all', 'she', 'there', 'would', 'their', 'we', 'him', 'been', 'has', 'when',
  'who', 'into', 'after', 'before', 'during', 'under', 'over', 'between', 'through', 'against',
]);

const NON_ENGLISH_LATIN_STOPWORDS = new Set([
  // Spanish
  'el', 'la', 'los', 'las', 'del', 'una', 'unos', 'unas', 'por', 'para', 'con', 'como', 'pero', 'mas',
  'este', 'esta', 'estos', 'estas', 'sobre', 'entre', 'cuando', 'donde', 'porque', 'tambien', 'habia',
  'fueron', 'anos', 'durante', 'historia', 'guerra', 'despues',
  // French
  'le', 'les', 'des', 'une', 'dans', 'pour', 'avec', 'mais', 'plus', 'sont', 'etait', 'cette', 'comme',
  'tout', 'fait', 'nous', 'vous', 'leur', 'apres', 'avant', 'guerre', 'histoire', 'entre', 'selon',
  // German
  'der', 'die', 'das', 'und', 'ein', 'eine', 'nicht', 'mit', 'sich', 'auf', 'fur', 'ist', 'dem', 'den',
  'von', 'zu', 'war', 'wurde', 'waren', 'nach', 'uber', 'durch', 'auch', 'geschichte', 'krieg',
  // Portuguese
  'uma', 'com', 'nao', 'mais', 'como', 'mas', 'foi', 'pelo', 'pela', 'entre', 'sobre', 'ainda', 'muito',
  'apos', 'durante', 'estava', 'foram', 'tambem', 'anos',
  // Italian
  'che', 'non', 'per', 'una', 'sono', 'con', 'nella', 'della', 'dello', 'degli', 'anche', 'come', 'dopo',
  'prima', 'storia', 'guerra', 'stato', 'erano',
  // Indonesian / Malay / Vietnamese ASCII
  'yang', 'dan', 'untuk', 'dengan', 'dari', 'pada', 'tidak', 'adalah', 'dalam', 'sebagai', 'sejarah',
  'khong', 'nhung', 'nguoi', 'trong', 'nhieu', 'cung', 'duoc', 'chinh', 'lich',
]);

const NON_HISTORY_URL_PATTERNS = [
  /\/(recipes?|cooking|horoscope|zodiac|astrology|crypto|bitcoin|ethereum|forex|stock-tips|betting|casino|slots|coupon|promo-code|deals|shopping|skincare|makeup|beauty-tips|fashion-trends|celebrity-gossip|nfl|nba|mlb|nhl|premier-league|champions-league|live-score|weather-forecast|gaming-guides|cheat-codes)\b/i,
];

const NON_HISTORY_TITLE_PATTERNS = [
  /\b(horoscope|zodiac sign|recipe for|best crypto|bitcoin price|stock market pick|nfl draft|nba trade|premier league|transfer rumor|skincare routine|weight loss diet|coupon code|discount code|iphone \d+ review|best laptops? \d{4}|how to lose weight|top \d+ netflix|celebrity net worth|box office weekend)\b/i,
];

/** Strong non-Latin & Vietnamese diacritic detection */
const NON_LATIN_SCRIPT_REGEX = /[\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0900-\u097F\u0370-\u03FF\u0590-\u05FF]/g;
const VIETNAMESE_SPECIFIC_REGEX = /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỷỹỵ]/g;

/**
 * Tier-1 Fast Heuristic Filter (0ms, $0)
 * Rejects obvious non-English articles and obvious non-history vertical pages before calling AI.
 */
export function ztteam_checkEnglishHistoryHeuristic(params: {
  title: string;
  content: string;
  url?: string;
  htmlLang?: string | null;
}): ZTTeamHeuristicCheckResult {
  const title = (params.title || '').trim();
  const content = (params.content || '').trim();
  const url = (params.url || '').trim();
  const htmlLang = (params.htmlLang || '').trim().toLowerCase();

  // 1. Check explicit <html lang="..."> if present
  if (htmlLang && !htmlLang.startsWith('en') && /^[a-z]{2}(-[a-z0-9]+)?$/.test(htmlLang)) {
    return {
      passed: false,
      code: 'SKIPPED_NON_ENGLISH',
      reason: `Ngôn ngữ HTML không phải tiếng Anh (lang="${htmlLang}")`,
    };
  }

  const sample = `${title}\n${content.substring(0, 1800)}`;
  const letterCount = Math.max(1, (sample.match(/\p{L}/gu) || []).length);

  // 2. Non-Latin script check (CJK, Cyrillic, Arabic, Thai, Korean, etc.)
  const nonLatinMatches = sample.match(NON_LATIN_SCRIPT_REGEX) || [];
  if (nonLatinMatches.length >= 6 && nonLatinMatches.length / letterCount > 0.03) {
    return {
      passed: false,
      code: 'SKIPPED_NON_ENGLISH',
      reason: `Phát hiện ký tự không phải chữ Latin/tiếng Anh (${nonLatinMatches.length} ký tự)`,
    };
  }

  // 3. Vietnamese diacritics check
  const vnMatches = sample.match(VIETNAMESE_SPECIFIC_REGEX) || [];
  if (vnMatches.length >= 4) {
    return {
      passed: false,
      code: 'SKIPPED_NON_ENGLISH',
      reason: `Phát hiện bài viết tiếng Việt (${vnMatches.length} ký tự dấu tiếng Việt)`,
    };
  }

  // 4. Latin-alphabet language stopword check (English vs ES/FR/DE/PT/IT/ID)
  const rawWords = sample
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z]{2,}/g) || [];

  if (rawWords.length >= 25) {
    let enHits = 0;
    let nonEnHits = 0;
    for (const w of rawWords) {
      if (ENGLISH_STOPWORDS.has(w)) enHits++;
      if (NON_ENGLISH_LATIN_STOPWORDS.has(w)) nonEnHits++;
    }
    const enRatio = enHits / rawWords.length;
    const nonEnRatio = nonEnHits / rawWords.length;

    if (enRatio < 0.09 || (nonEnHits >= 8 && nonEnRatio > enRatio * 0.85)) {
      return {
        passed: false,
        code: 'SKIPPED_NON_ENGLISH',
        reason: `Tỷ lệ từ vựng tiếng Anh quá thấp (EN=${(enRatio * 100).toFixed(1)}%, Non-EN=${(nonEnRatio * 100).toFixed(1)}%)`,
      };
    }
  }

  // 5. Obvious non-history URL or Title blacklist
  if (url) {
    for (const pattern of NON_HISTORY_URL_PATTERNS) {
      if (pattern.test(url)) {
        return {
          passed: false,
          code: 'SKIPPED_NON_HISTORY',
          reason: `URL thuộc chuyên mục không phải lịch sử (${url})`,
        };
      }
    }
  }

  for (const pattern of NON_HISTORY_TITLE_PATTERNS) {
    if (pattern.test(title)) {
      return {
        passed: false,
        code: 'SKIPPED_NON_HISTORY',
        reason: `Tiêu đề thuộc chủ đề phi lịch sử ("${title.substring(0, 70)}")`,
      };
    }
  }

  return { passed: true };
}

/**
 * Normalize era/subtopic/tags into canonical lowercase form for reliable matching.
 */
export function ztteam_normalizeTopicMeta(input?: {
  era?: string | null;
  subtopic?: string | null;
  tags?: string[] | null;
}): ZTTeamTopicMetadata {
  const rawEra = (input?.era || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const rawSub = (input?.subtopic || '').toLowerCase().trim().replace(/[\s-]+/g, '_');

  const era = (ZTTEAM_CANONICAL_ERAS as readonly string[]).includes(rawEra)
    ? rawEra
    : 'other_history';

  const subtopic = (ZTTEAM_CANONICAL_SUBTOPICS as readonly string[]).includes(rawSub)
    ? rawSub
    : 'everyday_life';

  const rawTags = Array.isArray(input?.tags) ? input!.tags : [];
  const cleanTags: string[] = [];
  const seen = new Set<string>();
  for (const t of rawTags) {
    const slug = String(t || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 32);
    if (slug.length >= 2 && !seen.has(slug)) {
      seen.add(slug);
      cleanTags.push(slug);
      if (cleanTags.length >= 8) break;
    }
  }

  return { era, subtopic, tags: cleanTags };
}

/**
 * Fast zero-cost heuristic history topic inferrer.
 * Used as fallback if AI isn't available or to tag existing DB/WP posts instantly.
 */
export function ztteam_inferTopicHeuristic(title: string, content: string = ''): ZTTeamTopicMetadata {
  const text = `${title || ''} ${(content || '').substring(0, 1400)}`.toLowerCase();

  let era = 'other_history';
  if (/\b(ww2|wwii|world war ii|world war 2|1939|1940|1941|1942|1943|1944|1945|d-day|normandy|ardennes|stalingrad|pearl harbor|iwo jima|okinawa|eisenhower|patton|montgomery|rommel|churchill|sherman tank|panther tank|tiger tank|luftwaffe|b-17|spitfire|third reich|nazi|allied forces|wehrmacht)\b/i.test(text)) {
    era = 'ww2';
  } else if (/\b(ww1|wwi|world war i|world war 1|1914|1915|1916|1917|1918|somme|verdun|gallipoli|trench warfare|kaiser|red baron|passchendaele|armistice)\b/i.test(text)) {
    era = 'ww1';
  } else if (/\b(vietnam war|saigon|hue|khe sanh|tet offensive|ho chi minh trail|huey|napalm|macv-sog|1965|1968|1969|1972|1975)\b/i.test(text)) {
    era = 'vietnam_war';
  } else if (/\b(cold war|soviet|ussr|kgb|cia|berlin wall|cuban missile|chernobyl|iron curtain|krushchev|stalin|sr-71|u-2 spy|mig-25|nuclear submarine)\b/i.test(text)) {
    era = 'cold_war';
  } else if (/\b(apollo|nasa|moon landing|sputnik|cosmonaut|astronaut|space race|gemini|mercury program|voyager|challenger)\b/i.test(text)) {
    era = 'space_age';
  } else if (/\b(civil war|gettysburg|confederate|union army|abraham lincoln|ulysses|robert e\.? lee|antietam|1861|1862|1863|1864|1865)\b/i.test(text)) {
    era = 'civil_war';
  } else if (/\b(titanic|lusitania|shipwreck|lighthouse|pirate|galleon|hms |uss |battleship|destroyer|u-boat|submarine|maritime|voyage|expedition)\b/i.test(text)) {
    era = 'maritime';
  } else if (/\b(roman|rome|sparta|spartan|athens|egypt|pharaoh|cleopatra|caesar|alexander the great|babylon|mesopotamia|persian|greek|gladiator|pompeii|carthage|hannibal|bc\b|bce\b)\b/i.test(text)) {
    era = 'ancient';
  } else if (/\b(medieval|middle ages|knight|crusade|viking|feudal|castle|black death|plague|templar|samurai|mongol|genghis khan|tudor|king henry|magna carta|byzantine)\b/i.test(text)) {
    era = 'medieval';
  } else if (/\b(wild west|frontier|cowboy|gold rush|oregon trail|outlaw|sheriff|wagon train|apache|sioux|custer)\b/i.test(text)) {
    era = 'american_frontier';
  } else if (/\b(renaissance|napoleon|waterloo|french revolution|guillotine|16th century|17th century|18th century|colonial|revolutionary war|george washington|1776)\b/i.test(text)) {
    era = 'renaissance_early_modern';
  } else if (/\b(victorian|19th century|18\d\d|industrial revolution|steam engine|telegraph|railroad)\b/i.test(text)) {
    era = '19th_century';
  } else if (/\b(20th century|great depression|prohibition|1920s|1930s|1950s|1960s|1970s|1980s|korean war)\b/i.test(text)) {
    era = '20th_century';
  }

  let subtopic = 'everyday_life';
  if (/\b(tank|sherman|panther|tiger|artillery|rifle|weapon|machine gun|cannon|flamethrower|grenade|armored|howitzer|missile|torpedo)\b/i.test(text)) {
    subtopic = 'weapons_tanks';
  } else if (/\b(pilot|bomber|fighter jet|spitfire|b-17|b-29|luftwaffe|airborne|aircraft|aviation|paratrooper|dogfight|sr-71|b-52)\b/i.test(text)) {
    subtopic = 'aviation';
  } else if (/\b(ship|navy|naval|battleship|destroyer|carrier|submarine|u-boat|sailor|admiral|titanic|fleet|sea battle|convoy)\b/i.test(text)) {
    subtopic = 'naval';
  } else if (/\b(general|marshal|commander|president|emperor|prime minister|eisenhower|patton|montgomery|churchill|macarthur|rommel|lincoln|napoleon|caesar)\b/i.test(text)) {
    subtopic = 'generals_leaders';
  } else if (/\b(spy|espionage|codebreaker|enigma|cia|kgb|mi6|double agent|secret mission|classified|undercover|intelligence|cipher)\b/i.test(text)) {
    subtopic = 'espionage';
  } else if (/\b(battle|ambush|siege|frontline|regiment|platoon|division|soldier|infantry|sniper|medic|combat|invasion|assault|offensive)\b/i.test(text)) {
    subtopic = 'military_battle';
  } else if (/\b(survived|survivor|rescue|escaped|pow|prisoner|stranded|shipwrecked|trapped|blizzard|miracle)\b/i.test(text)) {
    subtopic = 'survival';
  } else if (/\b(archaeolog|excavat|tomb|mummy|artifact|fossil|ancient city|ruins|discovered buried|relic|treasure)\b/i.test(text)) {
    subtopic = 'archaeology';
  } else if (/\b(invent|inventor|patent|engineer|prototype|laboratory|scientist|tesla|edison|wright brothers|manhattan project)\b/i.test(text)) {
    subtopic = 'inventions';
  } else if (/\b(king|queen|prince|princess|monarch|throne|dynasty|pharaoh|emperor|empress|tsar|royal)\b/i.test(text)) {
    subtopic = 'royalty';
  } else if (/\b(disaster|explosion|sinking|earthquake|volcano|fire|crash|collapse|catastrophe|tragedy)\b/i.test(text)) {
    subtopic = 'disasters';
  }

  // Extract high-signal entity/year tags
  const tags: string[] = [];
  const seen = new Set<string>();
  const addTag = (raw: string) => {
    const slug = raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 28);
    if (slug.length >= 3 && !seen.has(slug) && tags.length < 8) {
      seen.add(slug);
      tags.push(slug);
    }
  };

  if (era !== 'other_history') addTag(era.replace(/_/g, '-'));
  if (subtopic !== 'everyday_life') addTag(subtopic.replace(/_/g, '-'));

  // Capture historical years (1400..1999)
  const years = text.match(/\b(1[4-9]\d{2})\b/g) || [];
  for (const y of years.slice(0, 2)) addTag(y);

  // Capture key historical proper terms
  const keywordBank = [
    'sherman', 'panther', 'tiger', 'eisenhower', 'patton', 'montgomery', 'churchill', 'rommel',
    'normandy', 'ardennes', 'stalingrad', 'pearl-harbor', 'belgium', 'berlin', 'versailles',
    'pacific', 'atlantic', 'submarine', 'bomber', 'sniper', 'mechanic', 'paratrooper', 'navy',
    'roman', 'spartan', 'viking', 'egypt', 'titanic', 'soviet', 'apollo', 'lincoln', 'napoleon',
    'samurai', 'gettysburg', 'vietnam', 'korea', 'alps', 'england', 'france', 'germany', 'japan',
    'russia', 'america', 'britain', 'tank', 'aircraft', 'battleship', 'convoy', 'spy', 'enigma',
  ];
  for (const kw of keywordBank) {
    const pattern = new RegExp(`\\b${kw.replace(/-/g, '[\\s-]')}\\b`, 'i');
    if (pattern.test(text)) {
      addTag(kw);
    }
  }

  return ztteam_normalizeTopicMeta({ era, subtopic, tags });
}

/**
 * Checks whether a Fanpage has an active viral topic wave (within last 7 days).
 */
export function ztteam_isViralProfileActive(page: {
  smart_topic_mode?: boolean | null;
  viral_topic_era?: string | null;
  viral_topic_subtopic?: string | null;
  viral_topic_tags?: string[] | null;
  viral_detected_at?: Date | string | null;
}, maxAgeDays = 7): boolean {
  if (page?.smart_topic_mode === false) return false;
  const hasTopic = Boolean(page?.viral_topic_era || page?.viral_topic_subtopic || (page?.viral_topic_tags && page.viral_topic_tags.length > 0));
  if (!hasTopic) return false;
  if (!page?.viral_detected_at) return true;
  const detectedMs = new Date(page.viral_detected_at).getTime();
  if (Number.isNaN(detectedMs)) return true;
  return Date.now() - detectedMs <= maxAgeDays * 24 * 60 * 60 * 1000;
}

/**
 * Computes similarity score (0..100) between a Fanpage's viral topic profile and a candidate History article.
 * - Exact Era match: +50 (Adjacent Era Cluster: +22)
 * - Exact Subtopic match: +30 (same era) / +18 (adjacent era) / +10 (unrelated era)
 * - Specific Entity/Year Tag overlap (excluding generic era/subtopic echo tags): up to +20
 */
export function ztteam_scoreTopicAffinity(
  pageProfile: {
    era?: string | null;
    subtopic?: string | null;
    tags?: string[] | null;
  },
  articleTopic: {
    era?: string | null;
    subtopic?: string | null;
    tags?: string[] | null;
  },
): number {
  let score = 0;

  const pEra = (pageProfile.era || '').toLowerCase().trim();
  const aEra = (articleTopic.era || '').toLowerCase().trim();
  let eraRelation: 'same' | 'adjacent' | 'none' = 'none';
  if (pEra && aEra && pEra !== 'other_history' && aEra !== 'other_history') {
    if (pEra === aEra) {
      score += 50;
      eraRelation = 'same';
    } else {
      const sameCluster = ERA_CLUSTERS.some(cluster => cluster.includes(pEra) && cluster.includes(aEra));
      if (sameCluster) {
        score += 22;
        eraRelation = 'adjacent';
      }
    }
  }

  const pSub = (pageProfile.subtopic || '').toLowerCase().trim();
  const aSub = (articleTopic.subtopic || '').toLowerCase().trim();
  if (pSub && aSub && pSub === aSub) {
    if (eraRelation === 'same') score += 30;
    else if (eraRelation === 'adjacent') score += 18;
    else score += 10;
  }

  const genericTags = new Set<string>([
    pEra.replace(/_/g, '-'),
    aEra.replace(/_/g, '-'),
    pSub.replace(/_/g, '-'),
    aSub.replace(/_/g, '-'),
    'other-history',
  ]);
  const pTags = new Set(
    (pageProfile.tags || [])
      .map(t => String(t).toLowerCase().trim())
      .filter(t => t && !genericTags.has(t)),
  );
  const aTags = new Set(
    (articleTopic.tags || [])
      .map(t => String(t).toLowerCase().trim())
      .filter(t => t && !genericTags.has(t)),
  );
  if (pTags.size > 0 && aTags.size > 0) {
    let overlap = 0;
    for (const t of aTags) {
      if (pTags.has(t)) overlap++;
    }
    if (overlap > 0) {
      score += Math.min(20, overlap * 10);
    }
  }

  return Math.min(100, Math.max(0, score));
}

export function ztteam_formatTopicLabel(era?: string | null, subtopic?: string | null): string {
  const eLabel = era ? (ERA_LABELS[era] || era) : '';
  const sLabel = subtopic ? (SUBTOPIC_LABELS[subtopic] || subtopic) : '';
  if (eLabel && sLabel) return `${eLabel} • ${sLabel}`;
  return eLabel || sLabel || 'General History';
}
