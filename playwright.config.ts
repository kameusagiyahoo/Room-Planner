import {defineConfig,devices} from '@playwright/test';

export default defineConfig({
  testDir:'./e2e',
  testMatch:'**/*.pw.ts',
  timeout:35_000,
  expect:{timeout:8_000},
  fullyParallel:false,
  retries:process.env.CI?1:0,
  workers:process.env.CI?2:undefined,
  reporter:process.env.CI?[['github'],['html',{open:'never'}]]:[['list']],
  use:{
    baseURL:'http://127.0.0.1:4173/Room-Planner/',
    trace:'retain-on-failure',
    screenshot:'only-on-failure'
  },
  projects:[
    {name:'mobile-chromium',use:{...devices['Pixel 7'],browserName:'chromium'}},
    {name:'iphone-webkit',use:{...devices['iPhone 13'],browserName:'webkit'}}
  ],
  webServer:{
    command:'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url:'http://127.0.0.1:4173/Room-Planner/',
    reuseExistingServer:!process.env.CI,
    timeout:40_000
  },
  outputDir:'test-results'
});
