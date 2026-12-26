import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** The device's "reduce motion" setting. True until it is known, so nothing moves by mistake. */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  return reduceMotion;
}
