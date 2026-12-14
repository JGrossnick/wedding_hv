import { describe, expect, it } from "vitest";
import { CSV_BOM, escapeCsvCell, guestListFilename, guestListToCsv, toCsv } from "@/lib/stats/csv";

describe("escapeCsvCell", () => {
  it("lässt einfache Werte unverändert", () => {
    expect(escapeCsvCell("Müller")).toBe("Müller");
    expect(escapeCsvCell(42)).toBe("42");
    expect(escapeCsvCell(true)).toBe("ja");
    expect(escapeCsvCell(false)).toBe("nein");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("quotet Semikolon, Anführungszeichen, Zeilenumbrüche und Rand-Leerzeichen", () => {
    expect(escapeCsvCell("a;b")).toBe('"a;b"');
    expect(escapeCsvCell('Sag "Hallo"')).toBe('"Sag ""Hallo"""');
    expect(escapeCsvCell("Zeile 1\nZeile 2")).toBe('"Zeile 1\nZeile 2"');
    expect(escapeCsvCell("a\r\nb")).toBe('"a\r\nb"');
    expect(escapeCsvCell(" x ")).toBe('" x "');
  });

  it("entschärft Formel-Injektion", () => {
    expect(escapeCsvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(escapeCsvCell("+49 123")).toBe("'+49 123");
    expect(escapeCsvCell("-Nüsse")).toBe("'-Nüsse");
    expect(escapeCsvCell("@user")).toBe("'@user");
    expect(escapeCsvCell(-5)).toBe("-5"); // Zahlen bleiben Zahlen
  });
});

describe("toCsv", () => {
  it("beginnt mit BOM, trennt mit ; und endet Zeilen mit CRLF", () => {
    const csv = toCsv(["Name", "Ort"], [["Jürgen Groß", "Köln; Süd"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}Name;Ort\r\nJürgen Groß;"Köln; Süd"\r\n`);
    expect(Buffer.from(csv, "utf8").subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  });
});

describe("guestListToCsv", () => {
  it("erzeugt Kopfzeile mit Programmpunkten und Statusspalten", () => {
    const csv = guestListToCsv({
      events: [
        { id: 1, title: "Standesamt", startsAt: "2027-09-18T09:00:00.000Z" },
        { id: 2, title: "Feier", startsAt: "2027-09-18T12:00:00.000Z" },
      ],
      rows: [
        {
          guestId: 1,
          householdId: 1,
          householdName: "Familie Ößterlé",
          firstName: "Lena",
          lastName: "Ößterlé",
          isChild: true,
          isCompanion: false,
          diet: "kinder",
          allergies: 'Nüsse; "Spuren"',
          allergyConsent: true,
          statuses: ["nicht eingeladen", "zugesagt"],
          message: "Wir kommen!\nBis bald",
        },
      ],
    });
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe(
      "Haushalt;Vorname;Nachname;Kind;Begleitung;Essen;Allergien/Unverträglichkeiten;Einwilligung Allergien;Standesamt;Feier;Nachricht des Haushalts",
    );
    expect(lines[1]).toBe(
      'Familie Ößterlé;Lena;Ößterlé;ja;nein;Kindermenü;"Nüsse; ""Spuren""";ja;nicht eingeladen;zugesagt;"Wir kommen!\nBis bald"',
    );
  });

  it("baut einen Dateinamen mit Datum", () => {
    expect(guestListFilename(new Date("2027-05-01T10:00:00Z"))).toBe("gaesteliste-2027-05-01.csv");
    // Datum in Berliner Ortszeit: 23:30 UTC am 30.04. ist schon der 01.05.
    expect(guestListFilename(new Date("2027-04-30T23:30:00Z"))).toBe("gaesteliste-2027-05-01.csv");
  });
});
