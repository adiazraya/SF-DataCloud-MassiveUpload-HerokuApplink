# Quick Reference Commands

## Initial Setup
```bash
# 1. Install AppLink plugin
heroku plugins:install @heroku-cli/plugin-applink

# 2. Create app
heroku create datacloud-sync-adr

# 3. Provision AppLink
heroku addons:create applink -a datacloud-sync-adr

# 4. Install dependencies
npm install

# 5. Deploy
git add .
git commit -m "Initial commit"
git push heroku main
```

## AppLink Commands
```bash
# Connect to Salesforce
heroku applink:connection:create --addon applink-xxxxx --org production

# List connections
heroku applink:connection:list --addon applink-xxxxx

# Publish to Salesforce
heroku applink:publish --addon applink-xxxxx --connection conn-yyyyy --openapi openapi.yaml

# View published apps
heroku applink:publish:list --addon applink-xxxxx
```

## Monitoring
```bash
# Tail logs
heroku logs --tail -a datacloud-sync-adr

# View metrics
heroku metrics -a datacloud-sync-adr

# Check dynos
heroku ps -a datacloud-sync-adr

# Restart app
heroku restart -a datacloud-sync-adr
```

## Testing
```bash
# Test locally
npm start

# Test endpoint
curl -X POST http://localhost:3000/api/load-opportunities \
  -H "Content-Type: application/json" \
  -d '{"stageName": "Test7", "batchSize": 10, "dryRun": true}'

# Test on Heroku
curl -X POST https://datacloud-sync-adr.herokuapp.com/api/load-opportunities \
  -H "Content-Type: application/json" \
  -d '{"stageName": "Test7", "batchSize": 10, "dryRun": true}'
```

## Salesforce Execution
```apex
// Execute Anonymous
MassiveUploadInvoker.startMassiveUpload('Test7');

// With custom batch size
MassiveUploadInvoker.startMassiveUpload('Test7', 1000);

// Dry run
MassiveUploadInvoker.startMassiveUpload('Test7', 500, true);

// Check status
Map<String, Object> status = MassiveUploadInvoker.getStatus();
System.debug(status);
```

## Troubleshooting
```bash
# View app info
heroku info -a datacloud-sync-adr

# Check add-ons
heroku addons -a datacloud-sync-adr

# View config vars
heroku config -a datacloud-sync-adr

# Open app in browser
heroku open -a datacloud-sync-adr

# Open Heroku dashboard
heroku addons:open applink -a datacloud-sync-adr
```

## Update Deployment
```bash
# After making code changes
git add .
git commit -m "Update: description"
git push heroku main

# View deployment logs
heroku logs --tail -a datacloud-sync-adr
```

