import Cornice from "../Cornice";
import Registro from "./Registro";
import "./registro.css";

export const metadata = { title: "Registro pubblico · SafeResale" };

export default function Page() {
  return <Cornice><Registro /></Cornice>;
}
