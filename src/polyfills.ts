// Compatibility polyfills for mobile WebViews, Safari, and older browsers
if (typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers !== 'function') {
  (Promise as unknown as { withResolvers: unknown }).withResolvers = function <T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

if (typeof (Map.prototype as unknown as { getOrInsert?: unknown }).getOrInsert !== 'function') {
  Object.defineProperty(Map.prototype, 'getOrInsert', {
    configurable: true,
    writable: true,
    value: function <K, V>(this: Map<K, V>, key: K, defaultValue: V): V {
      if (!this.has(key)) {
        this.set(key, defaultValue);
        return defaultValue;
      }
      return this.get(key) as V;
    },
  });
}

if (
  typeof (Map.prototype as unknown as { getOrInsertComputed?: unknown })
    .getOrInsertComputed !== 'function'
) {
  Object.defineProperty(Map.prototype, 'getOrInsertComputed', {
    configurable: true,
    writable: true,
    value: function <K, V>(
      this: Map<K, V>,
      key: K,
      callbackfn: (key: K) => V,
    ): V {
      if (!this.has(key)) {
        const value = callbackfn(key);
        this.set(key, value);
        return value;
      }
      return this.get(key) as V;
    },
  });
}

if (typeof (URL as unknown as { parse?: unknown }).parse !== 'function') {
  (URL as unknown as { parse: (url: string, base?: string) => URL | null }).parse = (
    url: string,
    base?: string,
  ): URL | null => {
    try {
      return base !== undefined ? new URL(url, base) : new URL(url);
    } catch {
      return null;
    }
  };
}
