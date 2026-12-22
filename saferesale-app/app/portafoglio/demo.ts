export type Certificato = {
  marca: string;
  modello: string;
  categoria: string;
  seriale: string;
  emittente: string;
  emissione: string;
  stato: "Attivo" | "In cessione" | "Rubato";
  eventi: [string, string][];
};

// Esempi locali del prototipo. Nessun dato del wallet viene letto o salvato.
const passaggi: Certificato["eventi"] = [
  ["Cessione verificata", "14 ott 2026"],
  ["Cessione senza verifica", "22 ott 2026"],
];

export const esempi: Certificato[] = [
  {
    marca: "Atelier Nove", modello: "Orbita 38", categoria: "Orologio", seriale: "AN-00381",
    emittente: "Atelier Nove", emissione: "12 mag 2026",
    stato: "Attivo", eventi: passaggi,
  },
  {
    marca: "Lume Milano", modello: "Linea 24", categoria: "Borsa", seriale: "LM-02418",
    emittente: "Lume Milano", emissione: "08 giu 2026",
    stato: "In cessione", eventi: passaggi,
  },
  {
    marca: "Forma Atelier", modello: "Arco S", categoria: "Occhiali", seriale: "FA-00917",
    emittente: "Forma Atelier", emissione: "19 lug 2026",
    stato: "Rubato", eventi: [...passaggi, ["Segnalazione di furto", "24 nov 2026"]],
  },
];
