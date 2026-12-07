import { Barlow_Condensed } from "next/font/google";

// BK BMX's broadcast type: Barlow Condensed for numbers and callouts, served
// with the app so the race reads the same offline. Korean text uses the
// device's own fonts.
export const bmxDisplayFont = Barlow_Condensed({
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--bmx-display",
  display: "swap",
});

export const bmxDisplayFontStack = `${bmxDisplayFont.style.fontFamily}, "Arial Narrow", sans-serif`;

export const bmxUiFontStack =
  '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
