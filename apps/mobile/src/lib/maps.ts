import { Alert, Linking, Platform } from 'react-native';

/**
 * Open the native maps app at a building. Uses coordinates when known,
 * otherwise a text search with the building/campus name.
 */
export async function openInMaps(opts: { lat?: number | null; lng?: number | null; label: string; noCoordsMessage?: string }) {
  const label = encodeURIComponent(opts.label);
  let url: string;
  if (opts.lat != null && opts.lng != null) {
    url =
      Platform.OS === 'ios'
        ? `maps://?q=${label}&ll=${opts.lat},${opts.lng}`
        : `geo:${opts.lat},${opts.lng}?q=${opts.lat},${opts.lng}(${label})`;
  } else {
    if (opts.noCoordsMessage) Alert.alert(opts.noCoordsMessage);
    url = Platform.OS === 'ios' ? `maps://?q=${label}` : `geo:0,0?q=${label}`;
  }
  const fallback = `https://www.google.com/maps/search/?api=1&query=${opts.lat != null && opts.lng != null ? `${opts.lat},${opts.lng}` : label}`;
  try {
    if (await Linking.canOpenURL(url)) return Linking.openURL(url);
  } catch {
    /* use web fallback */
  }
  return Linking.openURL(fallback);
}
