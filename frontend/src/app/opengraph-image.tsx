import { ImageResponse } from "next/og";

// The preview card shown when the site is shared on social apps and chats.
export const alt = "OpenField: Spot it. Report it. See it fixed.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PINS = [
  { x: 820, y: 150, color: "#f59e0b" },
  { x: 990, y: 260, color: "#0ea5e9" },
  { x: 880, y: 400, color: "#10b981" },
  { x: 1060, y: 470, color: "#10b981" },
  { x: 740, y: 330, color: "#f59e0b" },
];

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(135deg, #ecfdf5 0%, #ffffff 55%, #f0fdfa 100%)", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 80px", width: 660 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ width: 64, height: 64, borderRadius: 18, background: "linear-gradient(135deg, #10b981, #2dd4bf)", display: "flex" }} />
            <div style={{ fontSize: 40, fontWeight: 800, color: "#0f172a", display: "flex" }}>
              Open<span style={{ color: "#047857" }}>Field</span>
            </div>
          </div>
          <div style={{ marginTop: 40, fontSize: 76, fontWeight: 800, lineHeight: 1.05, color: "#0f172a", display: "flex", flexDirection: "column" }}>
            <span>Spot it.</span>
            <span>Report it.</span>
            <span style={{ color: "#047857" }}>See it fixed.</span>
          </div>
          <div style={{ marginTop: 28, fontSize: 28, color: "#475569" }}>Report local issues, rally neighbours, coordinate the fix.</div>
        </div>
        <div style={{ position: "relative", display: "flex", flex: 1 }}>
          <div style={{ position: "absolute", left: 40, top: 70, width: 470, height: 490, borderRadius: 48, background: "#d1fae5", display: "flex" }} />
          <div style={{ position: "absolute", left: 40, top: 300, width: 470, height: 26, background: "#ffffff", display: "flex" }} />
          <div style={{ position: "absolute", left: 230, top: 70, width: 26, height: 490, background: "#ffffff", display: "flex" }} />
          {PINS.map((pin) => (
            <div
              key={`${pin.x}-${pin.y}`}
              style={{ position: "absolute", left: pin.x - 660 - 22, top: pin.y - 22, width: 44, height: 44, borderRadius: 22, background: pin.color, border: "8px solid white", display: "flex" }}
            />
          ))}
        </div>
      </div>
    ),
    size
  );
}
