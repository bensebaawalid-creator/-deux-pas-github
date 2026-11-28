// Source unique des règles de modération automatique. Générées vers SQL par scripts/gen-moderation-sql.mjs (contrôle serveur autoritaire) et utilisées telles quelles côté client (retour immédiat). Les motifs n'utilisent que la syntaxe commune aux expressions régulières JavaScript et PostgreSQL (ARE). Le texte est normalisé avant analyse : minuscules, accents retirés, chiffres arabes convertis, espaces fusionnés.
// Fichier source : modifier ici puis lancer `node scripts/gen-moderation-sql.mjs`.

export type ModerationSeverity = "block" | "review";
export interface ModerationRule { flag: string; severity: ModerationSeverity; pattern: string }

export const NORMALIZE_MAP: Record<string, string> = {
  "à": "a",
  "â": "a",
  "ä": "a",
  "á": "a",
  "ã": "a",
  "å": "a",
  "ā": "a",
  "ă": "a",
  "À": "a",
  "Â": "a",
  "Ä": "a",
  "Á": "a",
  "Ã": "a",
  "Å": "a",
  "Ă": "a",
  "ç": "c",
  "ć": "c",
  "č": "c",
  "Ç": "c",
  "é": "e",
  "è": "e",
  "ê": "e",
  "ë": "e",
  "ē": "e",
  "ę": "e",
  "É": "e",
  "È": "e",
  "Ê": "e",
  "Ë": "e",
  "í": "i",
  "ì": "i",
  "î": "i",
  "ï": "i",
  "ī": "i",
  "Í": "i",
  "Î": "i",
  "Ï": "i",
  "ñ": "n",
  "ń": "n",
  "Ñ": "n",
  "ó": "o",
  "ò": "o",
  "ô": "o",
  "ö": "o",
  "õ": "o",
  "ø": "o",
  "ō": "o",
  "Ó": "o",
  "Ô": "o",
  "Ö": "o",
  "ú": "u",
  "ù": "u",
  "û": "u",
  "ü": "u",
  "ū": "u",
  "Ú": "u",
  "Ù": "u",
  "Û": "u",
  "Ü": "u",
  "ý": "y",
  "ÿ": "y",
  "ž": "z",
  "ź": "z",
  "ż": "z",
  "ś": "s",
  "š": "s",
  "ș": "s",
  "ş": "s",
  "Ș": "s",
  "Ş": "s",
  "ț": "t",
  "ţ": "t",
  "Ț": "t",
  "Ţ": "t",
  "ł": "l",
  "œ": "o",
  "Œ": "o",
  "æ": "a",
  "Æ": "a",
  "’": "'",
  "‘": "'",
  "`": "'",
  "ʼ": "'",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9"
};

export const MODERATION_RULES: ModerationRule[] = [
  {
    "flag": "phone",
    "severity": "block",
    "pattern": "[0-9](?:[ .\\-/]?[0-9]){8,}"
  },
  {
    "flag": "email",
    "severity": "block",
    "pattern": "[a-z0-9._%+\\-]+ ?(?:@|\\(at\\)|\\[at\\]) ?[a-z0-9\\-]+(?:\\.[a-z0-9\\-]+)*\\.[a-z]{2,}"
  },
  {
    "flag": "url",
    "severity": "block",
    "pattern": "(?:https?:|www\\.|(?:^|[^a-z0-9@.])[a-z0-9\\-]{2,}\\.(?:fr|com|net|org|io|eu|be|info|me|ly|gl|co)(?:$|[^a-z0-9]))"
  },
  {
    "flag": "url",
    "severity": "block",
    "pattern": "(?:^|[ (])@[a-z0-9_.]{3,}"
  },
  {
    "flag": "address",
    "severity": "review",
    "pattern": "(?:^|[^a-z0-9])[0-9]{1,4} ?(?:bis|ter)?,? ?(?:rue|avenue|av|bd|boulevard|allee|impasse|chemin|place|quai|cours|route|square|passage|villa|residence|chaussee|street|road|calle|strada)(?:$|[^a-z])"
  },
  {
    "flag": "address",
    "severity": "review",
    "pattern": "(?:^|[^a-z0-9])(?:appartement|appart|appt|etage|digicode|code porte|batiment|interphone|domicile|chez lui|chez elle|apartment|floor|piso|apartamento|apartament)(?:$|[^a-z])"
  },
  {
    "flag": "name",
    "severity": "review",
    "pattern": "(?:^|[^a-z0-9])(?:s'appel+e|s appel+e|m'appel+e|m appel+e|prenom|nom de famille|nomme|nommee|monsieur|madame|mademoiselle|mme|mlle|mr|his name|her name|name is|named|se llama|llamado|llamada|se numeste|numele|il nome|звати|звуть|ім'я|اسمه|اسمها|اسمي)(?:$|[^a-z])"
  },
  {
    "flag": "medical",
    "severity": "review",
    "pattern": "(?:^|[^a-z0-9])(?:diabet|vih|sida|hiv|seropositi|cancer|hepatit|tubercul|schizophren|bipolai|psychiatr|psychos|depressi|epilep|enceinte|grossesse|pregnan|embarazad|insarcinat|handicap|hospitalis|hospitaliz|hopital|hospital|medicament|medication|traitement|insulin|alcooli|toxicoman|overdose|maladie|malade|sick|disease|enferm|boala|bolnav|blesse|injur|wound|herida|ranit|хвор|вагітн|ліки|поранен|مريض|مرض|دواء|حامل)"
  },
  {
    "flag": "forbidden",
    "severity": "review",
    "pattern": "(?:^|[^a-z0-9])(?:connard|connasse|salope|salaud|pute|putain|encule|nique|ntm|fdp|batard|pd|tapette|negre|bougnoul|youpin|bicot|clodo|fuck|fucking|bitch|asshole|nigger|nigga|faggot|retard|cunt|whore|puta|cabron|mierda|pula|muie|curva|сука|блядь|хуй|kill|tuer|crever|viol|sexe|sex|porno|drogue|cocaine|crack|cannabis|shit)(?:$|[^a-z])"
  }
];
