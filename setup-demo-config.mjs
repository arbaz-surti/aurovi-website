#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read .env.local
const envPath = path.join(__dirname, '.env.local');
if (!fs.existsSync(envPath)) {
  console.error('❌ .env.local not found. Copy .env.example to .env.local and add your Vapi key.');
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, 'utf-8');
const config = {};

envContent.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed && !trimmed.startsWith('#')) {
    const [key, value] = trimmed.split('=');
    config[key.trim()] = value.trim();
  }
});

if (!config.VAPI_PUBLIC_KEY) {
  console.error('❌ VAPI_PUBLIC_KEY not set in .env.local');
  process.exit(1);
}

// Generate config.js
const configJs = `window.VAPI_CONFIG = ${JSON.stringify({
  VAPI_PUBLIC_KEY: config.VAPI_PUBLIC_KEY,
  VAPI_ASSISTANT_ID: config.VAPI_ASSISTANT_ID || '433bfa17-f4cc-45e6-acda-ab97a1580e9e',
})};`;

const configPath = path.join(__dirname, 'stitch/demo-line/config.js');
fs.writeFileSync(configPath, configJs);

console.log('✓ config.js generated from .env.local');
console.log('  Add this to index.html before demo.js:');
console.log('  <script src="config.js"></script>');
