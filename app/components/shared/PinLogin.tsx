"use client";
import { useState } from "react";
import { authApi } from "@/lib/client/api";
import { btnDark, cardCls } from "@/components/shared/primitives";

export function PinLogin({ title, onDone }: { title: string; onDone: (staff: { name: string; role: string }) => void }) {
  const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    const { ok, data } = await authApi.signIn({ pin });
    if (!ok) { setErr((data as { error?: string }).error ?? "Sign-in failed"); return; }
    onDone((data as unknown as { staff: { name: string; role: string } }).staff);
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-6 sm:p-8 w-full max-w-xs animate-rise`}>
        <div className="w-10 h-10 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-lg mb-4">E</div>
        <h1 className="font-display text-2xl mb-1">{title}</h1>
        <p className="text-sm text-stone-500 mb-5">Enter your staff PIN.</p>
        <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full border border-stone-300 rounded-xl px-3 py-3.5 text-center text-2xl tracking-[0.5em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="••••" autoFocus />
        {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{err}</p>}
        <button onClick={submit} className={`${btnDark} w-full mt-4 min-h-12 text-base`}>Sign in</button>
      </div>
    </div>
  );
}
