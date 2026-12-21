import { Inter } from "next/font/google";
import { esempi } from "./demo";
import Portafoglio from "./Portafoglio";
import "./portafoglio.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "700"] });
export const metadata = { title: "I miei certificati · SafeResale" };

export default function Page() {
  return (
    <div lang="it" className={inter.className}>
      <div className="sr-wallet-shell">
        <header className="sr-wallet-header">
          <svg width="28" height="21" viewBox="-4 0 28 21" aria-hidden="true">
            <path fill="currentColor" d="M0 8 9 0h15l-7 7H9l-3 3h12l-9 9H-4l6-6h8l2-2H-3Z" />
          </svg>
          SafeResale <span>Gruppo 65</span>
        </header>
        <Portafoglio certificati={esempi} />
      </div>
    </div>
  );
}
