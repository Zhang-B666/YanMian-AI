"use client";
import { createContext, useContext } from "react";
import type { Session, State, Report } from "./lib";
export type Example = {
  catalog: {
    schools: import("./Schools").School[];
    sources: Record<string, string>;
  };
  practice: import("./Practice").Exercise[];
  session: Session;
  states: State[];
  report: Report;
  retry: { answer: string; passed: boolean; coach_feedback: string };
};
export const ExampleContext = createContext<
  (Example & { step: string; index: number; go: (step: string) => void }) | null
>(null);
export const useExample = () => useContext(ExampleContext);
