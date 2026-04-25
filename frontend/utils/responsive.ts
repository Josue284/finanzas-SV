import { Dimensions, PixelRatio, Platform } from 'react-native';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Base design width (iPhone SE/mid-range)
const BASE_WIDTH = 375;

// Scale factor — capped to avoid huge fonts on tablets
const rawScale = SCREEN_WIDTH / BASE_WIDTH;
const scale = Math.min(rawScale, 1.25); // never exceed 1.25x

// Normalize font sizes for different screen densities
export function normalize(size: number): number {
  const newSize = size * scale;
  return Math.round(PixelRatio.roundToNearestPixel(newSize));
}

// Responsive width percentage
export function wp(percentage: number): number {
  return (SCREEN_WIDTH * percentage) / 100;
}

// Responsive height percentage
export function hp(percentage: number): number {
  return (SCREEN_HEIGHT * percentage) / 100;
}

// Screen type detection
export const isTablet = SCREEN_WIDTH >= 768;
export const isSmallPhone = SCREEN_WIDTH < 360;
export const isLargePhone = SCREEN_WIDTH >= 414;

// Dynamic screen dimensions (use in components with useWindowDimensions for accuracy)
export const SCREEN = {
  width: SCREEN_WIDTH,
  height: SCREEN_HEIGHT,
};

// Responsive spacing
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  // Tablet adjustments
  horizontal: isTablet ? 48 : 24,
  card: isTablet ? 24 : 16,
};

// Responsive font sizes
export const fontSize = {
  xs: normalize(11),
  sm: normalize(13),
  md: normalize(15),
  lg: normalize(17),
  xl: normalize(20),
  xxl: normalize(24),
  display: normalize(32),
  hero: normalize(40),
};

// Card grid: how many columns on each device
export const gridColumns = isTablet ? 2 : 1;

// Max content width for tablets (center content)
export const maxContentWidth = isTablet ? 600 : SCREEN_WIDTH;

// Min touch target size (44px iOS, 48px Android)
export const touchTarget = Platform.OS === 'ios' ? 44 : 48;
