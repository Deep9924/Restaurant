"use client";
import { useState } from "react";
import { authApi } from "@/lib/client/api";
import { btnDark, cardCls, inputCls } from "@/components/shared/primitives";

export function OwnerLogin({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    const { ok, data } = await authApi.signIn({ email, password });
    if (!ok) { setErr((data as { error?: string }).error ?? "Sign-in failed"); return; }
    const staff = (data as { staff?: { role: string } }).staff;
    if (!staff || !["owner", "manager"].includes(staff.role)) { setErr("That account does not have owner access."); return; }
    onDone();
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-5 sm:p-6 w-full max-w-sm animate-rise`}>
        <div className="w-9 h-9 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-base mb-3">E</div>
        <h1 className="font-display text-xl mb-1">Owner sign in</h1>
        <p className="text-[13px] text-stone-500 mb-4">Owners and managers sign in with email and password. Staff PINs are a quick unlock for paired devices only — they don&apos;t work here.</p>
        <div className="grid gap-2.5">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" type="email" autoComplete="email" className={inputCls} />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password" autoComplete="current-password" className={inputCls}
            onKeyDown={(e) => e.key === "Enter" && submit()} />
          <button onClick={submit} className={`${btnDark} min-h-12 text-[15px]`}>Sign in</button>
          {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>}
        </div>
      </div>
    </main>
  );
}
