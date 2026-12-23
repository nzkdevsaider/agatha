import { motion, useReducedMotion } from "motion/react";

const PIECE_COUNT = 60;
const COLORS = ["bg-primary", "bg-success", "bg-warning", "bg-danger", "bg-foreground"];

const PIECES = Array.from({ length: PIECE_COUNT }, (_, index) => ({
  id: `piece-${index}`,
  left: (index * 37) % 100,
  delay: ((index * 13) % 20) / 25,
  duration: 1.6 + ((index * 7) % 10) / 10,
  drift: ((index * 29) % 120) - 60,
  turn: index % 2 === 0 ? 540 : -540,
  color: COLORS[index % COLORS.length],
}));

export function Confetti() {
  if (useReducedMotion()) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="confetti"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {PIECES.map((piece) => (
        <motion.span
          key={piece.id}
          className={`absolute top-0 h-3 w-2 rounded-xs ${piece.color}`}
          style={{ left: `${piece.left}%` }}
          initial={{ y: -20, x: 0, rotate: 0 }}
          animate={{ y: "105vh", x: piece.drift, rotate: piece.turn }}
          transition={{ duration: piece.duration, delay: piece.delay, ease: "easeIn" }}
        />
      ))}
    </div>
  );
}
