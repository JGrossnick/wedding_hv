/**
 * Curated word list for guest codes (`WORT-1234`).
 *
 * Regeln (durch tests/unit/auth-codes.test.ts abgesichert):
 * - nur A–Z, 4–7 Buchstaben, keine Umlaute/ß und keine Umlaut-Umschreibungen (AE/OE/UE),
 * - kein Q, X, Y, V; C nur in CH/CK/SCH (Diktier-/Schreibsicherheit),
 * - je zwei Wörter unterscheiden sich in mindestens 2 Bearbeitungsschritten
 *   (Einfügen, Löschen, Ersetzen, Vertauschen) → ein einzelner Tippfehler macht nie
 *   aus einem gültigen Wort ein anderes und kann eindeutig korrigiert werden,
 * - keine Schimpfwörter/Beleidigungs-Tiere (Esel, Gans, Affe …), nichts Trauriges.
 *
 * Wörter dürfen ergänzt werden (danach Tests laufen lassen). Entfernen ist möglich, dann
 * funktioniert für bereits gedruckte Codes mit diesem Wort nur die Tippfehlerkorrektur
 * nicht mehr – der exakt eingegebene Code bleibt gültig.
 */
export const GUEST_CODE_WORDS: readonly string[] = Object.freeze([
  "ABEND", "ADLER", "AHORN", "AKKORD", "ALBUM", "ALLEE", "AMSEL", "ANANAS", "ANKER", "APFEL",
  "APPLAUS", "ARIE", "ASTER", "ATLAS", "AUSFLUG", "BACH", "BALLADE", "BALLON", "BANANE", "BANJO",
  "BANNER", "BASS", "BAUM", "BECHER", "BEERE", "BIBER", "BIENE", "BILD", "BIRKE", "BISON", "BLATT",
  "BLITZ", "BLUME", "BOHNE", "BONBON", "BREZEL", "BRIEF", "BRILLE", "BRISE", "BROT", "BRUNNEN",
  "BUCHE", "BURG", "BUTTER", "CHOR", "DAHLIE", "DAMPF", "DATTEL", "DAUNE", "DECKE", "DILL",
  "DISTEL", "DOHLE", "DOMINO", "DONNER", "DRACHEN", "ECHSE", "EFEU", "EICHE", "EIMER", "ELCH",
  "ELSTER", "ENZIAN", "ERBSE", "ERDE", "ERKER", "ERNTE", "ESSIG", "EULE", "FACKEL", "FADEN",
  "FALKE", "FALTER", "FARBE", "FARN", "FASAN", "FEDER", "FELD", "FELSEN", "FENCHEL", "FENSTER",
  "FERIEN", "FEST", "FICHTE", "FINK", "FLAMME", "FLANELL", "FLASCHE", "FLIEDER", "FLUR", "FLUSS",
  "FOHLEN", "FORELLE", "FREUDE", "FROSCH", "FROST", "FUCHS", "FUNKE", "GABEL", "GALERIE", "GARTEN",
  "GAST", "GAZELLE", "GECKO", "GEDICHT", "GEIGE", "GEPARD", "GIEBEL", "GIPFEL", "GIRAFFE",
  "GITARRE", "GLOBUS", "GLOCKE", "GLUT", "GOLD", "GONDEL", "GRAS", "GROTTE", "HAFEN", "HAHN",
  "HAMSTER", "HANG", "HARFE", "HASE", "HEFT", "HERBST", "HERING", "HERZ", "HIMMEL", "HIRSCH",
  "HONIG", "HUND", "IGEL", "INGWER", "INSEL", "IRIS", "JACKE", "JAGUAR", "JASMIN", "JUBEL",
  "KAFFEE", "KAKAO", "KAKTUS", "KALB", "KAMEL", "KAMILLE", "KAMIN", "KANU", "KAPELLE", "KAROTTE",
  "KARPFEN", "KARTE", "KASTEN", "KATZE", "KAUZ", "KEKS", "KERZE", "KIEBITZ", "KIEFER", "KINO",
  "KIRCHE", "KISSEN", "KIWI", "KLEE", "KLEID", "KLIPPE", "KNOPF", "KNOSPE", "KOALA", "KOFFER",
  "KOHL", "KOKOS", "KOLIBRI", "KOMET", "KOMPASS", "KOMPOTT", "KONFEKT", "KONZERT", "KORALLE",
  "KORB", "KRANICH", "KRANZ", "KRATER", "KRAUT", "KREISEL", "KRESSE", "KROKUS", "KRONE", "KRUG",
  "KUCHEN", "KUGEL", "KUPFER", "KUSS", "KUTSCHE", "LACHS", "LAKEN", "LAMA", "LAMPE", "LATERNE",
  "LAUCH", "LAUTE", "LEGENDE", "LEGUAN", "LEINEN", "LEITER", "LEOPARD", "LERCHE", "LEUCHTE",
  "LIBELLE", "LIEBE", "LIED", "LILIE", "LINDE", "LOTUS", "LUPE", "MANTEL", "MARDER", "MARKT",
  "MARMOR", "MATROSE", "MAUER", "MAUS", "MEER", "MEHL", "MEISE", "MELODIE", "MELONE", "MESSER",
  "MILCH", "MINZE", "MITTAG", "MOHN", "MOND", "MOOS", "MORGEN", "MOSAIK", "MURMEL", "MUSCHEL",
  "MUSEUM", "MUSIK", "NACHT", "NADEL", "NASHORN", "NEBEL", "NELKE", "NORDEN", "NOTE", "NOTIZ",
  "OFEN", "OPAL", "OPER", "ORANGE", "ORGEL", "OSTEN", "OTTER", "PAKET", "PALAST", "PALME", "PANDA",
  "PAPAGEI", "PAPIER", "PAPPEL", "PAPRIKA", "PARK", "PASTELL", "PELIKAN", "PERLE", "PFANNE",
  "PFAU", "PFEFFER", "PFERD", "PILGER", "PILZ", "PINGUIN", "PIZZA", "PLANET", "PLATZ", "POLKA",
  "PRALINE", "PRINZ", "PROSA", "PUDDING", "PUMA", "RABE", "RADIO", "RAHMEN", "RAKETE", "RAUPE",
  "RECHEN", "REGAL", "REGEN", "REIHER", "REIS", "RETTICH", "RING", "RITTER", "ROBBE", "ROBOTER",
  "ROMAN", "ROSE", "ROSINE", "RUBIN", "RUDER", "SAHNE", "SALAT", "SALBEI", "SALZ", "SAMBA",
  "SAMEN", "SAMT", "SAND", "SCHACH", "SCHALE", "SCHATZ", "SCHERE", "SCHEUNE", "SCHIFF", "SCHILD",
  "SCHIRM", "SCHLOSS", "SCHNEE", "SCHRANK", "SCHUH", "SCHWAN", "SEGEL", "SEGLER", "SEMMEL", "SENF",
  "SIEB", "SILBER", "SIRUP", "SITTICH", "SKIZZE", "SOCKE", "SOFA", "SOMMER", "SONATE", "SONNE",
  "SPARGEL", "SPATEN", "SPATZ", "SPECHT", "SPIEGEL", "SPIEL", "SPINAT", "STAR", "STEG", "STERN",
  "STIEFEL", "STIFT", "STOLLEN", "STORCH", "STRAND", "STRAUSS", "STRUDEL", "STUHL", "SUPPE",
  "TAKT", "TANGO", "TANNE", "TANZ", "TASCHE", "TASSE", "TAUBE", "TAUCHER", "TEICH", "TELLER",
  "TEMPEL", "TENNIS", "TEPPICH", "TIGER", "TINTE", "TISCH", "TOMATE", "TORTE", "TREPPE", "TREUE",
  "TROMMEL", "TROPFEN", "TRUHE", "TUBA", "TULPE", "TUNNEL", "TURM", "ULME", "URLAUB", "WAFFEL",
  "WAGEN", "WALD", "WALZER", "WECKER", "WEIDE", "WELLE", "WESPE", "WESTEN", "WIESE", "WIMPEL",
  "WIND", "WINTER", "WIPPE", "WOLF", "WOLKE", "WURZEL", "ZAUBER", "ZAUN", "ZEBRA", "ZELT",
  "ZETTEL", "ZIMT", "ZIRKUS", "ZITHER", "ZITRONE", "ZOPF", "ZUCKER", "ZWEIG", "ZWIEBEL",
]);
