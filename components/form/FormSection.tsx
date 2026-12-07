import type { ReactNode } from "react";

export function FormSection({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-b border-zinc-200 py-5">
      <h2 className="text-sm font-semibold tracking-wide text-zinc-900">{title}</h2>
      <p className="rounded-md bg-sky-50 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-sky-950">
        {note}
      </p>
      {children}
    </section>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="font-medium text-zinc-700">{label}</span>
      {children}
    </label>
  );
}
