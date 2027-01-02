import WorkspaceFrame from "@/components/ui/WorkspaceFrame";
import "@/components/ui/workspace.css";

export default function WorkspaceLayout({ children }) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}
