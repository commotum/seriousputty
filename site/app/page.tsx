import type { Metadata } from "next";
import { HomePageTemplate } from "@/src/components/templates";

export const metadata: Metadata = {
  title: { absolute: "Serious Putty — A Commotum Project" },
  description:
    "The experiments we have at hand limit the questions we let ourselves ask. Serious Putty was built to inspire crazier questions and bring the tests to answer them within reach.",
};

export default function Home() {
  return <HomePageTemplate />;
}
