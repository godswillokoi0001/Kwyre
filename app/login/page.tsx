import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { authConfigured, getViewer } from "@/lib/auth";
import { signIn, signUp } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const configured = authConfigured();
  if (configured) {
    const viewer = await getViewer();
    if (viewer) redirect("/");
  }

  const params = await searchParams;
  const next = typeof params.next === "string" && params.next.startsWith("/") ? params.next : "/";

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-2 lg:px-8">
      <section className="hidden lg:block">
        <Brand />
        <h1 className="mt-10 font-serif text-4xl leading-[1.1]">
          Turn live buyer pain into a finished digital product.
        </h1>
        <p className="mt-4 max-w-md text-sm leading-7 text-muted">
          Digital Product Suite runs the full workflow: verified market research, a fact-checked
          chapter plan, chapter-by-chapter writing, editorial cover design, and a print-grade PDF.
        </p>
        <ul className="mt-8 space-y-3 text-sm text-ink">
          <li className="border-l-2 border-accent pl-4">Real Reddit quotes and marketplace listings, never invented sources.</li>
          <li className="border-l-2 border-line pl-4">Pooled free AI engines with automatic failover and receipts.</li>
          <li className="border-l-2 border-line pl-4">Zero-key fallbacks: DuckDuckGo, SVG covers, instant browser print.</li>
        </ul>
      </section>

      <section className="w-full max-w-md justify-self-center">
        <div className="lg:hidden">
          <Brand />
        </div>
        <h2 className="mt-8 font-serif text-2xl lg:mt-0">Sign in to the studio</h2>
        <p className="mt-1 text-sm text-muted">
          {configured
            ? "Use the email and password for this workspace."
            : "Supabase auth is not configured yet. The local workspace is active."}
        </p>

        {params.error ? (
          <p className="mt-4 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-sm text-[#8C3A2B]">
            {params.error}
          </p>
        ) : null}

        {!configured ? (
          <div className="card mt-5 p-5">
            <p className="text-sm leading-6 text-ink">
              Add <code className="rounded bg-[#F2EFE9] px-1">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code className="rounded bg-[#F2EFE9] px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
              <code className="rounded bg-[#F2EFE9] px-1">SUPABASE_SERVICE_ROLE_KEY</code> to enable
              accounts and row-level security. Until then, projects and keys stay in the local
              workspace file.
            </p>
            <Link href="/" className="btn-primary mt-4 w-full">
              Open local workspace
            </Link>
          </div>
        ) : (
          <>
            <form action={signIn} className="card mt-5 space-y-3 p-5">
              <input type="hidden" name="next" value={next} />
              <div>
                <label htmlFor="email" className="label">Email</label>
                <input id="email" name="email" type="email" autoComplete="email" required className="input mt-1.5" />
              </div>
              <div>
                <label htmlFor="password" className="label">Password</label>
                <input id="password" name="password" type="password" autoComplete="current-password" required className="input mt-1.5" />
              </div>
              <button type="submit" className="btn-primary w-full">Sign in</button>
            </form>

            <form action={signUp} className="card mt-3 space-y-3 p-5">
              <input type="hidden" name="next" value={next} />
              <p className="text-sm font-semibold">Create an account</p>
              <div>
                <label htmlFor="signup-email" className="label">Email</label>
                <input id="signup-email" name="email" type="email" autoComplete="email" required className="input mt-1.5" />
              </div>
              <div>
                <label htmlFor="signup-password" className="label">Password (8+ characters)</label>
                <input id="signup-password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input mt-1.5" />
              </div>
              <button type="submit" className="btn-secondary w-full">Create account</button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
