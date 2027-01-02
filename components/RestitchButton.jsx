"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import ConfirmModal from "@/components/ConfirmModal";
import { useToast } from "@/components/ui/Toast";

/** Stitches a room again from the photos it still has. */
export default function RestitchButton({ projectId, backUrl }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const restitch = async () => {
    setBusy(true);
    const response = await fetch(`/api/projects/${projectId}/retry-stitch`, { method: "POST" }).catch(() => null);
    if (response?.ok) return router.push(backUrl);
    setBusy(false);
    setAsking(false);
    return addToast((await response?.json().catch(() => null))?.error || "Orbinest could not be reached. Try again.", "error");
  };

  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className="btn btn-text !px-3"><RefreshCw /><span className="max-sm:sr-only">Stitch Again</span></button>
      <ConfirmModal
        open={asking} loading={busy} title="Stitch this room again?" message="The same photos are used. Visitors cannot open the room until it is finished."
        confirmLabel="Stitch Again" cancelLabel="Keep It" onConfirm={restitch} onCancel={() => !busy && setAsking(false)}
      />
    </>
  );
}
