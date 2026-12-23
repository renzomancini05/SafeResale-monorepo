import Cornice from "../Cornice";
import { esempi } from "./demo";
import Portafoglio from "./Portafoglio";

export const metadata = { title: "I miei certificati · SafeResale" };

export default function Page() {
  return <Cornice><Portafoglio certificati={esempi} /></Cornice>;
}
