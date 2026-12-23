import { type CategoryView, api } from "@/lib/api";
import { useEffect, useState } from "react";

export function useCategories() {
  const [categories, setCategories] = useState<CategoryView[]>([]);
  useEffect(() => {
    let cancelled = false;
    api
      .getCategories()
      .then(({ items }) => !cancelled && setCategories(items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return categories;
}
