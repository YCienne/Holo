// Converts a smoothing rate (how many times per second the gap to a
// target would close, if applied continuously) into the slerp/lerp
// fraction to use for however much time actually elapsed this render,
// using the standard exponential-decay formula. This keeps the
// perceived smoothing/lag constant across refresh rates (60Hz vs
// 120Hz) and render-rate dips under load, unlike applying a fixed
// fraction once per render -- whose effective smoothing TIME changes
// with whatever rate render() happens to run at.
export function smoothingAlpha(ratePerSecond: number, delta: number): number {
  return 1 - Math.exp(-ratePerSecond * delta)
}
