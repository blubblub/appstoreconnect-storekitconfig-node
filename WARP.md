# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Common Development Commands

### Setup and Installation
```bash
# Install dependencies
npm install

# Link CLI globally for testing
npm link

# Unlink when done testing
npm unlink
```

### Running the CLI
```bash
# Run directly without linking
node appstore.js <command>

# After linking, run from anywhere
appstore <command>
```

### Available CLI Commands
```bash
# List all apps in App Store Connect account
appstore list-apps --api-key /path/to/AuthKey_XXX.p8 --issuer-id <issuer-id>

# List in-app purchases for a specific app
appstore list-inapp-purchases --app-id <app-id> --api-key /path/to/AuthKey_XXX.p8 --issuer-id <issuer-id>

# With environment variables (preferred method)
cp .env.example .env
# Edit .env with credentials, then:
appstore list-apps
appstore list-inapp-purchases --app-id <app-id>
```

### Testing
```bash
# Currently no tests implemented
npm test  # Will show "Error: no test specified"
```

## Architecture Overview

### Authentication System
The authentication is handled in `lib/auth.js` using JWT tokens:
- Generates ES256 signed JWT tokens valid for 20 minutes
- Automatically extracts Key ID from filename pattern `AuthKey_<KEYID>.p8` if not explicitly provided
- Requires three credentials:
  - **issuerId**: From App Store Connect (UUID format)
  - **keyId**: Either extracted from filename or provided explicitly
  - **privateKeyPath**: Path to the .p8 file containing the private key

### API Client Structure
The API client in `lib/api-client.js` follows these patterns:
- **Single token instance**: Token is generated once and reused until expiration
- **Automatic pagination**: Both `listApps()` and `listInAppPurchases()` handle pagination automatically, following `links.next` until all data is retrieved
- **Error handling**: Parses App Store Connect error responses to provide meaningful error messages
- **Base URL**: All requests go to `https://api.appstoreconnect.apple.com`

### CLI Command Structure
The main entry point `appstore.js` uses Commander.js for CLI parsing:
- Credentials can be provided via CLI arguments or environment variables
- Environment variables take lower precedence than CLI arguments
- File existence validation occurs before attempting API requests
- Formatted output with emojis for better readability

## Configuration Requirements

### App Store Connect API Setup
1. **Generate API Key**: 
   - Navigate to Users and Access → Keys → App Store Connect API
   - Create new key with appropriate permissions
   - Download the .p8 file (only downloadable once!)

2. **Required Credentials**:
   - **API Key File**: Must be in .p8 format (PKCS8 private key)
   - **Issuer ID**: UUID displayed at top of API Keys page
   - **Key ID**: 10-character alphanumeric ID (can be inferred from filename)

3. **Environment Variables**:
   ```env
   APPSTORE_API_KEY_PATH=/absolute/path/to/AuthKey_XXXXXXXXXX.p8
   APPSTORE_ISSUER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
   APPSTORE_KEY_ID=XXXXXXXXXX  # Optional if in filename
   ```

## Key Implementation Details

### Credential Resolution Order
1. CLI arguments (highest priority)
2. Environment variables from .env file
3. Key ID inference from filename pattern

### Pagination Handling
Both list commands handle pagination transparently:
- Requests up to 200 items per page
- Follows `response.links.next` automatically
- Accumulates all results before returning

### Error Message Enhancement
The CLI provides context-specific error messages:
- 404 errors suggest checking the app ID
- 401 errors indicate authentication issues
- 403 errors suggest permission problems

### Security Considerations
- Never commit .p8 files or .env files (both in .gitignore)
- Use absolute paths for API key files to avoid path resolution issues
- Token expiration set to 20 minutes (Apple's recommended maximum)

## Module Dependencies
This is an ES6 module project (`"type": "module"` in package.json):
- Uses native ES6 imports/exports
- Requires Node.js 16.0.0 or higher
- Key dependencies:
  - `commander`: CLI framework
  - `jsonwebtoken`: JWT token generation
  - `node-fetch`: HTTP client for API requests
  - `dotenv`: Environment variable management
