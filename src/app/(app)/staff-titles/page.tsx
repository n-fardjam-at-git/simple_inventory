import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/auth";
import { PageTitle } from "@/components/ui";
import { FitPage } from "@/components/list/FitList";
import { NewTitleForm } from "./NewTitleForm";
import { StaffTitlesTable, type StaffTitleRow } from "./StaffTitlesTable";

export default async function StaffTitlesPage() {
  await requireRoles(["admin"]);
  const supabase = await createClient();
  const { data } = await supabase.from("staff_titles").select("id, name").order("name");
  const rows: StaffTitleRow[] = (data ?? []).map((row) => ({ id: row.id, name: row.name }));

  return (
    <div>
      <PageTitle title="Titles" />
      <FitPage>
        <StaffTitlesTable rows={rows} />
        <NewTitleForm />
      </FitPage>
    </div>
  );
}
