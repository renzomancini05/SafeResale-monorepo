import Cornice from "../Cornice";
import Emissione from "./Emissione";
import "../offerte/offerte.css";

export const metadata = { title: "Emetti un certificato · SafeResale" };

export default function Page() {
  return (
    <Cornice>
      <Emissione contratto={process.env.CONTRACT_ADDRESS ?? ""} />
    </Cornice>
  );
}
