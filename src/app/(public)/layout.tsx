import { ClarityGate } from "@/components/clarity-gate";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ClarityGate />
      {children}
    </>
  );
}
