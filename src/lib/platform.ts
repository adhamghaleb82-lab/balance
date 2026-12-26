/** True when running from the Home Screen icon. */
export const isStandalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIos = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * iOS keeps Safari's storage apart from the Home Screen app's. In a Safari tab,
 * anything saved here will not show up in the installed app.
 */
export const isIosBrowserTab = (): boolean => isIos() && !isStandalone();

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A light tick. Android vibrates; recent iPhones tick when a native switch flips. No-op elsewhere. */
export function haptic(): void {
  try {
    if (navigator.vibrate) {
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate(8);
      return;
    }
    if (!isIos()) return;
    const label = document.createElement('label');
    label.ariaHidden = 'true';
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.append(input);
    document.head.append(label);
    label.click();
    label.remove();
  } catch {
    /* feedback is a bonus, never a requirement */
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
