#!/usr/bin/env node

import { Command } from 'commander';
import dotenv from 'dotenv';
import { generateToken } from './lib/auth.js';
import { AppStoreConnectClient } from './lib/api-client.js';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

// Load environment variables from .env file
dotenv.config();

const program = new Command();

program
  .name('appstore')
  .description('CLI to interact with App Store Connect API')
  .version('1.0.0');

// Helper function to expand tilde in paths
function expandTilde(filepath) {
  if (!filepath) return filepath;
  if (filepath.startsWith('~/')) {
    return path.join(os.homedir(), filepath.slice(2));
  }
  return filepath;
}

// Helper function to get credentials from either CLI args or environment variables
function getCredentials(options) {
  let apiKeyPath = options.apiKey || process.env.APPSTORE_API_KEY_PATH;
  const issuerId = options.issuerId || process.env.APPSTORE_ISSUER_ID;
  const keyId = options.keyId || process.env.APPSTORE_KEY_ID;

  if (!apiKeyPath) {
    throw new Error('API key path is required. Provide via --api-key or APPSTORE_API_KEY_PATH environment variable');
  }
  if (!issuerId) {
    throw new Error('Issuer ID is required. Provide via --issuer-id or APPSTORE_ISSUER_ID environment variable');
  }

  // Expand tilde in path
  apiKeyPath = expandTilde(apiKeyPath);

  return { privateKeyPath: apiKeyPath, issuerId, keyId };
}

// Helper function to format app display
function formatApp(app) {
  const attributes = app.attributes || {};
  return {
    id: app.id,
    name: attributes.name || 'N/A',
    bundleId: attributes.bundleId || 'N/A',
    sku: attributes.sku || 'N/A',
    platform: attributes.platform || 'N/A'
  };
}

// Helper function to format in-app purchase display
function formatInAppPurchase(purchase) {
  const attributes = purchase.attributes || {};
  return {
    id: purchase.id,
    productId: attributes.productId || 'N/A',
    name: attributes.name || 'N/A',
    inAppPurchaseType: attributes.inAppPurchaseType || 'N/A',
    state: attributes.state || 'N/A'
  };
}

// list-apps command
program
  .command('list-apps')
  .description('List all apps in your App Store Connect account')
  .option('--api-key <path>', 'Path to the .p8 API key file')
  .option('--issuer-id <id>', 'Your App Store Connect Issuer ID')
  .option('--key-id <id>', 'Your API Key ID (optional if in filename)')
  .action(async (options) => {
    try {
      const credentials = getCredentials(options);
      
      // Check if API key file exists
      try {
        await fs.access(credentials.privateKeyPath);
      } catch {
        throw new Error(`API key file not found: ${credentials.privateKeyPath}`);
      }

      console.log('Authenticating with App Store Connect...');
      const client = new AppStoreConnectClient(generateToken, credentials);
      
      console.log('Fetching apps...\n');
      const apps = await client.listApps();
      
      if (apps.length === 0) {
        console.log('No apps found in your account.');
        return;
      }

      console.log(`Found ${apps.length} app(s):\n`);
      
      for (const app of apps) {
        const formatted = formatApp(app);
        console.log(`📱 ${formatted.name}`);
        console.log(`   ID: ${formatted.id}`);
        console.log(`   Bundle ID: ${formatted.bundleId}`);
        console.log(`   SKU: ${formatted.sku}`);
        console.log(`   Platform: ${formatted.platform}`);
        console.log('');
      }
    } catch (error) {
      console.error('Error:', error.message);
      process.exit(1);
    }
  });

// list-inapp-purchases command
program
  .command('list-inapp-purchases')
  .description('List in-app purchases for a specific app')
  .option('--app-id <id>', 'The App Store Connect app ID')
  .option('--api-key <path>', 'Path to the .p8 API key file')
  .option('--issuer-id <id>', 'Your App Store Connect Issuer ID')
  .option('--key-id <id>', 'Your API Key ID (optional if in filename)')
  .action(async (options) => {
    try {
      if (!options.appId) {
        throw new Error('App ID is required. Provide via --app-id');
      }

      const credentials = getCredentials(options);
      
      // Check if API key file exists
      try {
        await fs.access(credentials.privateKeyPath);
      } catch {
        throw new Error(`API key file not found: ${credentials.privateKeyPath}`);
      }

      console.log('Authenticating with App Store Connect...');
      const client = new AppStoreConnectClient(generateToken, credentials);
      
      console.log(`Fetching in-app purchases for app ${options.appId}...\n`);
      const purchases = await client.listInAppPurchases(options.appId);
      
      if (purchases.length === 0) {
        console.log('No in-app purchases found for this app.');
        return;
      }

      console.log(`Found ${purchases.length} in-app purchase(s):\n`);
      
      for (const purchase of purchases) {
        const formatted = formatInAppPurchase(purchase);
        console.log(`💎 ${formatted.name}`);
        console.log(`   ID: ${formatted.id}`);
        console.log(`   Product ID: ${formatted.productId}`);
        console.log(`   Type: ${formatted.inAppPurchaseType}`);
        console.log(`   State: ${formatted.state}`);
        console.log('');
      }
    } catch (error) {
      console.error('Error:', error.message);
      
      // Provide more helpful error messages for common issues
      if (error.message.includes('404')) {
        console.error('\nThe specified app ID was not found. Please check the app ID and try again.');
      } else if (error.message.includes('401')) {
        console.error('\nAuthentication failed. Please check your API credentials.');
      } else if (error.message.includes('403')) {
        console.error('\nAccess denied. Please ensure your API key has the necessary permissions.');
      }
      
      process.exit(1);
    }
  });

// Handle no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}

program.parse(process.argv);
