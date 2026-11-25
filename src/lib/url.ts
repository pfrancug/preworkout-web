/** Reads and removes a URL query parameter (e.g. set by the Apple sign-in redirect). */
export const takeQueryParam = (name: string): string | null => {
  const url = new URL(window.location.href);
  const value = url.searchParams.get(name);
  if (value !== null) {
    url.searchParams.delete(name);
    window.history.replaceState(window.history.state, '', url.toString());
  }

  return value;
};
