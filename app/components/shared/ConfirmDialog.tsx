"use client";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { btnDark, btnOutline, btnDanger } from "@/components/shared/primitives";

/* ---- Shared confirm dialogs (shadcn Dialog) ---- */
export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", danger = false, onConfirm, onClose, children }: {
  open: boolean; title: string; description?: string; confirmLabel?: string; danger?: boolean;
  onConfirm: () => void; onClose: () => void; children?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <DialogFooter>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={danger ? btnDanger : btnDark} onClick={onConfirm}>{confirmLabel}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PinConfirmDialog({ open, title, description, confirmLabel = "Confirm", onSubmit, onClose }: {
  open: boolean; title: string; description?: string; confirmLabel?: string;
  onSubmit: (pin: string) => void; onClose: () => void;
}) {
  const [pin, setPin] = useState("");
  useEffect(() => { if (open) setPin(""); }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <input type="password" inputMode="numeric" value={pin} autoFocus
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && pin) onSubmit(pin); }}
          className="w-full border border-stone-300 rounded-xl px-3 py-3 text-center text-2xl tracking-[0.5em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="••••" aria-label="Manager PIN" />
        <DialogFooter>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={btnDanger} disabled={!pin} onClick={() => onSubmit(pin)}>{confirmLabel}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
