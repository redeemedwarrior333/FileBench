import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor wraps the built web app (dist/) in a native Android WebView.
const config: CapacitorConfig = {
  appId: 'com.redeemedwarrior.filebench',
  appName: 'FileBench',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
  },
};

export default config;
