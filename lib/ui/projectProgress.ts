import type { EbookProject } from "@/lib/types";

export const STUDIO_STEPS = [
  "Research",
  "Title Lab",
  "Plan & Write",
  "Design",
  "Export",
  "Voice & Launch",
  "Whop Store",
] as const;

export function projectStep(
  project: EbookProject,
  listed = false,
): { step: number; label: string } {
  let step = 1;
  if (listed) step = 7;
  else if (project.pdfPublicUrl || project.pdfStoragePath || project.status === "ready") step = 5;
  else if (project.status === "designed" || project.designStatus === "ready") step = 4;
  else if (project.outline) step = 3;
  else if (project.selectedTopic) step = 2;
  else if (project.research?.ideas.length) step = 2;
  return { step, label: STUDIO_STEPS[step - 1] };
}

export function projectTitle(project: EbookProject): string {
  return (
    project.outline?.title || project.selectedTopic || project.nicheQuery || "Untitled project"
  );
}
