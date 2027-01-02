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
          background: "linear-gradient(155deg, #1c1c1e 0%, #050506 100%)",
        }}
      >
        <svg
          width="108"
          height="108"
          viewBox="0 0 24 24"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M2.5 13h5l2.5-6 3 10.5 2.5-5.5 2 1h4"
            stroke="#FFFFFF"
            strokeWidth="2.4"
          />
          <circle cx="13" cy="17.5" r="1.45" fill="#FF0033" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
