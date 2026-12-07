"use client";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex max-w-lg flex-col gap-3 px-6 py-16">
      <h1 className="text-xl font-semibold">The generator hit an error</h1>
      <p className="text-sm text-zinc-600">{error.message}</p>
      <button type="button" className="w-fit rounded-lg border px-3 py-1.5 text-sm" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
