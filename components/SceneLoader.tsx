"use client";

import dynamic from "next/dynamic";

// WebGL only runs in the browser; load the 3D scene after the page paints.
const Scene = dynamic(() => import("./Scene"), { ssr: false, loading: () => <div className="scene" /> });

export default function SceneLoader() {
  return <Scene />;
}
