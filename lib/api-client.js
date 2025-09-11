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
      // Fetch the actual configured price for USA territory
      const response = await this.makeRequest(
        `/v1/subscriptions/${subscriptionId}/prices?filter[territory]=USA&include=territory,subscriptionPricePoint&limit=1`
      );
      
      // The actual price is in the included subscriptionPricePoint
      if (response.data && response.data.length > 0 && response.included) {
        const priceData = response.data[0];
        const pricePointId = priceData.relationships?.subscriptionPricePoint?.data?.id;
        
        if (pricePointId) {
          const pricePoint = response.included.find(
            item => item.type === 'subscriptionPricePoints' && item.id === pricePointId
          );
          
          if (pricePoint?.attributes?.customerPrice) {
            return pricePoint.attributes.customerPrice;
          }
        }
      }
    } catch (error) {
      // If the prices endpoint fails, try the legacy approach as fallback
      try {
        const response = await this.makeRequest(
          `/v1/subscriptions/${subscriptionId}/pricePoints?filter[territory]=USA&include=territory&limit=200`
        );
        
        // Look for the highest price point (usually the actual price, not promotional)
        if (response.data && response.data.length > 0) {
          // Sort by price and get the highest one (actual price, not promo price)
          const sortedPrices = response.data
            .filter(p => p.attributes?.customerPrice)
            .sort((a, b) => parseFloat(b.attributes.customerPrice) - parseFloat(a.attributes.customerPrice));
          
          if (sortedPrices.length > 0) {
            return sortedPrices[0].attributes.customerPrice;
          }
        }
      } catch (fallbackError) {
        console.debug(`Could not fetch price for subscription ${subscriptionId}: ${error.message}`);
      }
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
