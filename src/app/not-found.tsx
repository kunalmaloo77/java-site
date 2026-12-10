import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <p className="font-mono text-sm text-java">404 · SeatNotFoundException</p>
      <h1 className="mt-2 text-2xl font-bold text-white">That page isn&apos;t on the seat map.</h1>
      <Link href="/" className="mt-6 inline-block rounded-md bg-accent px-4 py-2 text-sm font-semibold text-zinc-950">
        Back to the curriculum
      </Link>
    </div>
  );
}
