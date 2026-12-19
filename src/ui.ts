import type { Case, Analysis, Service } from "./contracts";
export interface ViewProps {
  projectKey?: string;
  c: Case;
  a: Analysis;
  select: (id: string) => void;
  selected: string;
  go: (page: string) => void;
  service: Service;
  live: Case;
  history?: Case[];
}
