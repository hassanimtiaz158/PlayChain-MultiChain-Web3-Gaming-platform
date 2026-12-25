"use client";

import Leaderboard from "@/app/_components/Leaderboard";

export default function Home() {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center gap-8 bg-cover bg-center"
      style={{ backgroundImage: "url('/images/main-background.png')" }}
    >
      <div className="text-center">
        <h1 className="text-6xl text-[var(--color-text-brand)]">PlayChain</h1>
        <p className="mt-4 text-[var(--color-text-gentle)]">
          Trade smarter, survive longer.
        </p>
      </div>
      <Leaderboard />
    </main>
  );
}
