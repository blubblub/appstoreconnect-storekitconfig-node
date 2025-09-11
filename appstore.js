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
function formatInAppPurchase(purchase, price) {
  const attributes = purchase.attributes || {};
  return {
    id: purchase.id,
    productId: attributes.productId || 'N/A',
    name: attributes.name || 'N/A',
    inAppPurchaseType: attributes.inAppPurchaseType || 'N/A',
    state: attributes.state || 'N/A',
    price: price ? `$${price}` : 'N/A'
  };
}

// Helper function to format subscription display
function formatSubscription(subscription, groupName, price) {
  const attributes = subscription.attributes || {};
  return {
    id: subscription.id,
    productId: attributes.productId || 'N/A',
    name: attributes.name || 'N/A',
    subscriptionPeriod: attributes.subscriptionPeriod || 'N/A',
    state: attributes.state || 'N/A',
    groupName: groupName || 'N/A',
    price: price ? `$${price}` : 'N/A'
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
  .description('List in-app purchases and subscriptions for a specific app with en-US prices')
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
      
      // Fetch in-app purchases
      console.log(`Fetching in-app purchases for app ${options.appId}...`);
      const purchases = await client.listInAppPurchases(options.appId);
      
      // Fetch subscription groups
      console.log(`Fetching subscription groups for app ${options.appId}...`);
      const subscriptionGroups = await client.listSubscriptionGroups(options.appId);
      
      // Fetch subscriptions for each group
      const allSubscriptions = [];
      for (const group of subscriptionGroups) {
        const groupName = group.attributes?.referenceName || 'Unknown Group';
        console.log(`Fetching subscriptions for group: ${groupName}...`);
        
        const subscriptions = await client.listSubscriptionsForGroup(group.id);
        for (const subscription of subscriptions) {
          allSubscriptions.push({ subscription, groupName });
        }
      }
      
      // Fetch prices for in-app purchases
      console.log('\nFetching prices for in-app purchases...');
      const purchasesWithPrices = [];
      for (const purchase of purchases) {
        let price = null;
        try {
          price = await client.getInAppPurchasePrice(purchase.id);
        } catch (error) {
          console.debug(`Could not fetch price for ${purchase.attributes?.name}: ${error.message}`);
        }
        purchasesWithPrices.push({ purchase, price });
      }
      
      // Fetch prices for subscriptions
      console.log('Fetching prices for subscriptions...');
      const subscriptionsWithPrices = [];
      for (const { subscription, groupName } of allSubscriptions) {
        let price = null;
        try {
          price = await client.getSubscriptionPrice(subscription.id);
        } catch (error) {
          console.debug(`Could not fetch price for ${subscription.attributes?.name}: ${error.message}`);
        }
        subscriptionsWithPrices.push({ subscription, groupName, price });
      }
      
      // Display results
      console.log('\n' + '='.repeat(80));
      console.log('IN-APP PURCHASES AND SUBSCRIPTIONS');
      console.log('='.repeat(80) + '\n');
      
      const totalCount = purchasesWithPrices.length + subscriptionsWithPrices.length;
      if (totalCount === 0) {
        console.log('No in-app purchases or subscriptions found for this app.');
        return;
      }

      console.log(`Found ${purchasesWithPrices.length} in-app purchase(s) and ${subscriptionsWithPrices.length} subscription(s)\n`);
      
      // Display in-app purchases
      if (purchasesWithPrices.length > 0) {
        console.log('📦 IN-APP PURCHASES');
        console.log('-'.repeat(80));
        
        for (const { purchase, price } of purchasesWithPrices) {
          const formatted = formatInAppPurchase(purchase, price);
          console.log(`\n💎 ${formatted.name}`);
          console.log(`   Product ID: ${formatted.productId}`);
          console.log(`   Type: ${formatted.inAppPurchaseType}`);
          console.log(`   State: ${formatted.state}`);
          console.log(`   Price (US): ${formatted.price}`);
        }
      }
      
      // Display subscriptions
      if (subscriptionsWithPrices.length > 0) {
        console.log('\n\n🔄 SUBSCRIPTIONS');
        console.log('-'.repeat(80));
        
        // Group subscriptions by subscription group
        const groupedSubscriptions = {};
        for (const { subscription, groupName, price } of subscriptionsWithPrices) {
          if (!groupedSubscriptions[groupName]) {
            groupedSubscriptions[groupName] = [];
          }
          groupedSubscriptions[groupName].push({ subscription, price });
        }
        
        for (const [groupName, subs] of Object.entries(groupedSubscriptions)) {
          console.log(`\n📁 Subscription Group: ${groupName}`);
          
          for (const { subscription, price } of subs) {
            const formatted = formatSubscription(subscription, groupName, price);
            console.log(`\n   🔄 ${formatted.name}`);
            console.log(`      Product ID: ${formatted.productId}`);
            console.log(`      Period: ${formatted.subscriptionPeriod}`);
            console.log(`      State: ${formatted.state}`);
            console.log(`      Price (US): ${formatted.price}`);
          }
        }
      }
      
      console.log('\n' + '='.repeat(80));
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
