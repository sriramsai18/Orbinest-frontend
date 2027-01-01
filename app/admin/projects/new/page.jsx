"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const PROPERTY_TYPES = [
  { value: "Studio", label: "Studio", emoji: "🏠" },
  { value: "1BHK", label: "1 BHK", emoji: "🛏️" },
  { value: "2BHK", label: "2 BHK", emoji: "🏡" },
  { value: "3BHK", label: "3 BHK", emoji: "🏘️" },
  { value: "4BHK", label: "4 BHK", emoji: "🏰" },
  { value: "Villa", label: "Villa", emoji: "🏛️" },
  { value: "Penthouse", label: "Penthouse", emoji: "🌆" },
  { value: "Duplex", label: "Duplex", emoji: "🏗️" },
  { value: "Office", label: "Office", emoji: "🏢" },
  { value: "Commercial", label: "Commercial", emoji: "🏬" },
];

export default function NewPropertyProjectPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [name, setName] = useState("");
  const [propertyType, setPropertyType] = useState("2BHK");
  const [clientName, setClientName] = useState("");
  const [location, setLocation] = useState("");
  const [totalArea, setTotalArea] = useState("");
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage("Give the project a name.");
      return;
    }

    setCreating(true);

    const { data: inserted, error: insertErr } = await supabase
      .from("property_projects")
      .insert({
        name: name.trim(),
        property_type: propertyType,
        client_name: clientName.trim() || null,
        location: location.trim() || null,
        total_area_sqft: totalArea ? parseInt(totalArea, 10) || null : null,
      })
      .select()
      .single();

    if (insertErr) {
      setErrorMessage(insertErr.message);
      setCreating(false);
      return;
    }

    // Redirect to the project's rooms page
    router.push(`/admin/projects/${inserted.id}`);
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
        {/* Back link */}
        <button
          type="button"
          onClick={() => router.push("/admin/projects")}
          className="mb-8 flex items-center gap-1.5 text-xs text-white/40 transition-colors hover:text-white/70"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Projects
        </button>

        {/* Header */}
        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">
            Orbinest° — Admin
          </p>
          <h1 className="mt-1 text-2xl font-medium text-white">
            Create New Project
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Set up a property project folder, then add 360° room tours inside
            it.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Project Name */}
          <div>
            <label
              htmlFor="project-name"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Project Name *
            </label>
            <input
              id="project-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Villa Sunrise"
              disabled={creating}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* Property Type — visual selector */}
          <div>
            <label className="mb-2 block text-xs uppercase tracking-wide text-white/50">
              Property Type
            </label>
            <div className="grid grid-cols-5 gap-2">
              {PROPERTY_TYPES.map((pt) => (
                <button
                  key={pt.value}
                  type="button"
                  onClick={() => setPropertyType(pt.value)}
                  disabled={creating}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium transition-all disabled:opacity-50",
                    propertyType === pt.value
                      ? "border-white/30 bg-white/10 text-white"
                      : "border-white/5 bg-white/[0.02] text-white/40 hover:border-white/15 hover:text-white/60"
                  )}
                >
                  <span className="text-lg">{pt.emoji}</span>
                  {pt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Client Name + Location */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="client-name"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                Client Name
              </label>
              <input
                id="client-name"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Mr. Hemsworth"
                disabled={creating}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>
            <div>
              <label
                htmlFor="location"
                className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
              >
                Location
              </label>
              <input
                id="location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Malibu, CA"
                disabled={creating}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          {/* Total Area */}
          <div>
            <label
              htmlFor="total-area"
              className="mb-1.5 block text-xs uppercase tracking-wide text-white/50"
            >
              Total Area (sq ft)
            </label>
            <input
              id="total-area"
              type="number"
              value={totalArea}
              onChange={(e) => setTotalArea(e.target.value)}
              placeholder="1200"
              min="0"
              disabled={creating}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* Error */}
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2.5 text-xs text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {errorMessage}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={creating}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-3.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            {creating ? "Creating project…" : "Create Project"}
            {!creating && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
