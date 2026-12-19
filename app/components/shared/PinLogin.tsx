"use client";
import { useCallback, useEffect, useState } from "react";
import { authApi, pairApi } from "@/lib/client/api";
import { btnDark, btnOutline, cardCls } from "@/components/shared/primitives";

// Staff quick-unlock (scope §21): the PIN pad appears ONLY when this device
// holds a paired-device credential for this restaurant. An unpaired browser
// gets the pairing explanation + the code entry to pair this device — a PIN
// typed here could never work, so it isn't offered.
export function PinLogin({ title, onDone }: { title: string; onDone: (staff: { name: string; role: string }) => void }) {
  const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const [device, setDevice] = useState<{ paired: boolean; name?: string; role?: string } | null>(null);
  const [testing, setTesting] = useState<{ on: boolean; staff: { id: number; name: string; role: string }[] }>({ on: false, staff: [] });
  const [code, setCode] = useState(""); const [pairMsg, setPairMsg] = useState("");

  const loadDevice = useCallback(async () => {
    try {
      const res = await fetch("/api/auth");
      const d = await res.json() as { device?: { paired: boolean; name?: string; role?: string }; testing?: { on: boolean; staff: { id: number; name: string; role: string }[] } };
      setDevice(d.device ?? { paired: false });
      if (d.testing) setTesting(d.testing);
    } catch { setDevice({ paired: false }); }
  }, []);
  useEffect(() => { void loadDevice(); }, [loadDevice]);

  const submit = async () => {
    setErr("");
    const { ok, data } = await authApi.signIn({ pin });
    if (!ok) { setErr((data as { error?: string }).error ?? "Sign-in failed"); return; }
    onDone((data as unknown as { staff: { name: string; role: string } }).staff);
  };
  const testEnter = async (id: number) => {
    setErr("");
    const { ok, data } = await authApi.signIn({ testStaffId: id });
    if (!ok) { setErr((data as { error?: string }).error ?? "Entry failed"); return; }
    onDone((data as unknown as { staff: { name: string; role: string } }).staff);
  };
  const pair = async () => {
    setPairMsg("");
    const { ok, data } = await pairApi.pair(code);
    if (!ok) { setPairMsg((data as { error?: string }).error ?? "That code did not work"); return; }
    setCode("");
    await loadDevice();
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-5 sm:p-6 w-full max-w-xs animate-rise`}>
        <div className="w-9 h-9 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-base mb-3">E</div>
        <h1 className="font-display text-xl mb-1">{title}</h1>
        {device === null && <p className="text-[13px] text-stone-500 mb-4">Checking this device…</p>}
        {testing.on && (
          <>
            <p className="text-[13px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg px-3 py-2 mb-4">Testing mode — PINs are off. Tap your name to enter.</p>
            <div className="grid gap-2">
              {testing.staff.map((s) => (
                <button key={s.id} onClick={() => testEnter(s.id)} className={`${btnOutline} w-full min-h-12 justify-between px-4`}>
                  <span className="font-medium">{s.name}</span><span className="text-stone-500 capitalize text-[13px]">{s.role}</span>
                </button>
              ))}
            </div>
            {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{err}</p>}
            <a href="/owner" className="block text-center text-[13px] text-stone-500 underline underline-offset-2 mt-1.5 py-2.5">Owner sign in</a>
          </>
        )}
        {!testing.on && device?.paired && (
          <>
            <p className="text-[13px] text-stone-500 mb-4">Enter your staff PIN. This device is paired as “{device.name}”.</p>
            <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()} aria-label="Staff PIN" autoComplete="off"
              className="w-full border border-stone-300 rounded-xl px-3 py-3 text-center text-xl tracking-[0.5em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="••••" autoFocus />
            {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{err}</p>}
            <button onClick={submit} className={`${btnDark} w-full mt-4 min-h-12 text-[15px]`}>Sign in</button>
          </>
        )}
        {!testing.on && device && !device.paired && (
          <>
            <p className="text-[13px] text-stone-500 mb-3">Staff sign in with a PIN — but only on a device the owner has paired. This device isn&apos;t paired, so PINs don&apos;t work here.</p>
            <p className="text-[13px] text-stone-600 mb-3">Ask the owner to pair it in <span className="font-medium">Owner → Screens</span>, or enter the 6-digit pairing code they give you:</p>
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" aria-label="6-digit pairing code" autoComplete="one-time-code"
              className="w-full border border-stone-300 rounded-xl px-3 py-3 text-center text-xl tracking-[0.4em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="000000" />
            {pairMsg && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{pairMsg}</p>}
            <button onClick={pair} disabled={!code} className={`${btnDark} w-full mt-4 min-h-12 text-[15px]`}>Pair this device</button>
            <a href="/owner" className={`${btnOutline} w-full mt-2.5 min-h-12 text-[15px]`}>Owner sign in</a>
          </>
        )}
      </div>
    </div>
  );
}
