import { contract } from '@react95/core/contract';
import { tokens as dark } from '@react95/core/themes/tokens/modernDark';

export const night = {
  material: '#303436',
  materialText: '#edf0ed',
  materialTextInvert: '#ffffff',
  materialTextDisabled: '#a2abaa',
  materialTextDisabledShadow: '#191c1e',
  canvas: '#141819',
  canvasText: '#e5ecea',
  inputBackground: '#191d1f',
  inputBackgroundDisabled: '#262a2c',
  borderDarkest: '#090b0c',
  borderDark: '#16191a',
  borderLight: '#424749',
  borderLighter: '#505759',
  borderLightest: '#6f787a',
  headerBackground: '#086964',
  headerText: '#ffffff',
  headerNotActiveBackground: '#24282a',
  headerNotActiveText: '#b7c1c1',
  progress: '#08756e',
  anchor: '#81ded1',
  anchorVisited: '#c7b5ee',
};

// React95's predefined shadows embed the original palette as literal colours.
const c = contract.colors;
export const darkTokens = {
  ...dark,
  colors: night,
  shadows: {
    out: `inset 1px 1px ${c.borderLightest}, inset -1px -1px ${c.borderDark}, 1px 1px ${c.borderDarkest}`,
    in: `inset 1px 1px ${c.borderDark}, inset -1px -1px ${c.borderLightest}`,
    input: `inset 1px 1px ${c.borderDarkest}, inset -1px -1px ${c.borderLight}`,
  },
};
