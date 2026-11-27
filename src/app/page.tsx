import StriderLanding from "@/strider-landing/Section";

// The landing page scrolls inside its own frame, so the frame is exactly one screen tall.
export default function Home() {
  return (
    <main style={{ width: "100%", height: "100dvh", overflow: "hidden", background: "#F2F1ED" }}>
      <StriderLanding />
    </main>
  );
}
