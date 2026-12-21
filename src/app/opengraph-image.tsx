import { ImageResponse } from "next/og";

export const alt = "Twiggy Genie: tell it what you feel like eating; it shows the bill and orders when you say yes.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Link preview card: the brand line on kokum, beside a stamped bill. Uses the default font (no network fetch at build). */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#5c1539", padding: 72, gap: 56, alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, color: "#fff" }}>
          <div style={{ fontSize: 34, color: "#e8a90c", fontWeight: 700 }}>Twiggy Genie</div>
          <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1.0, marginTop: 28 }}>Bolo, kya khaoge?</div>
          <div style={{ fontSize: 30, lineHeight: 1.35, marginTop: 28, color: "rgba(255,255,255,0.8)" }}>
            Order food in plain words, here or from any AI assistant. It shows the bill and orders only when you say yes.
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 380, background: "#fff", padding: 36, borderRadius: 6 }}>
          <div style={{ fontSize: 22, color: "#5d5663" }}>Order preview</div>
          <div style={{ fontSize: 34, color: "#7a1f4c", fontWeight: 700, marginTop: 4 }}>Sweet Corner 85</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, marginTop: 28, color: "#1f1a24" }}>
            <span>Mysore Masala Dosa</span>
            <span style={{ fontWeight: 700 }}>₹272</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, fontWeight: 800, marginTop: 24, paddingTop: 16, borderTop: "3px dashed #1f1a24", color: "#1f1a24" }}>
            <span>Total</span>
            <span>₹272</span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              alignSelf: "flex-end",
              marginTop: 28,
              padding: "8px 16px",
              border: "3px solid #2e7d5b",
              borderRadius: 8,
              color: "#2e7d5b",
              transform: "rotate(-9deg)",
            }}
          >
            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: 2 }}>CHECKED FOR YOU</span>
            <span style={{ fontSize: 22, fontWeight: 800 }}>Vegetarian</span>
            <span style={{ fontSize: 22, fontWeight: 800 }}>No peanut</span>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
