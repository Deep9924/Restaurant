"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      className="toaster group"
      position="top-center"
      gap={8}
      toastOptions={{
        duration: 3500,
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-white group-[.toaster]:text-stone-900 group-[.toaster]:border-stone-200 group-[.toaster]:shadow-[0_8px_24px_rgba(28,25,23,0.12)] group-[.toaster]:rounded-xl group-[.toaster]:text-sm",
          description: "group-[.toast]:text-stone-500",
          actionButton: "group-[.toast]:bg-stone-900 group-[.toast]:text-white",
          cancelButton: "group-[.toast]:bg-stone-100 group-[.toast]:text-stone-600",
          success: "[&_[data-icon]]:text-emerald-600",
          error: "[&_[data-icon]]:text-red-600",
        },
      }}
      style={
        {
          "--normal-bg": "#ffffff",
          "--normal-text": "#1c1917",
          "--normal-border": "#e7e5e4",
          "--border-radius": "0.75rem",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
