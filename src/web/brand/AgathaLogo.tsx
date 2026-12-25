import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import { type CSSProperties, useState } from "react";
import logoSvg from "./assets/logo.svg?raw";
import markUrl from "./assets/mark.svg";

const [outerTransform = "", lettersTransform = ""] = [
  ...logoSvg.matchAll(/transform="(matrix\([^)]*\))"/g),
].map((match) => match[1] ?? "");

const pathData = [...logoSvg.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1] ?? "");
const letterPaths = pathData.slice(0, -1);
const glyphPath = pathData.at(-1) ?? "";
const GLYPH_WRITING_INDEX = 4;

const STROKE_SECONDS = 0.7;
const LETTER_STAGGER_SECONDS = 0.14;
const FILL_LAG_SECONDS = 0.45;
const FILL_SECONDS = 0.35;
const PREMIUM_EASE = [0.4, 0, 0.2, 1] as const;

function writingTransition(writingIndex: number) {
  const start = writingIndex * LETTER_STAGGER_SECONDS;
  return {
    pathLength: { duration: STROKE_SECONDS, delay: start, ease: PREMIUM_EASE },
    fillOpacity: { duration: FILL_SECONDS, delay: start + FILL_LAG_SECONDS, ease: "easeOut" },
    strokeOpacity: {
      duration: FILL_SECONDS,
      delay: start + FILL_LAG_SECONDS + FILL_SECONDS,
      ease: "easeOut",
    },
  } as const;
}

function HandwrittenPath({
  d,
  writingIndex,
  strokeWidth,
  still,
}: {
  d: string;
  writingIndex: number;
  strokeWidth: number;
  still: boolean;
}) {
  return (
    <motion.path
      d={d}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      strokeLinejoin="round"
      initial={still ? false : { pathLength: 0, fillOpacity: 0, strokeOpacity: 1 }}
      animate={{ pathLength: 1, fillOpacity: 1, strokeOpacity: 0 }}
      transition={writingTransition(writingIndex)}
    />
  );
}

export function AgathaWordmark({ className }: { className?: string }) {
  const reducedMotion = useReducedMotion() ?? false;
  const [writingRun, setWritingRun] = useState(0);
  const lettersAfterGlyph = (index: number) => (index >= GLYPH_WRITING_INDEX ? index + 1 : index);

  return (
    <motion.svg
      role="img"
      aria-label="Agatha"
      viewBox="0 0 1509 487"
      className={cn("h-6 w-auto shrink-0 overflow-visible", className)}
      style={{ aspectRatio: "1509 / 487" }}
      onHoverStart={() => {
        if (!reducedMotion) setWritingRun((run) => run + 1);
      }}
    >
      <g key={writingRun} transform={outerTransform}>
        <g transform={lettersTransform}>
          {letterPaths.map((d, index) => (
            <HandwrittenPath
              key={d.slice(0, 24)}
              d={d}
              writingIndex={lettersAfterGlyph(index)}
              strokeWidth={2.4}
              still={reducedMotion}
            />
          ))}
        </g>
        <HandwrittenPath
          d={glyphPath}
          writingIndex={GLYPH_WRITING_INDEX}
          strokeWidth={20}
          still={reducedMotion}
        />
      </g>
    </motion.svg>
  );
}

function maskedShape(url: string, aspectRatio: string): CSSProperties {
  return {
    aspectRatio,
    maskImage: `url("${url}")`,
    maskSize: "contain",
    maskRepeat: "no-repeat",
    maskPosition: "center",
  };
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
