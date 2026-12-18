/* Pastki menyu va sarlavha uchun bir uslubdagi ikonkalar.
   Faol emas: ingichka chiziqli (1.8). Faol: to'liq bo'yalgan, ichki detallari oq — bir qarashda qaysi bo'lim ochiqligi ko'rinadi. */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type P = { size?: number; color: string; on?: boolean };
const W = 1.8;

const Frame = ({ size = 24, children }: { size?: number; children: React.ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">{children}</Svg>
);

export const TabIcons = {
  // Yo'llar saytdagi img/icons/*.svg (window.NavIco) bilan bir xil
  home: ({ size, color, on }: P) => (
    <Frame size={size}>
      <Path d="M4 10.2 12 3.8l8 6.4V19a2 2 0 0 1-2 2h-3.5v-5.2a1.3 1.3 0 0 0-1.3-1.3h-2.4a1.3 1.3 0 0 0-1.3 1.3V21H6a2 2 0 0 1-2-2z"
        fill={on ? color : 'none'} stroke={color} strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  ),
  catalog: ({ size, color, on }: P) => (
    <Frame size={size}>
      <Rect x="3.6" y="3.6" width="7" height="7" rx="2.2" fill={on ? color : 'none'} stroke={color} strokeWidth={W} />
      <Rect x="13.4" y="3.6" width="7" height="7" rx="2.2" fill={on ? color : 'none'} stroke={color} strokeWidth={W} />
      <Rect x="3.6" y="13.4" width="7" height="7" rx="2.2" fill={on ? color : 'none'} stroke={color} strokeWidth={W} />
      <Circle cx="16.9" cy="16.9" r="3.6" fill={on ? color : 'none'} stroke={color} strokeWidth={W} />
    </Frame>
  ),
  orders: ({ size, color, on }: P) => (
    <Frame size={size}>
      <Path d="M12 2.9 20.3 7.4v9.2L12 21.1l-8.3-4.5V7.4z" fill={on ? color : 'none'} stroke={color} strokeWidth={W} strokeLinejoin="round" />
      <Path d="M4 7.6 12 12l8-4.4M12 12v8.8M8 5.2l8.1 4.5" stroke={on ? '#fff' : color} strokeWidth={on ? 1.5 : W} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  ),
  help: ({ size, color, on }: P) => (
    <Frame size={size}>
      <Path d="M12 3.6c4.7 0 8.4 3.3 8.4 7.5s-3.7 7.5-8.4 7.5c-.95 0-1.86-.13-2.7-.38L5 20.2l1-3.7C4.6 15.1 3.6 13.2 3.6 11.1c0-4.2 3.7-7.5 8.4-7.5z"
        fill={on ? color : 'none'} stroke={color} strokeWidth={W} strokeLinejoin="round" />
      <Path d="M9.9 9.4a2.15 2.15 0 0 1 4.2.6c0 1.45-2.1 1.7-2.1 3.1M12 15.6h.01" stroke={on ? '#fff' : color} strokeWidth={on ? 1.7 : W} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  ),
  cart: ({ size, color, on }: P) => (
    <Frame size={size}>
      <Path d="M5.4 8.2h13.2l-.95 11.05A1.9 1.9 0 0 1 15.76 21H8.24a1.9 1.9 0 0 1-1.89-1.75z" fill={on ? color : 'none'} stroke={color} strokeWidth={W} strokeLinejoin="round" />
      {on ? (
        <>
          <Path d="M9 8.2V7a3 3 0 0 1 6 0v1.2" stroke={color} strokeWidth={W} strokeLinecap="round" />
          <Path d="M9.2 12a2.8 2.8 0 0 0 5.6 0" stroke="#fff" strokeWidth={W} strokeLinecap="round" />
        </>
      ) : <Path d="M9 10.6V6.9a3 3 0 0 1 6 0v3.7" stroke={color} strokeWidth={W} strokeLinecap="round" />}
    </Frame>
  ),
  // Sarlavha (bosh sahifa): menyu va rasm bilan qidirish
  menu: ({ size, color }: P) => (
    <Frame size={size}>
      <Path d="M4 7h16M4 12h11M4 17h16" stroke={color} strokeWidth={W} strokeLinecap="round" />
    </Frame>
  ),
  camera: ({ size, color }: P) => (
    <Frame size={size}>
      <Path d="M8.4 5.6 9.5 3.9h5l1.1 1.7h2.6A2.3 2.3 0 0 1 20.5 7.9v9.7a2.3 2.3 0 0 1-2.3 2.3H5.8a2.3 2.3 0 0 1-2.3-2.3V7.9a2.3 2.3 0 0 1 2.3-2.3z"
        stroke={color} strokeWidth={W} strokeLinejoin="round" />
      <Circle cx="12" cy="12.7" r="3.5" stroke={color} strokeWidth={W} />
      <Circle cx="17.2" cy="9" r="0.9" fill={color} />
    </Frame>
  ),
};
