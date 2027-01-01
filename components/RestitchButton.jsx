"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Loader2 } from "lucide-react";

export default function RestitchButton({ projectId }) {
  const router = useRouter();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetryStitch = async () => {
    if (!confirm("Are you sure you want to restitch this panorama using the existing frames? The room will be temporarily unavailable while processing.")) {
      return;
    }

    setIsRetrying(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/retry-stitch`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Retry failed");
      }

      // Redirect back to dashboard to see processing state
      router.push("/admin/projects");
      router.refresh();
    } catch (err) {
      alert(`Error retrying stitch: ${err.message || err}`);
      setIsRetrying(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleRetryStitch}
      disabled={isRetrying}
      className="flex items-center gap-1.5 text-sm text-amber-400/80 transition-colors hover:text-amber-300 disabled:opacity-50"
      title="Restitch Panorama (if alignment was inaccurate)"
    >
      {isRetrying ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <RefreshCw className="h-3.5 w-3.5" />
      )}
      Restitch Panorama
    </button>
  );
}
