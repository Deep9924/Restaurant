export interface LineForTax { amountCents: number; isAlcohol: boolean }
export function calcTax(lines: LineForTax[], gstBps: number, pstBps: number, liquorBps: number) {
  let gst = 0, pst = 0;
  for (const l of lines) {
    gst += Math.round((l.amountCents * gstBps) / 10000);
    pst += Math.round((l.amountCents * (l.isAlcohol ? liquorBps : pstBps)) / 10000);
  }
  return { gstCents: gst, pstCents: pst, taxCents: gst + pst };
}
