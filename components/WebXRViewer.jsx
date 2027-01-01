"use client";

/**
 * WebXRViewer
 * -----------
 * A thin passthrough wrapper that renders its `children` unmodified. The
 * immersive VR entry button that used to live here has been removed because
 * the rest of the pipeline (renderer/scene/camera setup) is not part of this
 * component — see the panorama engine hooks for actual VR session handling.
 *
 * Per the V1 scope note in master_prompt_v1.md, AR mode is explicitly
 * excluded; only immersive-vr is supported.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children
 */
export default function WebXRViewer({ children }) {
  return <>{children}</>;
}