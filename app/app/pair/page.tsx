"use client";
import { useState } from "react";
export default function Pair() {
  const [code, setCode] = useState(""); const [msg, setMsg] = useState("");
  const submit = async () => {
    const res = await fetch("/api/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "That code did not work"); return; }
    const dest = data.screen.role === "kitchen" ? "/kitchen" : data.screen.role === "pos" ? "/pos" : data.screen.role === "owner" ? "/owner" : "/staff";
    setMsg(`Paired as “${data.screen.name}”. Opening your screen…`);
    setTimeout(() => { window.location.href = dest; }, 800);
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-stone-100 p-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-6 w-full max-w-xs">
        <h1 className="font-display text-xl mb-1">Add this screen</h1>
        <p className="text-sm text-stone-500 mb-4">On the owner screen, go to Screens and choose “Add a screen”. Enter the 6-digit code it shows here.</p>
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric"
          className="w-full border border-stone-300 rounded-lg px-3 py-3 text-center text-2xl tracking-[0.4em]" placeholder="000000" />
        {msg && <p className="text-sm mt-2 text-stone-600">{msg}</p>}
        <button onClick={submit} className="w-full mt-4 bg-stone-900 text-white rounded-lg py-3 font-medium">Pair screen</button>
      </div>
    </main>
  );
}
