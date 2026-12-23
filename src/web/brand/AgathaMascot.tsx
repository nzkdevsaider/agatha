import { motion, useReducedMotion } from "motion/react";

export type MascotMood = "hello" | "listening" | "thinking" | "happy";

const BODY_PATH =
  "M12.983 21.186a1 1 0 0 1-1.966 0 10 10 0 0 0-8.203-8.203 1 1 0 0 1 0-1.966 10 10 0 0 0 8.203-8.203 1 1 0 0 1 1.966 0 10 10 0 0 0 8.203 8.203 1 1 0 0 1 0 1.966 10 10 0 0 0-8.203 8.203";

const EYE_CENTERS = [10.3, 13.7];
const EYE_RADIUS_Y = 1.15;

const MOUTHS: Record<MascotMood, string> = {
  hello: "M10.8 13.9q1.2 1.3 2.4 0",
  listening: "M11.2 14.1q0.8 0.6 1.6 0",
  thinking: "M11.3 14.4h1.4",
  happy: "M10.4 13.7q1.6 2.2 3.2 0z",
};

const BODY_MOTION = {
  hello: { rotate: [0, -8, 8, -4, 0], y: 0 },
  listening: { rotate: 0, y: [0, -3, 0] },
  thinking: { rotate: [0, 90], y: 0 },
  happy: { rotate: 0, y: [0, -10, 0] },
};

const BODY_DURATION_SECONDS: Record<MascotMood, number> = {
  hello: 1.6,
  listening: 3,
  thinking: 1.4,
  happy: 0.7,
};

export function AgathaMascot({ mood, className }: { mood: MascotMood; className?: string }) {
  const still = useReducedMotion();
  const thinking = mood === "thinking";

  return (
    <div aria-hidden="true" data-mood={mood} className={className}>
      <motion.div
        className="relative size-full"
        animate={still ? undefined : { y: BODY_MOTION[mood].y }}
        transition={{ duration: BODY_DURATION_SECONDS[mood], repeat: Number.POSITIVE_INFINITY }}
      >
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="absolute inset-0 size-full text-primary"
          animate={still ? { rotate: 0 } : { rotate: BODY_MOTION[mood].rotate }}
          transition={{
            duration: BODY_DURATION_SECONDS[mood],
            repeat: thinking ? Number.POSITIVE_INFINITY : 0,
          }}
        >
          <path d={BODY_PATH} fill="currentColor" />
        </motion.svg>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute inset-0 size-full">
          {EYE_CENTERS.map((cx) => (
            <motion.ellipse
              key={cx}
              cx={cx}
              cy={11.6}
              rx={0.85}
              ry={EYE_RADIUS_Y}
              className="fill-primary-foreground"
              initial={{ ry: EYE_RADIUS_Y }}
              animate={still ? undefined : { ry: [EYE_RADIUS_Y, EYE_RADIUS_Y, 0.15, EYE_RADIUS_Y] }}
              transition={{
                duration: 3.2,
                times: [0, 0.92, 0.96, 1],
                repeat: Number.POSITIVE_INFINITY,
              }}
            />
          ))}
          <path
            d={MOUTHS[mood]}
            className="stroke-primary-foreground"
            fill="none"
            strokeWidth={0.55}
            strokeLinecap="round"
          />
        </svg>
      </motion.div>
    </div>
  );
}
