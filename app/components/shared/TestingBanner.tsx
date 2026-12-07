"use client";

// Shown on every staff surface while the owner's Testing mode is ON
// (scope §21 addendum): PINs and device pairing are suspended, so the
// state must be impossible to miss.
export function TestingBanner() {
  return (
    <div className="bg-amber-400 text-amber-950 text-center text-[13px] font-semibold px-4 py-2" role="status">
      Testing mode — PINs are off. Turn it off in Owner → Settings when you&apos;re done testing.
    </div>
  );
}
