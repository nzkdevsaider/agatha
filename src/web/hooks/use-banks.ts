import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";

const fetchBanks = async () => (await api.getBanks()).items;

export function useBanks() {
  return useResource(fetchBanks, "").data;
}
