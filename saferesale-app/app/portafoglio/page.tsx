import Cornice from "../Cornice";
import Portafoglio from "./Portafoglio";

export const metadata = { title: "I miei certificati · SafeResale" };

export default function Page() {
  return <Cornice><Portafoglio contratto={process.env.CONTRACT_ADDRESS ?? ""} /></Cornice>;
}
