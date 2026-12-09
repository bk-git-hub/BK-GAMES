import { Barlow_Condensed } from "next/font/google";

// BK Slalom's broadcast type: Barlow Condensed for the timing board, the
// signs on the course, and the callouts, served with the app (no CDN) so the
// race reads the same offline. Pass slalomDisplayFontStack to the renderer
// as fontFamily; the HTML around the canvas can use --slalom-display. Korean
// text uses the device's own fonts.
export const slalomDisplayFont = Barlow_Condensed({
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--slalom-display",
  display: "swap",
});

export const slalomDisplayFontStack = `${slalomDisplayFont.style.fontFamily}, "Arial Narrow", sans-serif`;

export const slalomUiFontStack =
  '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
