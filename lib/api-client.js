import fetch from 'node-fetch';

const API_BASE_URL = 'https://api.appstoreconnect.apple.com';

export class AppStoreConnectClient {
  constructor(generateTokenFn, credentials) {
    this.generateTokenFn = generateTokenFn;
    this.credentials = credentials;
    this.token = null;
  }

  async getToken() {
    if (!this.token) {
      this.token = await this.generateTokenFn(this.credentials);
    }
    return this.token;
  }

  async makeRequest(path, options = {}) {
    const token = await this.getToken();
    
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...options.headers
      }
    });

    if (!response.ok) {
      const errorBody = await response.text();
      let errorMessage = `API request failed: ${response.status} ${response.statusText}`;
      
      try {
        const errorData = JSON.parse(errorBody);
        if (errorData.errors && errorData.errors.length > 0) {
          errorMessage = `API Error: ${errorData.errors[0].title || errorData.errors[0].detail}`;
        }
      } catch {
        // If JSON parsing fails, use the original error message
      }
      
      throw new Error(errorMessage);
    }

    return response.json();
  }

  async listApps() {
    const apps = [];
    let nextUrl = '/v1/apps?limit=200';
    
    while (nextUrl) {
      const response = await this.makeRequest(nextUrl);
      
      if (response.data) {
        apps.push(...response.data);
      }
      
      // Check for pagination
      nextUrl = response.links?.next ? response.links.next.replace(API_BASE_URL, '') : null;
    }
    
    return apps;
  }

  async listInAppPurchases(appId) {
    const purchases = [];
    let nextUrl = `/v1/apps/${appId}/inAppPurchasesV2?limit=200`;
    
    while (nextUrl) {
      const response = await this.makeRequest(nextUrl);
      
      if (response.data) {
        purchases.push(...response.data);
      }
      
      // Check for pagination
      nextUrl = response.links?.next ? response.links.next.replace(API_BASE_URL, '') : null;
    }
    
    return purchases;
  }

  async listSubscriptionGroups(appId) {
    const groups = [];
    let nextUrl = `/v1/apps/${appId}/subscriptionGroups?limit=200`;
    
    while (nextUrl) {
      const response = await this.makeRequest(nextUrl);
      
      if (response.data) {
        groups.push(...response.data);
      }
      
      // Check for pagination
      nextUrl = response.links?.next ? response.links.next.replace(API_BASE_URL, '') : null;
    }
    
    return groups;
  }

  async listSubscriptionsForGroup(groupId) {
    const subscriptions = [];
    let nextUrl = `/v1/subscriptionGroups/${groupId}/subscriptions?limit=200`;
    
    while (nextUrl) {
      const response = await this.makeRequest(nextUrl);
      
      if (response.data) {
        subscriptions.push(...response.data);
      }
      
      // Check for pagination
      nextUrl = response.links?.next ? response.links.next.replace(API_BASE_URL, '') : null;
    }
    
    return subscriptions;
  }

  async getSubscriptionPrice(subscriptionId) {
    try {
      // Fetch subscription price points for USA
      const response = await this.makeRequest(
        `/v1/subscriptions/${subscriptionId}/pricePoints?filter[territory]=USA&include=territory`
      );
      
      if (response.data && response.data.length > 0) {
        const pricePoint = response.data[0];
        if (pricePoint.attributes && pricePoint.attributes.customerPrice) {
          return pricePoint.attributes.customerPrice;
        }
      }
    } catch (error) {
      // If price points fail, try alternative approach
      console.debug(`Could not fetch price points for subscription ${subscriptionId}: ${error.message}`);
    }
    
    return null;
  }

  async getInAppPurchasePrice(inAppPurchaseId) {
    try {
      // Fetch manual prices with price points
      const response = await this.makeRequest(
        `/v1/inAppPurchasePriceSchedules/${inAppPurchaseId}/manualPrices?include=territory,inAppPurchasePricePoint&limit=200`
      );
      
      // Find the USA price
      if (response.data && response.included) {
        const usaPrice = response.data.find(price => {
          return price.relationships?.territory?.data?.id === 'USA';
        });
        
        if (usaPrice) {
          // Find the corresponding price point
          const pricePointId = usaPrice.relationships?.inAppPurchasePricePoint?.data?.id;
          if (pricePointId) {
            const pricePoint = response.included.find(
              item => item.type === 'inAppPurchasePricePoints' && item.id === pricePointId
            );
            
            if (pricePoint?.attributes?.customerPrice) {
              return pricePoint.attributes.customerPrice;
            }
          }
        }
      }
    } catch (error) {
      // If manual prices fail, the product might use automatic pricing
      try {
        const response = await this.makeRequest(
          `/v1/inAppPurchasePriceSchedules/${inAppPurchaseId}/automaticPrices?include=territory,inAppPurchasePricePoint&filter[territory]=USA&limit=200`
        );
        
        if (response.data && response.data.length > 0 && response.included) {
          const pricePointId = response.data[0].relationships?.inAppPurchasePricePoint?.data?.id;
          if (pricePointId) {
            const pricePoint = response.included.find(
              item => item.type === 'inAppPurchasePricePoints' && item.id === pricePointId
            );
            
            if (pricePoint?.attributes?.customerPrice) {
              return pricePoint.attributes.customerPrice;
            }
          }
        }
      } catch (autoError) {
        console.debug(`Could not fetch price for IAP ${inAppPurchaseId}: ${error.message}`);
      }
    }
    
    return null;
  }
}
