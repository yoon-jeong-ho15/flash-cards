import { useUI } from './theme';
import React from "react";
import { View } from "react-native";
import { Lucide, type LucideIconName } from "@react-native-vector-icons/lucide";


export const iconNames = {
  menu: "menu",
  search: "search",
  home: "house",
  layers: "layers",
  folder: "folder",
  plus: "plus",
  arrow: "arrow-right",
  back: "arrow-left",
  close: "x",
  check: "check",
  book: "book-open",
  target: "target",
  sparkles: "sparkles",
  pencil: "pencil",
  trash: "trash-2",
  rotate: "rotate-ccw",
  repeat: "repeat-2",
  thumb: "thumbs-up",
  user: "user-round",
  play: "play",
  shuffle: "shuffle",
  chevron: "chevron-right",
  more: "ellipsis",
  "chevron-down": "chevron-down",
  "arrow-up": "arrow-up",
  "arrow-down": "arrow-down",
  settings: "settings",
  grid: "layout-grid",
  list: "list",
  listChecks: "list-checks",
  listTodo: "list-todo",
  logout: "log-out",
  login: "log-in",
  sync: "refresh-cw",
  image: "image-plus",
  imageOff: "image-off",
  copy: "copy",
  insert: "list-plus",
  save: "save",
  edit: "square-pen",
  reset: "list-restart",
  zoomIn: "zoom-in",
  zoomOut: "zoom-out",
  restore: "history",
  archive: "archive",
  unarchive: "archive-restore",
  star: "star",
  heart: "heart",
  briefcase: "briefcase",
  graduation: "graduation-cap",
  languages: "languages",
  flask: "flask-conical",
  code: "code",
  globe: "globe",
  lightbulb: "lightbulb",
  music: "music",
  palette: "palette",
  camera: "camera",
  gamepad: "gamepad-2",
  dumbbell: "dumbbell",
  utensils: "utensils",
  plane: "plane",
  car: "car",
  calculator: "calculator",
  microscope: "microscope",
  atom: "atom",
  pentool: "pen-tool",
  newspaper: "newspaper",
  scale: "scale",
  landmark: "landmark",
  leaf: "leaf",
  sun: "sun",
  moon: "moon",
  coffee: "coffee",
  cart: "shopping-cart",
  stethoscope: "stethoscope",
  trophy: "trophy",
  rocket: "rocket",
  brain: "brain",
  clock: "clock",
  calendar: "calendar",
  map: "map",
  bookmark: "bookmark",
  flag: "flag",
  gift: "gift",
  pawprint: "paw-print",
  alert: "triangle-alert",
  info: "info",
  help: "circle-help",
} as const satisfies Record<string, LucideIconName>;
export type IconName = keyof typeof iconNames;

// Bundle and preload the same font used by Lucide's dynamic Expo renderer.
export const iconFonts = {
  Lucide: require("@react-native-vector-icons/lucide/fonts/Lucide.ttf"),
};

export function Icon({
  name,
  size = 20,
  color: colorProp,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useUI();
  const color = colorProp ?? colors.icon;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Lucide
        name={iconNames[name]}
        size={size}
        color={color}
        allowFontScaling={false}
        accessible={false}
        style={{
          lineHeight: size,
          includeFontPadding: false,
          textAlign: "center",
        }}
      />
    </View>
  );
}
