import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { PasswordInput } from "@/components/ui/PasswordInput";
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
  const next =
    typeof params.next === "string" && params.next.startsWith("/") ? params.next : "/";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <Brand />
        <h1 className="mt-8 font-serif text-3xl leading-tight tracking-tight">
          Sign in to the studio.
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {configured
            ? "Use the email and password for this workspace."
            : "Supabase auth is not configured yet. The local workspace is active."}
        </p>

        {params.error ? (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-sm text-[#8C3A2B]"
          >
            {params.error}
          </p>
        ) : null}

        {!configured ? (
          <div className="card mt-6 p-5">
            <p className="text-sm leading-6 text-ink">
              Add{" "}
              <code className="rounded bg-tint px-1">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code className="rounded bg-tint px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
              <code className="rounded bg-tint px-1">SUPABASE_SERVICE_ROLE_KEY</code> to enable
              accounts and row-level security. Until then, projects and keys stay in the local
              workspace file.
            </p>
            <Link href="/" className="btn-primary mt-4 w-full">
              Open local workspace
            </Link>
          </div>
        ) : (
          <>
            <form action={signIn} className="card mt-6 space-y-3 p-5">
              <input type="hidden" name="next" value={next} />
              <div>
                <label htmlFor="email" className="label">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="input mt-1.5"
                />
              </div>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="current-password"
                label="Password"
                placeholder="Your password"
              />
              <button type="submit" className="btn-primary w-full">
                Sign in
              </button>
            </form>

            <form action={signUp} className="card mt-3 space-y-3 p-5">
              <input type="hidden" name="next" value={next} />
              <p className="text-sm font-semibold">Create an account</p>
              <div>
                <label htmlFor="signup-email" className="label">
                  Email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="input mt-1.5"
                />
              </div>
              <PasswordInput
                id="signup-password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                label="Password"
                hint="8+ characters"
                placeholder="Choose a password"
              />
              <button type="submit" className="btn-secondary w-full">
                Create account
              </button>
            </form>
          </>
        )}

        <p className="mt-6 text-[11px] leading-5 text-muted">
          Kwyre runs the full workflow: verified market research, a fact-checked chapter plan,
          chapter-by-chapter writing, editorial cover design, and a print-grade PDF.
        </p>
      </div>
    </main>
  );
}
