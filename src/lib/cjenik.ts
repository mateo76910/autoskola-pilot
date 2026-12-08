import {
  CJENICI,
  REFERENTNI_DATUM,
  TRGOVCI,
  USLUGE,
  type CjenikVerzija,
  type Grupa,
  type Sifra,
  type Trgovac,
  type Usluga,
} from "@/data/cjenik";

export type StavkaCjenika = {
  sifra: Sifra;
  grupa: Grupa;
  kategorija: string;
  posjeduje: string;
  naziv: string;
  cijena: number;
  /** Izostavljeno = stavka bez bazne cijene (popust za oblik plaćanja). */
  bazna?: { iznos: number; datum: string };
  akcija?: string;
};

export type DatotekaCjenika = {
  naziv: string;
  trgovac: Trgovac;
  verzija: CjenikVerzija;
  trenutna: boolean;
};

const pad = (n: number | string, len = 2) => String(n).padStart(len, "0");

function iznos(cents: number): { cijeli: string; decimale: string } {
  return {
    cijeli: String(Math.trunc(cents / 100)),
    decimale: pad(Math.abs(cents % 100)),
  };
}

/** 161100 → "1.611,00 €" */
export function formatEur(cents: number): string {
  const { cijeli, decimale } = iznos(cents);
  return `${cijeli.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${decimale} €`;
}

/** 161100 → "1611,00" (CSV: bez oznake valute i bez točke za tisućice) */
export function formatCsvIznos(cents: number): string {
  const { cijeli, decimale } = iznos(cents);
  return `${cijeli},${decimale}`;
}

/** "2026-09-10" → "10.9.2026." */
export function formatDatum(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}.${m}.${y}.`;
}

/** "2026-11-16T15:00" → "16.11.2026. u 15:00" */
export function formatObjavljeno(objavljeno: string): string {
  return `${formatDatum(objavljeno)} u ${objavljeno.slice(11, 16)}`;
}

function nazivUsluge(kategorija: string, posjeduje: string): string {
  const uz = posjeduje === "/" ? "" : ` (kandidat posjeduje ${posjeduje})`;
  return `Osposobljavanje za vozača – kategorija ${kategorija}${uz}`;
}

export function stavke(verzija: CjenikVerzija): StavkaCjenika[] {
  return USLUGE.flatMap((u: Usluga & { sifra: Sifra }) => {
    const cijena = verzija.cijene[u.sifra];
    if (cijena === undefined) return [];
    return [
      {
        sifra: u.sifra,
        grupa: u.grupa,
        kategorija: u.kategorija,
        posjeduje: u.posjeduje,
        naziv: nazivUsluge(u.kategorija, u.posjeduje),
        cijena,
        bazna: u.bezBazne
          ? undefined
          : { iznos: u.bazna, datum: u.baznaDatum ?? REFERENTNI_DATUM },
        akcija: verzija.akcije?.[u.sifra],
      },
    ];
  });
}

export function trenutniCjenik(): CjenikVerzija {
  return CJENICI[CJENICI.length - 1];
}

/**
 * Naziv po čl. 6. st. 4. Pravilnika o načinu objave cjenika proizvoda
 * (isti cjenik za sva prodajna mjesta trgovca): OIB, ZA_SVA_PRODAJNA_MJESTA,
 * naznaka cjenika usluga, broj pohrane i vremenska oznaka objave
 * GGGGMMDD_SSMM, npr.
 * 08171969001_ZA_SVA_PRODAJNA_MJESTA_USLUGE_002_20261207_1700.csv
 */
export function nazivDatoteke(
  verzija: CjenikVerzija,
  trgovac: Trgovac,
): string {
  const [datum, vrijeme] = verzija.objavljeno.split("T");
  return [
    trgovac.oib,
    "ZA_SVA_PRODAJNA_MJESTA",
    "USLUGE",
    pad(verzija.brojPohrane, 3),
    datum.replaceAll("-", ""),
    vrijeme.replace(":", ""),
  ].join("_") + ".csv";
}

export function sveDatoteke(): DatotekaCjenika[] {
  const trenutna = trenutniCjenik();
  return CJENICI.flatMap((verzija) =>
    TRGOVCI.map((trgovac) => ({
      naziv: nazivDatoteke(verzija, trgovac),
      trgovac,
      verzija,
      trenutna: verzija === trenutna,
    })),
  );
}

/** Redoslijed stupaca po čl. 3. st. 3. i 4. Pravilnika (cjenik usluga). */
const CSV_ZAGLAVLJE = [
  "Naziv usluge",
  "Maloprodajna cijena (EUR)",
  "Posebni oblik prodaje",
  "Bazna cijena (EUR)",
];

function csvPolje(v: string): string {
  return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** UTF-8 s BOM-om (da Excel ispravno prikaže č/ć/š), ";" kao razdjelnik, CRLF. */
export function generirajCsv(verzija: CjenikVerzija): string {
  const redovi = [
    CSV_ZAGLAVLJE,
    ...stavke(verzija).flatMap((s) =>
      s.bazna
        ? [
            [
              s.naziv,
              formatCsvIznos(s.cijena),
              s.akcija ? "DA" : "NE",
              formatCsvIznos(s.bazna.iznos),
            ],
          ]
        : [],
    ),
  ];
  return "﻿" + redovi.map((r) => r.map(csvPolje).join(";")).join("\r\n") + "\r\n";
}
