import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const SafeResaleModule = buildModule("SafeResaleModule", (m) => {
  // Usa le variabili d'ambiente se presenti, altrimenti gli account #0 e #1 di Hardhat
  const amministratore = process.env.ADMIN_ADDRESS ?? m.getAccount(0);
  const verificatoreAI = process.env.VERIFIER_ADDRESS ?? m.getAccount(1);

  const safeResale = m.contract("SafeResale", [amministratore, verificatoreAI]);

  return { safeResale };
});

export default SafeResaleModule;