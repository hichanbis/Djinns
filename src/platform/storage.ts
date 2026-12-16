export interface PlatformStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

class WebStorage implements PlatformStorage {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }
}

export const platformStorage: PlatformStorage = new WebStorage();
