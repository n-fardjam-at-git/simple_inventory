import { createClient } from "@/lib/supabase/server";
import { requireRoles, titleArea } from "@/lib/auth";
import { DismissNote } from "@/components/DismissNote";
import { PageTitle } from "@/components/ui";
import { FitPage } from "@/components/list/FitList";
import { NewTitleForm } from "./NewTitleForm";
import { StaffTitlesTable, type StaffTitleRow } from "./StaffTitlesTable";

export default async function StaffTitlesPage() {
  await requireRoles(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_titles")
    .select("id, name, area, description")
    .order("name");
  const rows: StaffTitleRow[] = (data ?? []).flatMap((row) => {
    const area = titleArea(row.area);
    return area
      ? [{ id: row.id, name: row.name, area, description: row.description ?? "" }]
      : [];
  });

  return (
    <div>
      <PageTitle title="Titles" />
      {error ? (
        <DismissNote className="mb-3 text-sm text-red-700">{error.message}</DismissNote>
      ) : null}
      <FitPage>
        <StaffTitlesTable rows={rows} />
        <NewTitleForm />
      </FitPage>
    </div>
  );
}
