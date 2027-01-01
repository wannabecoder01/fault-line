import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#141413",
        }}
      >
        <svg
          width="102"
          height="102"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#f7f7f4"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 13h6l2.5-5 2.5 8 2-3H21" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
