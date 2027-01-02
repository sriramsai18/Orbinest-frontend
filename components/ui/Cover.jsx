"use client";

import { useState } from "react";

/** Put on the card around a Cover: the picture turns with the mouse. Only --pan changes, which only moves a transform. */
export const turnWithMouse = {
  onPointerMove: (e) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.querySelector("[data-cover]")?.style.setProperty("--pan", ((e.clientX - box.left) / box.width).toFixed(3));
  },
  onPointerLeave: (e) => e.currentTarget.querySelector("[data-cover]")?.style.removeProperty("--pan"),
};

/** A larger version of a finished panorama, made and kept by the website's own picture service. */
const sharper = (url) => `/_next/image?url=${encodeURIComponent(url)}&w=2048&q=75`;

/**
 * A 360° picture as a cover: cropped to eye level, so it looks like a view of
 * the room. Its box has a fixed shape, so nothing moves while it loads.
 *
 * @param {{ room?: Object, large?: boolean, alt?: string, className?: string, children?: React.ReactNode }} props
 *   large: show the small picture first, then a sharper one on top.
 */
export default function Cover({ room, large = false, alt = "", className = "", children }) {
  const [sharp, setSharp] = useState(false);
  const small = room?.thumbnail_url || room?.panorama_url;
  return (
    <div data-cover className={`cover ${className}`}>
      {small ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={small} alt={alt} decoding="async" draggable={false} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {large && room.panorama_url && <img src={sharper(room.panorama_url)} alt="" decoding="async" draggable={false} className="cover-sharp" data-on={sharp || undefined} onLoad={() => setSharp(true)} ref={(el) => { if (el?.complete && el.naturalWidth) setSharp(true); }} />}
        </>
      ) : <span className="cover-empty" aria-hidden="true" />}
      {children}
    </div>
  );
}
