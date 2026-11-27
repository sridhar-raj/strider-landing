import StriderLanding from "@/strider-landing/Section";

// The landing page scrolls inside its own frame, so the frame is exactly one screen tall.
export default function Home() {
  return (
    <main className="h-dvh w-full overflow-hidden" style={{ background: "#F2F1ED" }}>
      <StriderLanding />
    </main>
  );
}
