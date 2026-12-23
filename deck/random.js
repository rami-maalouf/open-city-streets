// numbers that look random and come in the same order on every visit.
export function randomStream(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
