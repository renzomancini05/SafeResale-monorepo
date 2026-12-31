import Cornice from "../Cornice";
import Modulo from "../account/Modulo";

export const metadata = { title: "Registrazione · SafeResale" };

export default function Page() {
  return <Cornice mostraAccount={false}><Modulo modo="registrazione" /></Cornice>;
}
