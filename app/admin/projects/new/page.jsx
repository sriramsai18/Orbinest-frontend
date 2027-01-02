"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { workspace } from "@/lib/workspace";
import { BackLink, Page } from "@/components/ui/Page";

const TYPES = [["Studio", "Studio"], ["1BHK", "1 BHK"], ["2BHK", "2 BHK"], ["3BHK", "3 BHK"], ["4BHK", "4 BHK"], ["Villa", "Villa"], ["Penthouse", "Penthouse"], ["Duplex", "Duplex"], ["Office", "Office"], ["Commercial", "Commercial"]];

export default function NewProjectPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [form, setForm] = useState({ name: "", type: "2BHK", client: "", location: "", area: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const field = (key) => ({ id: key, value: form[key], disabled: busy, className: "field", onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Give the project a name.");
    setError(null);
    setBusy(true);
    const { data, error: insertError } = await supabase
      .from("property_projects")
      .insert({
        name: form.name.trim(), property_type: form.type, client_name: form.client.trim() || null,
        location: form.location.trim() || null, total_area_sqft: parseInt(form.area, 10) || null,
      })
      .select().single();
    if (insertError) {
      console.error("[new project]", insertError);
      setBusy(false);
      return setError("The project could not be saved. Check your connection and try again.");
    }
    workspace.putProject(data);
    return router.push(`/admin/projects/${data.id}`);
  }

  return (
    <Page narrow>
      <BackLink href="/admin/projects">Projects</BackLink>
      <h1 className="text-2xl font-medium tracking-[-0.02em]">New project</h1>
      <p className="mt-2 text-slate">One project for each home. You add the rooms next.</p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-6" noValidate>
        <div>
          <label htmlFor="name" className="label">Name</label>
          <input {...field("name")} type="text" placeholder="Jubilee Hills villa" autoComplete="off" />
        </div>
        <fieldset disabled={busy}>
          <legend className="label">Type of home</legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map(([value, label]) => (
              <label key={value} className="cursor-pointer">
                <input type="radio" name="type" value={value} checked={form.type === value} onChange={() => setForm((f) => ({ ...f, type: value }))} className="peer sr-only" />
                <span className="flex min-h-[44px] items-center rounded-full border border-alabaster/15 px-4 font-medium text-slate hover:border-alabaster/40 peer-checked:border-accent peer-checked:bg-accent/10 peer-checked:text-alabaster peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-alabaster">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="client" className="label">Client <span className="font-normal text-slate">(only you see this)</span></label>
            <input {...field("client")} type="text" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="location" className="label">Location</label>
            <input {...field("location")} type="text" placeholder="Hyderabad" />
          </div>
        </div>
        <div>
          <label htmlFor="area" className="label">Area in square feet</label>
          <input {...field("area")} type="number" min="0" inputMode="numeric" placeholder="1200" />
        </div>
        {error && <p role="alert" className="notice"><AlertTriangle />{error}</p>}
        <button type="submit" disabled={busy} className="btn btn-primary min-h-[48px] w-full sm:w-auto">{busy && <Loader2 className="animate-spin" />}{busy ? "Saving" : "Create Project"}</button>
      </form>
    </Page>
  );
}
