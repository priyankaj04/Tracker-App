// Where the floating tab bar sits, worked out once so every screen agrees.
// `inset` is the height of the phone's own navigation bar at the bottom
// (useSafeAreaInsets().bottom): about 0 to 24 px with gestures, about 48 px with 3 buttons.

export const TAB_BAR = { height: 66, gap: 14 } as const;
/** The "timer running" bar that sits just above the tab bar. */
export const TIMER_BAR = { height: 48, gap: 8 } as const;

/** `timer` = a timer is running, so its bar takes room above the tab bar. */
export function tabBarLayout(inset: number, timer = false) {
  const barBottom = TAB_BAR.gap + inset;       // the bar's distance from the bottom edge
  const barTop = barBottom + TAB_BAR.height;   // its top edge
  const timerRoom = timer ? TIMER_BAR.height + TIMER_BAR.gap : 0;
  return {
    barBottom,
    barTop,
    timerBottom: barTop + TIMER_BAR.gap,       // where the timer bar sits (when there is one)
    floatBottom: barTop + 10 + timerRoom,      // a panel floating just above the bar (Plan's mover)
    contentBottom: barTop + 24 + timerRoom,    // empty space at the end of a scrolling tab screen
  };
}
