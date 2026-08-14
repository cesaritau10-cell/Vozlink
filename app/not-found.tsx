import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 font-mono">
      <h2 className="text-2xl font-bold text-red-500">404 - SEGMENT NOT FOUND</h2>
      <p className="text-zinc-500 mt-2 uppercase tracking-widest text-xs">Access request denied by VozLink Protocol</p>
      <Link href="/" className="mt-8 text-emerald-500 hover:underline">RETURN TO BASE</Link>
    </div>
  );
}
