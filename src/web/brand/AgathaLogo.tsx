import { cn } from "@/lib/utils";
import type { CSSProperties } from "react";
import logoUrl from "./logo.svg";
import markUrl from "./mark.svg";

function maskedShape(url: string, aspectRatio: string): CSSProperties {
  return {
    aspectRatio,
    maskImage: `url("${url}")`,
    maskSize: "contain",
    maskRepeat: "no-repeat",
    maskPosition: "center",
  };
}

export function AgathaWordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Agatha"
      className={cn("inline-block h-6 shrink-0 bg-current", className)}
      style={maskedShape(logoUrl, "1509 / 487")}
    />
  );
}

export function AgathaMark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Agatha"
      className={cn("inline-block h-6 shrink-0 bg-current", className)}
      style={maskedShape(markUrl, "251 / 374")}
    />
  );
}
