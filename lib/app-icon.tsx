import { ImageResponse } from "next/og";

export function erikaIcon(size: { width: number; height: number }) {
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
      background: "linear-gradient(150deg, #262135 0%, #14101e 60%, #09090b 100%)",
      color: "#f6e7f1", fontWeight: 700, fontSize: size.width * 0.55,
    }}>E</div>,
    size,
  );
}
