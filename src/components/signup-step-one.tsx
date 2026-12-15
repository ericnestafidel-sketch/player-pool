import { SamplePlayerCard } from "@/components/sample-player-card";

/** Parent step 1. A sample Player # and the free, no-card promise. */
export function SignupStepOne() {
  return (
    <div className="signup-step">
      <p className="step-banner">Step 1 of 2 · Free · No card</p>
      <SamplePlayerCard />
    </div>
  );
}
