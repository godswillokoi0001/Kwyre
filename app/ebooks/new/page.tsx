import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { NewEbookForm } from "@/components/NewEbookForm";
import { requireViewer } from "@/lib/auth";
import { getStoreMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function NewEbookPage() {
  const viewer = await requireViewer();

  return (
    <AppShell viewer={viewer} storeMode={getStoreMode()}>
      <Link href="/" className="text-xs font-semibold text-muted hover:text-ink">
        ← Dashboard
      </Link>
      <p className="label mt-5">New project</p>
      <h1 className="mt-2 font-serif text-3xl leading-tight sm:text-[34px]">
        What problem should this guide solve?
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
        A specific niche produces sharper research. You can change the angle after you see the
        live evidence, and nothing is generated until you choose it.
      </p>
      <NewEbookForm />
    </AppShell>
  );
}
