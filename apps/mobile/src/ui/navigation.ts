import { useMemo } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TodaySessionIds, ViewMode } from "@flashcards/types";
export type Route =
  | Exclude<ViewMode, { type: "edit-set" | "today-quiz" }>
  // A bundle quiz that follows its study step carries that step's day and cards.
  | (Extract<ViewMode, { type: "today-quiz" }> & { session?: TodaySessionIds })
  | (Extract<ViewMode, { type: "edit-set" }> & { appendCard?: boolean })
  | { type: "folder-study"; folderId: string; shuffle?: boolean }
  | { type: "study-folder"; folderId: string }
  | { type: "study-options"; setId: string }
  | { type: "search"; query?: string }
  | { type: "account" };
export interface Navigation {
  go(route: Route): void;
  back(): void;
}

/** Bottom tabs on the home screen. Their routes switch tabs instead of pushing a screen. */
export type HomeTab = "dashboard" | "library" | "account";
const tabRoutes = { dashboard: "dashboard", "all-folders": "library", account: "account" } as const;
type TabRoute = Extract<Route, { type: keyof typeof tabRoutes }>;
export type StackRoute = Exclude<Route, TabRoute>;
export type StackParams = {
  home: { tab?: HomeTab; at?: number } | undefined;
} & { [K in StackRoute["type"]]: Extract<StackRoute, { type: K }> };

export const tabFor = (route: Route): HomeTab | undefined =>
  route.type in tabRoutes ? tabRoutes[route.type as keyof typeof tabRoutes] : undefined;

/** Adapts the native stack to the small go/back interface the screens use. */
export function useNav(): Navigation {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  return useMemo(
    () => ({
      go: (route) => {
        const tab = tabFor(route);
        if (tab) navigation.popTo("home", { tab, at: Date.now() });
        else navigation.push(route.type as StackRoute["type"], route as never);
      },
      back: () => navigation.goBack(),
    }),
    [navigation],
  );
}
