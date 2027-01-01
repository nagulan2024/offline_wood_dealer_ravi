// Rounding for money and weights. toPrecision(15) drops binary noise first, so 0.5 x 20.15 = 10.075 becomes 10.08, not 10.07.
// "+ 0" turns -0 into 0. Keep in step with round2 and round3 in src/lib/format.ts.
const round = (n, f) => Math.round(Number((n * f).toPrecision(15))) / f + 0
export const round2 = (n) => round(n, 100)
export const round3 = (n) => round(n, 1000)
