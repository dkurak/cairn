/**
 * On phones the page scrolls inside `.shell-body`, not the window, so the bottom tabs can't drift (iOS home-screen
 * apps move fixed bars when the whole page scrolls or after the keyboard closes). On a laptop the window scrolls.
 */
const scroller = () => document.querySelector<HTMLElement>(".shell-body");
export const pageScrollTop = () => Math.max(window.scrollY, scroller()?.scrollTop ?? 0);
export const scrollPageTop = () => { window.scrollTo(0, 0); scroller()?.scrollTo(0, 0); };
