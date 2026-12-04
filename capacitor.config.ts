import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ir.gymlic.app",
  appName: "جیم‌لیک",
  webDir: "out",
  server: {
    hostname: "android.gymlic-panel.ir",
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
