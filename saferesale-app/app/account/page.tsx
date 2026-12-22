import Cornice from "../Cornice";
import AreaPersonale from "./Profilo";

export const metadata = { title: "Account e wallet · SafeResale" };

export default function Page() {
  return <Cornice mostraAccount={false}><AreaPersonale /></Cornice>;
}
