import { useResource } from "@/hooks/use-resource";
import { type CategoryView, api } from "@/lib/api";

const NONE: CategoryView[] = [];
const fetchCategories = async () => (await api.getCategories()).items;

export function useCategories() {
  return useResource(fetchCategories, "").data ?? NONE;
}
