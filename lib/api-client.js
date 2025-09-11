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
}
