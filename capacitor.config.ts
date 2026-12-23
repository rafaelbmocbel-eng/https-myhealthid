import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.myhealthid.app',
  appName: 'myhealthid',
  webDir: 'dist',
  // Mesmo azul da tela de abertura: evita o clarão branco antes do site carregar.
  backgroundColor: '#0b1f33',
  server: {
    // Carrega sempre do site ao vivo — atualizações chegam ao app sem rebuild
    url: 'https://www.myhealthid.com.br',
    cleartext: false,
  },
};

export default config;
