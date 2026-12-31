import Cornice from "../Cornice";
import Modulo from "../account/Modulo";

export const metadata = { title: "Accesso · SafeResale" };

export default function Page() {
  return <Cornice mostraAccount={false}><Modulo modo="accesso" /></Cornice>;
}
