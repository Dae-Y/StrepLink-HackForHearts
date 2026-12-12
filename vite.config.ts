import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.aws/**', '**/data/**',
        '**/.staging/**', '**/strep-a-synthetic/**', '**/*.zip', '**/*.csv', '**/*.tsv', '**/gas_poct_hl7_messages.txt'],
    },
  },
})
