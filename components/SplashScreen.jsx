"use client";

import { useEffect, useRef, useState } from "react";
import "./splash.css";

const SHOW_MS = 2900; // the animation, and a moment to read the name
const LONGEST_MS = 7000; // leave anyway on a very slow connection

/**
 * The opening animation. It is plain HTML and CSS: the server sends it with the
 * page, and it keeps moving smoothly while the 3D code loads behind it.
 *
 * @param {Object} props
 * @param {Promise<void>} props.ready   Resolves when the page behind has its first picture.
 * @param {() => void} props.onComplete Called after it has faded away.
 */
export default function SplashScreen({ ready, onComplete }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onComplete);
  done.current = onComplete;

  useEffect(() => {
    let active = true;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    Promise.race([Promise.all([wait(SHOW_MS), ready]), wait(LONGEST_MS)]).then(async () => {
      if (!active) return;
      setLeaving(true);
      await wait(850);
      if (active) done.current?.();
    });
    return () => { active = false; };
  }, [ready]);

  return (
    <div className="splash" data-leaving={leaving || undefined}>
      <div className="splash-art">
        <i className="splash-ring splash-ring-1" />
        <i className="splash-ring splash-ring-2" />
        <i className="splash-ring splash-ring-3" />
        <i className="splash-disc" />
        <p className="splash-name" aria-label="Orbinest°">
          {"ORBINEST".split("").map((letter, i) => <span key={i} aria-hidden="true" style={{ "--i": i }}>{letter}</span>)}
          <b aria-hidden="true">°</b>
        </p>
        <p className="splash-line">360° room tours</p>
      </div>
    </div>
  );
}
