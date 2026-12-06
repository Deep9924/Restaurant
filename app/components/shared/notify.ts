"use client";
import { toast } from "sonner";

/* ---- Toasts (Sonner): calm wording, deduped by message so rapid repeats
   update the one toast instead of stacking ---- */
export function notifySuccess(message: string, id?: string) { toast.success(message, { id: id ?? `ok:${message}` }); }
export function notifyError(message: string, id?: string) { toast.error(message, { id: id ?? `err:${message}` }); }
