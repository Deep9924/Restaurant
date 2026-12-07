"use client";
import { useState } from "react";
import { pairApi } from "@/lib/client/api";
import { btnDark, cardCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";

export default function PairPage() {
  const [code, setCode] = useState(""); const [msg, setMsg] = useState("");
  const submit = async () => {
    const { ok, data } = await pairApi.pair(code);
    if (!ok) { setMsg((data as { error?: string }).error ?? "That code did not work"); return; }
    const screen = (data as { screen: { name: string; role: string } }).screen;
    const dest = screen.role === "kitchen" ? "/kitchen" : screen.role === "pos" ? "/pos" : screen.role === "owner" ? "/owner" : "/staff";
    notifySuccess(`Paired as “${screen.name}”.`, "pair-success");
    setMsg(`Paired as “${screen.name}”. Opening your screen…`);
    setTimeout(() => { window.location.href = dest; }, 800);
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-5 sm:p-6 w-full max-w-xs animate-rise`}>
        <div className="w-9 h-9 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-base mb-3">E</div>
        <h1 className="font-display text-xl mb-1">Add this screen</h1>
        <p className="text-[13px] text-stone-500 mb-4">On the owner screen, go to Screens and choose “Add a screen”. Enter the 6-digit code it shows here.</p>
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" aria-label="6-digit pairing code" autoComplete="one-time-code"
          className="w-full border border-stone-300 rounded-xl px-3 py-3 text-center text-xl tracking-[0.4em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="000000" />
        {msg && <p className="text-sm mt-3 text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">{msg}</p>}
        <button onClick={submit} className={`${btnDark} w-full mt-4 min-h-12 text-[15px]`}>Pair screen</button>
      </div>
    </main>
  );
}
