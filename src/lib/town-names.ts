/**
 * Town and city names in the launch states (Indiana, Illinois, Ohio), plus a few
 * well-known nearby cities. Used only by the player-profile note filter, so a
 * parent's note cannot name the town a child lives in. County and state names are
 * not here: county and state are the allowed location.
 *
 * "strong": the name is rarely an ordinary word, so it counts anywhere in a note.
 * "weak": the name is also a common word, a surname, or a baseball term, so it
 * counts only after a place phrase such as "from" or "lives in".
 * All entries are lowercase.
 */
export const STRONG_TOWN_NAMES: readonly string[] = [
  "indianapolis", "fort wayne", "evansville", "south bend", "carmel", "fishers", "bloomington",
  "hammond", "noblesville", "lafayette", "muncie", "terre haute", "kokomo", "mishawaka", "elkhart",
  "zionsville", "west lafayette", "valparaiso", "crown point", "merrillville", "schererville",
  "munster", "michigan city", "la porte", "logansport", "crawfordsville", "greencastle",
  "martinsville", "mooresville", "shelbyville", "greenfield", "new castle", "connersville",
  "rushville", "seymour", "vincennes", "jeffersonville", "clarksville", "new albany",
  "brownsburg", "danville", "huntington", "wabash", "kendallville", "bluffton",
  "hartford city", "gas city", "batesville", "greensburg",
  "north vernon", "scottsburg", "corydon", "tell city", "boonville", "linton", "rockville",
  "covington", "attica", "monticello", "rensselaer", "kentland", "winamac", "north manchester",
  "columbia city", "ligonier", "middlebury", "shipshewana", "lagrange", "butler", "garrett",
  "new haven", "huntertown", "chesterton", "portage", "hobart", "griffith", "dyer", "st. john",
  "cedar lake", "lowell", "hebron", "knox", "north judson", "bremen", "nappanee", "syracuse",
  "winona lake", "north webster", "speedway", "beech grove", "cumberland", "mccordsville",
  "whitestown", "thorntown", "pittsboro", "clermont", "bargersville", "whiteland", "edinburgh",
  "trafalgar", "camby", "nineveh", "chicago", "naperville", "joliet", "rockford", "elgin",
  "peoria", "champaign", "waukegan", "cicero", "arlington heights", "evanston", "schaumburg",
  "bolingbrook", "palatine", "skokie", "des plaines", "orland park", "tinley park", "oak lawn",
  "berwyn", "mount prospect", "oak park", "moline", "rock island", "dekalb", "quincy", "galesburg",
  "carbondale", "belleville", "o'fallon", "edwardsville", "collinsville", "alton", "granite city",
  "east st. louis", "pekin", "morton", "pontiac", "ottawa", "streator", "lasalle", "la salle",
  "kankakee", "bradley", "bourbonnais", "manteno", "oswego", "romeoville", "lockport", "lemont",
  "downers grove", "wheaton", "glen ellyn", "lombard", "elmhurst", "oak brook", "hoffman estates",
  "elk grove village", "buffalo grove", "libertyville", "mundelein", "gurnee", "lake zurich",
  "crystal lake", "mchenry", "woodstock", "huntley", "algonquin", "carpentersville", "st. charles",
  "batavia", "north aurora", "plano", "sandwich", "sycamore", "freeport", "dixon", "sterling",
  "rock falls", "macomb", "peoria heights", "east peoria", "eureka", "jacksonville", "litchfield",
  "effingham", "mattoon", "charleston", "tuscola", "rantoul", "watseka", "taylorville", "pana",
  "vandalia", "centralia", "mt. vernon", "mount vernon", "herrin", "murphysboro", 
  "metropolis", "harrisburg", "west frankfort", "benton", "du quoin", "sparta", "waterloo",
  "cleveland", "cincinnati", "toledo", "akron", "dayton", "parma", "youngstown", "lorain",
  "kettering", "elyria", "lakewood", "cuyahoga falls", "middletown", "euclid", "mansfield",
  "beavercreek", "strongsville", "fairfield", "findlay", "lancaster", "huber heights",
  "westerville", "grove city", "reynoldsburg", "hilliard", "upper arlington", "gahanna",
  "marysville", "stow", "twinsburg", "solon", "brunswick", "medina", "wadsworth", "wooster",
  "massillon", "north canton", "alliance", "boardman", "austintown", "niles", "girard",
  "ashtabula", "sandusky", "fremont", "tiffin", "bowling green", "perrysburg", "maumee",
  "defiance", "napoleon", "van wert", "celina", "piqua", "bellefontaine",
  "zanesville", "cambridge", "marietta", "athens", "chillicothe", "portsmouth", "ironton",
  "gallipolis", "washington court house", "wilmington", "xenia", "fairborn", "springboro",
  "west chester", "liberty township", "milford", "loveland", "amelia", "north olmsted", "westlake",
  "avon lake", "north ridgeville", "sheffield lake", "vermilion", "rocky river", "bay village",
  "fairview park", "berea", "brook park", "middleburg heights", "north royalton",
  "broadview heights", "brecksville", "garfield heights", "maple heights", "shaker heights",
  "cleveland heights", "east cleveland", "willoughby", "wickliffe", "eastlake", "painesville",
  "chardon",
];

export const WEAK_TOWN_NAMES: readonly string[] = [
  "oregon",
  "cairo",
  "sylvania",
  "auburn",
  "alexandria",
  "anderson",
  "jasper",
  "angola", "aurora", "avon", "bedford", "brazil", "canton", "clinton", "columbia", "columbus",
  "decatur", "delaware", "dublin", "florence", "franklin", "gary", "geneva", "goshen",
  "greenville", "greenwood", "hamilton", "harrison", "highland", "hudson", "independence", "kent",
  "lawrence", "lebanon", "liberty", "lima", "lincoln", "madison", "marion", "mason", "mentor",
  "monroe", "morris", "newark", "normal", "norwalk", "orange", "oxford", "paris", "peru",
  "plainfield", "plymouth", "portland", "princeton", "richmond", "rochester", "salem", "sidney",
  "somerset", "springfield", "summit", "troy", "union", "urbana", "warren", "warsaw", "washington",
  "wayne", "westfield", "winchester", "york", "yorkville",
];
