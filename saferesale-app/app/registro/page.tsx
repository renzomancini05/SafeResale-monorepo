import Cornice from "../Cornice";
import { esempi } from "../portafoglio/demo";
import Registro from "./Registro";
import "./registro.css";

export const metadata = { title: "Registro pubblico · SafeResale" };

export default function Page() {
  // Solo i campi pubblici dei tre esempi, senza dati del proprietario o fotografie.
  const beni = esempi.map(({ marca, modello, categoria, seriale, emittente, emissione, stato, eventi }) => ({
    marca, modello, categoria, seriale, emittente, emissione, stato, eventi,
  }));
  return <Cornice><Registro beni={beni} /></Cornice>;
}
