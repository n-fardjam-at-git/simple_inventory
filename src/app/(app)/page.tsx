import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile, homePath } from "@/lib/auth";
import { PageTitle } from "@/components/ui";
import { DashboardMenu } from "./DashboardMenu";

export default async function DashboardPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (profile.role === "customer") {
    const supabase = await createClient();
    const { data: linked } = await supabase
      .from("profiles")
      .select("customer_id")
      .eq("id", profile.id)
      .maybeSingle();
    const customerQuery = linked?.customer_id
      ? supabase.from("customers").select("company_name").eq("id", linked.customer_id).maybeSingle()
      : supabase.from("customers").select("company_name").eq("user_id", profile.id).maybeSingle();
    const { data: customer } = await customerQuery;
    const name = customer?.company_name?.trim() || profile.display_name.trim();
    return (
      <div className="relative h-full min-h-[calc(100dvh-6.75rem)]">
        <img
          src="/landing/showroom.jpg"
          alt="A tailored clothing showroom"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <p className="relative px-8 pt-12 text-center text-3xl font-medium tracking-wide text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
          {name ? `Welcome, ${name}` : "Welcome"}
        </p>
      </div>
    );
  }
  const home = homePath(profile);
  if (home !== "/") redirect(home);
  if (profile.role !== "admin" && profile.dashboard !== "view") {
    return (
      <div>
        <PageTitle title="Dashboard" />
        <p className="text-sm text-stone-500">Nothing is open for this login.</p>
      </div>
    );
  }
  return (
    <div>
      <PageTitle title="Dashboard" />
      <DashboardMenu />
    </div>
  );
}
