// What the word lists leave out or get wrong: forms of pronouns, numerals and contractions, colloquial spellings, genders.
export const RUSSIAN_FORMS = {
  я: 'меня мне мной мною',
  ты: 'тебя тебе тобой тобою',
  он: 'его ему им нём него нему ним',
  она: 'её ей ею неё ней нею',
  оно: 'его ему им нём него нему ним',
  мы: 'нас нам нами',
  вы: 'вас вам вами',
  они: 'их им ими них ним ними',
  себя: 'себе собой собою',
  кто: 'кого кому кем ком',
  что: 'чего чему чем чём',
  никто: 'никого никому никем',
  ничто: 'ничего ничему ничем',
  этот: 'эта это эти этого этому этим этом этой этою эту этих этими',
  тот: 'та то те того тому тем том той тою ту тех теми',
  весь: 'вся всё все всего всему всем всём всей всею всю всех всеми',
  мой: 'моя моё мои моего моему моим моём моей моею мою моих моими',
  твой: 'твоя твоё твои твоего твоему твоим твоём твоей твоею твою твоих твоими',
  свой: 'своя своё свои своего своему своим своём своей своею свою своих своими',
  наш: 'наша наше наши нашего нашему нашим нашем нашей нашею нашу наших нашими',
  ваш: 'ваша ваше ваши вашего вашему вашим вашем вашей вашею вашу ваших вашими',
  какой: 'какая какое какие какого какому каким каком какою какую каких какими',
  чей: 'чья чьё чьи чьего чьему чьим чьём чьей чьею чью чьих чьими',
  сам: 'сама само сами самого самому самим самом самой саму самих самими',
  самый: 'самая самое самые самого самому самым самом самой самую самых самыми',
  один: 'одна одно одни одного одному одним одном одной одною одну одних одними',
  два: 'две двух двум двумя',
  три: 'трёх трём тремя',
  четыре: 'четырёх четырём четырьмя',
  пять: 'пяти пятью',
  шесть: 'шести шестью',
  семь: 'семи семью',
  восемь: 'восьми восемью восьмью',
  девять: 'девяти девятью',
  десять: 'десяти десятью',
  одиннадцать: 'одиннадцати одиннадцатью',
  двенадцать: 'двенадцати двенадцатью',
  тринадцать: 'тринадцати тринадцатью',
  четырнадцать: 'четырнадцати четырнадцатью',
  пятнадцать: 'пятнадцати пятнадцатью',
  шестнадцать: 'шестнадцати шестнадцатью',
  семнадцать: 'семнадцати семнадцатью',
  восемнадцать: 'восемнадцати восемнадцатью',
  девятнадцать: 'девятнадцати девятнадцатью',
  двадцать: 'двадцати двадцатью',
  тридцать: 'тридцати тридцатью',
  сорок: 'сорока',
  пятьдесят: 'пятидесяти пятьюдесятью',
  шестьдесят: 'шестидесяти шестьюдесятью',
  семьдесят: 'семидесяти семьюдесятью',
  восемьдесят: 'восьмидесяти восемьюдесятью',
  девяносто: 'девяноста',
  сто: 'ста',
  двести: 'двухсот двумстам двумястами двухстах',
  триста: 'трёхсот трёмстам тремястами трёхстах',
  четыреста: 'четырёхсот четырёмстам четырьмястами четырёхстах',
  пятьсот: 'пятисот пятистам пятьюстами пятистах',
  двое: 'двоих двоим двоими',
  трое: 'троих троим троими',
  четверо: 'четверых четверым четверыми',
  пятеро: 'пятерых пятерым пятерыми',
  шестеро: 'шестерых шестерым шестерыми',
  полтора: 'полторы полутора',
  несколько: 'нескольких нескольким несколькими',
  сколько: 'скольких скольким сколькими',
  столько: 'стольких стольким столькими',
  нечего: 'нечему нечем',
  некого: 'некому некем',
  год: 'года году годом годе годы годов годам годами годах',
  лето: 'лета лету летом лете летам летами летах',
  оба: 'обе обоих обоим обоими обеих обеим обеими',
  быть: 'будучи был была было были буду будешь будет будем будете будут будь будьте есть',
  в: 'во',
  с: 'со',
  к: 'ко',
  о: 'об обо',
  из: 'изо',
  от: 'ото',
  над: 'надо',
  под: 'подо',
  перед: 'передо',
  без: 'безо',
  бы: 'б',
  же: 'ж',
  ли: 'ль',
};
// "кого-то", "какая-нибудь", "чему-либо", "кое-кому"
for (const word of ['кто', 'что', 'какой', 'чей']) {
  const forms = RUSSIAN_FORMS[word].split(' ');
  for (const end of ['то', 'нибудь', 'либо']) RUSSIAN_FORMS[`${word}-${end}`] = forms.map((f) => `${f}-${end}`).join(' ');
  RUSSIAN_FORMS[`кое-${word}`] = forms.map((f) => `кое-${f}`).join(' ');
}

/** Colloquial and written-together spellings that German chats and subtitles are full of. */
export const GERMAN_FORMS = {
  ein: 'nen nem ner',
  euer: 'eure eures eurem euren eurer',
  sein: 'wär wärs wars ists',
  werden: 'würd wirds',
  haben: 'hätt habs hab',
  können: 'kannste kanns',
  gehen: 'gehn gehts',
  stehen: 'stehn stehts',
  sehen: 'sehn siehts',
  geben: 'gibts gabs',
  machen: 'machts',
  nicht: 'nich',
  vielleicht: 'vllt vlt',
  derjenige: 'diejenige dasjenige desjenigen demjenigen denjenigen derjenigen diejenigen',
  jetzt: 'jetz',
  beinahe: 'beinah',
  Café: 'cafe cafes',
  'immer noch': 'immernoch',
  'gar nicht': 'garnicht',
  'nicht mal': 'nichtmal',
  'schon mal': 'schonmal',
  'vor allem': 'vorallem',
  'wie viel': 'wieviel',
  'wie viele': 'wieviele',
  'so viel': 'soviele',
  'ach so': 'achso',
  beste: 'besten bester bestes bestem',
  nächste: 'nächsten nächster nächstes nächstem',
  innere: 'inneren innerer inneres innerem',
  äußere: 'äußeren äußerer äußeres äußerem',
  äußerste: 'äußersten äußerster äußerstes äußerstem',
  obere: 'oberen oberer oberes oberem oberste obersten oberster',
  untere: 'unteren unterer unteres unterem unterste untersten unterster',
  // Cases that are more common than the look-alikes der Tor (fool) and die Muslima.
  Tor: 'toren',
  Muslim: 'muslimen',
  // Words that only occur in one expression.
  'auf Anhieb': 'anhieb',
  'im Nachhinein': 'nachhinein',
  'im Vorhinein': 'vorhinein',
  'in Anbetracht': 'anbetracht',
  'von vornherein': 'vornherein',
  'des Öfteren': 'öfteren',
  'am ehesten': 'ehesten',
  'meines Erachtens': 'erachtens',
  'zu Lebzeiten': 'lebzeiten',
  'in Mitleidenschaft ziehen': 'mitleidenschaft',
  'mundtot machen': 'mundtot',
  'ein andermal': 'andermal',
  zugunsten: 'gunsten',
  zunichtemachen: 'zunichte',
  vonstattengehen: 'vonstatten',
  zuteilwerden: 'zuteil',
  abhandenkommen: 'abhanden',
};

/**
 * Forms the word lists give to the wrong word: "лета" is a form of лето, only "лет" also belongs to год. "beste" and
 * "nächste" are words of their own here.
 */
export const NOT_FORMS = {
  gut: 'beste besten bester bestes bestem',
  nah: 'nächste nächsten nächster nächstes nächstem',
  nahe: 'nächste nächsten nächster nächstes nächstem',
  wohl: 'besten',
  // What people mean is die Akte, die Bande, die Hecke, der Friese, der Bus, bürgen, altern and the names Ganges, Maine and Reims.
  Akt: 'akten',
  Alter: 'altem altern',
  Band: 'banden',
  Burg: 'bürgen',
  Buße: 'busse bussen',
  Fries: 'friesen',
  Gang: 'ganges',
  Grand: 'granden',
  Heck: 'hecken',
  Main: 'maine',
  Reim: 'reims',
  год: 'лета летам летами летах',
};

/** Nouns whose gender is wrong on their page in the German Wiktionary, or in the only source that names one. */
export const ARTICLES = new Map(
  Object.entries({
    der: `Anschub Butylalkohol Eckball Elefantenknochen Erfindungsgeist Fertigsekt Gegendruck Geburtstourismus Giftmischer Höhenstadtteil
      Kamelmarkt Kommerz Krisengewinner Lokomotivbau Mangrovensumpf Mauerwerksverband Meeraal Melaninreichtum Nachfluchtgrund
      Nachmittagshimmel NATO-Draht Nistquirl Originalsatz PIN-Code Preßkuchen Raider Scheingewinn Schlauchreifen Semesterschluss
      Sonnentempel Taltempel Telegrafist Traumdeuter Verteidigungsetat Vorführherr Wolkenschatten Zellrezeptor Zisternenwagen`,
    die: `Angetrunkenheit Atembewegung Betonmauer Brätspätzle Fleischbeilage Käsespätzle Kässpätzle Kaffeestadt Königsdiktatur Krautspätzle
      Kriegskosten Leberspätzle Opernfigur Parlamentssprache Polizei-Box Preußenzeit Rattenlinie REM-Phase Schwarzmagierin Schwulenrechte
      Spassbremse Spinatspätzle Staatskosten Tierrechte Ziegenrasse`,
    das: `Abgabensoll Abgabesoll Adventfest Ananaskompott Aufnahmedatum Babbitmetall Bildschirmlicht Brackenweibchen Bronzekreuz
      Christenheer Deichsystem Eisenbahnkursbuch Espartogras Fachingenieurbüro Fleischstückchen Forschungsmagazin Grundschulsystem
      Hochschulsystem Kanalsystem Kapellendach Klickgeräusch Knochensystem Kriegshandwerk Landschaftsgemälde Lumpenbündel Luxusschiff
      Metallscharnier Mörtelmauerwerk Normalmaß Prismenfernglas Prophetengrab Repräsentativsystem Revolverholster
      Rittertum Rücktrittsgesuch Sauggeräusch Scheinfossil Schlachtgeräusch Schweineorgan Speiseopfer Steindach Steueramt Sumpfhuhn
      Tätigkeitsfeld Teufelshorn Traktordach Unternehmensverzeichnis Verwandtschaftsverhältnis Vielflach Wachstumsgesetz Weinlied
      Wolkengebirge Zervixkarzinom`,
  }).flatMap(([article, words]) => words.split(/\s+/).map((w) => [w, article])),
);
