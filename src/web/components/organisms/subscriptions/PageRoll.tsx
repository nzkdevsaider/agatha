import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

const ROLL_SECONDS = 0.7;
const ROLL_EASE = [0.77, 0, 0.175, 1] as const;
const OVER_RINGS = 1.25;

interface Turn {
  from: ReactNode;
  pageKey: string;
  forward: boolean;
}

function RollingSheet({
  forward,
  onDone,
  children,
}: {
  forward: boolean;
  onDone: () => void;
  children: ReactNode;
}) {
  const progress = useMotionValue(forward ? 0 : OVER_RINGS);
  const clipPath = useTransform(progress, (value) => `inset(0 0 ${Math.min(value, 1) * 100}% 0)`);
  const rollY = useTransform(progress, (value) => `${-value * 100}%`);
  const rollOpacity = useTransform(progress, [0, 0.08, 1, OVER_RINGS], [0, 1, 1, 0]);
  const rollScale = useTransform(progress, [1, OVER_RINGS], [1, 0.25]);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const controls = animate(progress, forward ? OVER_RINGS : 0, {
      duration: ROLL_SECONDS,
      ease: ROLL_EASE,
      onComplete: () => done.current(),
    });
    return () => controls.stop();
  }, [forward, progress]);

  return (
    <div aria-hidden="true" inert className="pointer-events-none absolute inset-0 z-20">
      <motion.div className="h-full bg-card" style={{ clipPath }}>
        {children}
      </motion.div>
      <motion.div className="absolute inset-0" style={{ y: rollY }}>
        <motion.div
          className="-inset-x-1.5 absolute bottom-0 h-16 origin-bottom -rotate-1 rounded-lg border border-border bg-gradient-to-b from-card via-card to-muted shadow-lg"
          style={{ opacity: rollOpacity, scaleY: rollScale }}
        />
      </motion.div>
    </div>
  );
}

export function PageRoll({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const last = useRef({ pageKey, children });
  const [turn, setTurn] = useState<Turn | null>(null);

  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { pageKey, children };
    if (previous.pageKey === pageKey || reducedMotion) return;
    setTurn({ from: previous.children, pageKey, forward: pageKey > previous.pageKey });
  }, [pageKey, children, reducedMotion]);

  return (
    <div className="relative">
      <div>{turn && !turn.forward ? turn.from : children}</div>
      {turn && (
        <RollingSheet key={turn.pageKey} forward={turn.forward} onDone={() => setTurn(null)}>
          {turn.forward ? turn.from : children}
        </RollingSheet>
      )}
    </div>
  );
}
