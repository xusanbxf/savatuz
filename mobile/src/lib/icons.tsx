/* Saytdagi ikonlar (index.html → Icons) react-native-svg ga o'tkazilgan. */
import React from 'react';
import Svg, { Path, Circle, Rect, Text as SvgText } from 'react-native-svg';

export type IconProps = { size?: number; color?: string; strokeWidth?: number | string; style?: any };
const S = ({ size = 22, color = '#1B1C24', strokeWidth = 1.9, style, children }: IconProps & { children?: React.ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} color={color}
    strokeWidth={strokeWidth as any} strokeLinecap="round" strokeLinejoin="round" style={style}>
    {children}
  </Svg>
);
const F = ({ size = 22, color = '#1B1C24', style, children }: IconProps & { children?: React.ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} color={color} style={style}>{children}</Svg>
);

export const Icons = {
  camera: (p: IconProps) => <S {...p}><Path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><Circle cx="12" cy="13" r="3"/></S>,
  basket: (p: IconProps) => (
    <Svg width={p.size || 22} height={p.size || 22} viewBox="0 0 24 24" fill="none" style={p.style}>
      <Path d="M7.6 8.4 V6.8 A4.4 4.4 0 0 1 16.4 6.8 V8.4" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M4.6 7.8h14.8q.7 0 .62.82l-1.5 10.1a1.9 1.9 0 0 1-1.88 1.68H7.34a1.9 1.9 0 0 1-1.88-1.68L3.98 8.62Q3.9 7.8 4.6 7.8Z" fill="#fff" />
      <SvgText x="12" y="17.4" fontSize="9.5" fontWeight="900" fill="#8b2fd6" textAnchor="middle">S</SvgText>
    </Svg>
  ),
  cart: (p: IconProps) => <S {...p}><Circle cx="8" cy="21" r="1"/><Circle cx="19" cy="21" r="1"/><Path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></S>,
  plus: (p: IconProps) => <S {...p}><Path d="M12 5v14M5 12h14"/></S>,
  minus: (p: IconProps) => <S {...p}><Path d="M5 12h14"/></S>,
  arrow: (p: IconProps) => <S {...p}><Path d="M5 12h14M13 6l6 6-6 6"/></S>,
  back: (p: IconProps) => <S {...p}><Path d="M19 12H5M11 6l-6 6 6 6"/></S>,
  chevron: (p: IconProps) => <S {...p}><Path d="m6 9 6 6 6-6"/></S>,
  x: (p: IconProps) => <S {...p}><Path d="M6 6l12 12M18 6 6 18"/></S>,
  check: (p: IconProps) => <S {...p} strokeWidth={p.strokeWidth ?? 2.4}><Path d="M4 12.5 9 17.5 20 6.5"/></S>,
  factory: (p: IconProps) => <S {...p}><Path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><Path d="M17 18h1M12 18h1M7 18h1"/></S>,
  plane: (p: IconProps) => <S {...p}><Path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></S>,
  tag: (p: IconProps) => <S {...p}><Path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><Circle cx="7.5" cy="7.5" r="1.2" fill="currentColor"/></S>,
  truck: (p: IconProps) => <S {...p}><Path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><Path d="M15 18H9"/><Path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><Circle cx="17" cy="18" r="2"/><Circle cx="7" cy="18" r="2"/></S>,
  weight: (p: IconProps) => <S {...p}><Circle cx="12" cy="5" r="3"/><Path d="M6.5 8a2 2 0 0 0-1.9 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.93-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z"/></S>,
  shield: (p: IconProps) => <S {...p}><Path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><Path d="m9 12 2 2 4-4"/></S>,
  eye: (p: IconProps) => <S {...p}><Path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><Circle cx="12" cy="12" r="3"/></S>,
  star: (p: IconProps) => <F {...p}><Path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.2l1-5.8-4.3-4.1 5.9-.9L12 3Z"/></F>,
  globe: (p: IconProps) => <S {...p}><Circle cx="12" cy="12" r="10"/><Path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/></S>,
  flame: (p: IconProps) => <F {...p}><Path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></F>,
  user: (p: IconProps) => <S {...p}><Circle cx="12" cy="8" r="4.2"/><Path d="M19.5 21a7.5 7.5 0 0 0-15 0"/></S>,
  menu: (p: IconProps) => <S {...p}><Path d="M4 7h16M4 12h16M4 17h16"/></S>,
  lock: (p: IconProps) => <S {...p}><Rect width="18" height="11" x="3" y="11" rx="2"/><Path d="M7 11V7a5 5 0 0 1 10 0v4"/></S>,
  pin: (p: IconProps) => <S {...p}><Path d="M20 10c0 5-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 15 4 10a8 8 0 0 1 16 0"/><Circle cx="12" cy="10" r="3"/></S>,
  phone: (p: IconProps) => <S {...p}><Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></S>,
  card: (p: IconProps) => <S {...p}><Rect width="20" height="14" x="2" y="5" rx="2"/><Path d="M2 10h20"/></S>,
  spark: (p: IconProps) => <S {...p}><Path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/></S>,
  home: (p: IconProps) => <S {...p}><Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><Path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></S>,
  grid: (p: IconProps) => <S {...p}><Rect x="3" y="3" width="7" height="7" rx="1.5"/><Rect x="14" y="3" width="7" height="7" rx="1.5"/><Rect x="3" y="14" width="7" height="7" rx="1.5"/><Rect x="14" y="14" width="7" height="7" rx="1.5"/></S>,
  box: (p: IconProps) => <S {...p}><Path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><Path d="M12 22V12M3.3 7l7.7 4.73a2 2 0 0 0 2 0L20.7 7M7.5 4.27l9 5.15"/></S>,
  why_factory: (p: IconProps) => <S {...p}><Path d="M3.5 20.5V10.2l4.8 3V10.2l4.8 3V10.2l4.8 3V5a1.5 1.5 0 0 1 1.5-1.5h0A1.5 1.5 0 0 1 20.9 5v15.5z" fill="currentColor" fillOpacity=".22"/><Path d="M7 17.2h1.6M11.2 17.2h1.6M15.4 17.2h1.6M2 20.5h20"/></S>,
  why_tag: (p: IconProps) => <S {...p}><Path d="M3 4.6v6.1a2 2 0 0 0 .6 1.4l8.3 8.3a2 2 0 0 0 2.8 0l5.8-5.8a2 2 0 0 0 0-2.8L12.2 3.5a2 2 0 0 0-1.4-.6H4.6A1.6 1.6 0 0 0 3 4.6z" fill="currentColor" fillOpacity=".22"/><Circle cx="7.8" cy="7.8" r="1.6"/><Path d="m10.8 15.2 4.4-4.4"/></S>,
  why_truck: (p: IconProps) => <S {...p}><Path d="M2.5 6.6A1.6 1.6 0 0 1 4.1 5h9.3A1.6 1.6 0 0 1 15 6.6V17H2.5z" fill="currentColor" fillOpacity=".22"/><Path d="M15 9h3.5a1.5 1.5 0 0 1 1.2.6l1.9 2.6a1.5 1.5 0 0 1 .3.9V17h-1.6M15 17h-3.6M5 17H2.5"/><Circle cx="7.5" cy="17.5" r="2.1" fill="#fff"/><Circle cx="17.5" cy="17.5" r="2.1" fill="#fff"/></S>,
  why_cash: (p: IconProps) => <S {...p}><Rect width="19.5" height="12.5" x="2.25" y="5.75" rx="2.2" fill="currentColor" fillOpacity=".22"/><Circle cx="12" cy="12" r="2.6"/><Path d="M5.8 12h.01M18.2 12h.01"/></S>,
  cat_all: (p: IconProps) => <S {...p}><Rect width="7.5" height="7.5" x="3" y="3" rx="2.2" fill="currentColor" fillOpacity=".22"/><Rect width="7.5" height="7.5" x="13.5" y="3" rx="2.2"/><Rect width="7.5" height="7.5" x="3" y="13.5" rx="2.2"/><Rect width="7.5" height="7.5" x="13.5" y="13.5" rx="2.2" fill="currentColor" fillOpacity=".22"/></S>,
  cat_tech: (p: IconProps) => <S {...p}><Rect width="13" height="19" x="5.5" y="2.5" rx="3" fill="currentColor" fillOpacity=".22"/><Path d="M10.5 5.5h3M11.2 18.5h1.6"/></S>,
  cat_fashion: (p: IconProps) => <S {...p}><Path d="M15.5 3.2 19.9 5a1.6 1.6 0 0 1 .95 1.8l-.6 3a1 1 0 0 1-1 .8H17.5v9.2a1.7 1.7 0 0 1-1.7 1.7H8.2a1.7 1.7 0 0 1-1.7-1.7v-9.2H4.8a1 1 0 0 1-1-.8l-.6-3A1.6 1.6 0 0 1 4.1 5l4.4-1.8a3.6 3.6 0 0 0 7 0z" fill="currentColor" fillOpacity=".22"/></S>,
  cat_shoes: (p: IconProps) => <S {...p}><Path d="M2.5 17V12.6c0-.5.4-.9.9-.9h1.4a3 3 0 0 0 2.6-1.6l1.3-2.6c.3-.5.9-.7 1.4-.4l1.4.9a1.6 1.6 0 0 0 1.8-.1l.3-.2c.5-.3 1.1-.2 1.4.2l2.3 3a5 5 0 0 0 3 1.8l1.3.2c1.1.2 1.9 1.1 1.9 2.2V17a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1z" fill="currentColor" fillOpacity=".22"/><Path d="M2.5 15.5h19M9.8 10.4l1.1-.9M12 12l1.1-.9"/></S>,
  cat_home: (p: IconProps) => <S {...p}><Path d="M4.5 10.5V7a2.5 2.5 0 0 1 2.5-2.5h10A2.5 2.5 0 0 1 19.5 7v3.5" fill="currentColor" fillOpacity=".22"/><Path d="M2.5 12.6a2 2 0 0 1 4 0v1.4h11v-1.4a2 2 0 0 1 4 0V17a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 17z"/><Path d="M5 18.5V20M19 18.5V20"/></S>,
  chat: (p: IconProps) => <S {...p}><Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></S>,
  mail: (p: IconProps) => <S {...p}><Rect width="20" height="16" x="2" y="4" rx="2"/><Path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></S>,
  wave: (p: IconProps) => <S {...p}><Path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><Path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></S>,
  arrowsort: (p: IconProps) => <S {...p}><Path d="m3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16"/></S>,
  help: (p: IconProps) => <S {...p}><Circle cx="12" cy="12" r="10"/><Path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/></S>,
  alert: (p: IconProps) => <S {...p}><Circle cx="12" cy="12" r="10"/><Path d="M12 8v4M12 16h.01"/></S>,
};
export type IconName = keyof typeof Icons;
