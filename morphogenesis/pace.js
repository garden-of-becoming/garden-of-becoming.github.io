// Shared opening for the preview and the interactive experiment, in milliseconds.
export const founderHold = 150;
export function stepTime(step) {
  if (step < 2) return 125;
  if (step < 5) return 100;
  if (step < 10) return 72;
  if (step < 20) return 54;
  return step < 112 ? 51 : 35;
}
