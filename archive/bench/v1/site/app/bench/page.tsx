import type { Metadata, Viewport } from "next";
import { Bench } from "../../../bench/Bench";
import "../../../bench/bench.css";

export const metadata: Metadata = {
  title: { absolute: "Bench — Serious Putty" },
  description: "Build a set of spaces for ANKOS datasets.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, maximumScale: undefined, userScalable: true,
};

export default function BenchPage() {
  return <Bench />;
}
