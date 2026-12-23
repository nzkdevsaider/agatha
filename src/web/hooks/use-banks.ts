import { type BankView, api } from "@/lib/api";
import { useEffect, useState } from "react";

export function useBanks() {
  const [banks, setBanks] = useState<BankView[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api
      .getBanks()
      .then(({ items }) => !cancelled && setBanks(items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return banks;
}
