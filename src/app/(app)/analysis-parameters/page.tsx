import { loadAnalysisParameters } from "@/lib/analysis-parameters";
import { requireRoles } from "@/lib/auth";
import { DismissNote } from "@/components/DismissNote";
import { PageTitle } from "@/components/ui";
import { AnalysisParametersWorkspace } from "./AnalysisParametersWorkspace";

export default async function AnalysisParametersPage() {
  await requireRoles(["admin"]);
  const rows = await loadAnalysisParameters();

  if (!rows) {
    return (
      <div>
        <PageTitle title="Analysis parameters" />
        <DismissNote className="text-sm text-red-700">
          Run the analysis parameters SQL (0085) in the editor, then open this page again.
        </DismissNote>
      </div>
    );
  }

  return <AnalysisParametersWorkspace rows={rows} />;
}
