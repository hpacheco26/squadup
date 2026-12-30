import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

/** Header colours (--c-surface in index.css), so the phone's status bar blends into the app header. */
export const HEADER_COLOR = { light: '#ffffff', dark: '#152c3a' };

/** Switches the page, the browser bar and the phone's status bar to light or dark. */
export function applyTheme(darkMode) {
    const color = darkMode ? HEADER_COLOR.dark : HEADER_COLOR.light;
    document.documentElement.classList.toggle('dark', darkMode);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    if (Capacitor.isNativePlatform()) {
        // Style.Dark means light text for dark backgrounds.
        StatusBar.setStyle({ style: darkMode ? Style.Dark : Style.Light }).catch(() => {});
        StatusBar.setBackgroundColor({ color }).catch(() => {});
    }
}
