import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { NewEbookForm } from "@/components/NewEbookForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireViewer } from "@/lib/auth";
import { getStoreMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function NewEbookPage() {
  const viewer = await requireViewer();

  return (
    <AppShell viewer={viewer} storeMode={getStoreMode()}>
      <nav aria-label="Breadcrumb" className="text-xs font-semibold text-muted">
        <Link href="/ebooks" className="inline-flex min-h-11 items-center hover:text-ink">
          ← Ebooks
        </Link>
      </nav>

      <div className="mx-auto mt-2 w-full max-w-3xl">
        <PageHeader
          title="What problem should this guide solve?"
          subtitle="A specific niche produces sharper research. Nothing is generated until you choose it, and you can change the angle after you see the live evidence."
          className="sm:flex-col sm:items-start"
        />
        <NewEbookForm />
      </div>
    </AppShell>
  );
}
