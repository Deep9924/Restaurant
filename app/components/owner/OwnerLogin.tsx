"use client";
import { useState } from "react";
import { authApi } from "@/lib/client/api";
import { btnDark, btnOutline, cardCls, inputCls } from "@/components/shared/primitives";

export function OwnerLogin({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const submit = async (body: Record<string, unknown>) => {
    setErr("");
    const { ok, data } = await authApi.signIn(body);
    if (!ok) { setErr((data as { error?: string }).error ?? "Sign-in failed"); return; }
    const staff = (data as { staff?: { role: string } }).staff;
    if (!staff || !["owner", "manager"].includes(staff.role)) { setErr("That account does not have owner access."); return; }
    onDone();
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-6 sm:p-8 w-full max-w-sm animate-rise`}>
        <div className="w-10 h-10 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-lg mb-4">E</div>
        <h1 className="font-display text-2xl mb-1">Owner sign-in</h1>
        <p className="text-sm text-stone-500 mb-5">Use the owner email and password, or an owner/manager PIN.</p>
        <div className="grid gap-2.5">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className={inputCls} />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password" className={inputCls} />
          <button onClick={() => submit({ email, password })} className={`${btnDark} min-h-12 text-base`}>Sign in</button>
          <div className="flex items-center gap-3 text-xs text-stone-400 my-1"><span className="flex-1 border-t border-stone-200" />or<span className="flex-1 border-t border-stone-200" /></div>
          <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="PIN" className={`${inputCls} text-center tracking-[0.4em]`} />
          <button onClick={() => submit({ pin })} className={`${btnOutline} min-h-12`}>Sign in with PIN</button>
          {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>}
        </div>
      </div>
    </main>
  );
}
