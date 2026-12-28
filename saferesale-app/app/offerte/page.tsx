import Cornice from "../Cornice";
import Offerte from "./Offerte";
import "./offerte.css";

export const metadata = { title: "Offerte e cessioni · SafeResale" };
export default function Page() {
  return (
    <Cornice>
      <Offerte contratto={process.env.CONTRACT_ADDRESS ?? ""} />
    </Cornice>
  );
}
