import { browser } from './browser';

interface ConfigItems {
  customPorts: number[];
  customRules: [string, string][];
  requestTimeout: number;
  debugMode: boolean;
  // Submitting from CP Editor: 'auto' fills the form and clicks Submit, 'fill' only fills it
  submitMode: 'auto' | 'fill';
  // Preferred C++ standard (e.g. 17 or 20); 0 picks the newest the site offers
  submitCppStandard: number;
  submitPython: 'cpython' | 'pypy';
}

class Config {
  private readonly defaults: Partial<ConfigItems> = {
    customPorts: [],
    customRules: [],
    requestTimeout: 500,
    debugMode: false,
    submitMode: 'auto',
    submitCppStandard: 0,
    submitPython: 'cpython',
  };

  public async get<T extends keyof ConfigItems>(key: T): Promise<ConfigItems[T]> {
    const data = await browser.storage.local.get(key);
    return (data[key] || this.defaults[key]) as ConfigItems[T];
  }

  public set<T extends keyof ConfigItems>(key: T, value: ConfigItems[T]): Promise<void> {
    return browser.storage.local.set({ [key]: value });
  }
}

export const config = new Config();
