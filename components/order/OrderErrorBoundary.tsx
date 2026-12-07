"use client";

import { Component, type ReactNode } from "react";

export class OrderErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    if (!this.state.message) return this.props.children;
    return (
      <main className="mx-auto flex max-w-lg flex-col gap-3 px-6 py-16">
        <h1 className="text-xl font-semibold">The generator hit an error</h1>
        <p className="text-sm text-zinc-600">{this.state.message}</p>
        <button
          type="button"
          className="w-fit rounded-lg border px-3 py-1.5 text-sm"
          onClick={() => this.setState({ message: null })}
        >
          Try again
        </button>
      </main>
    );
  }
}
