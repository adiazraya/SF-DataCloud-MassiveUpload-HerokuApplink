# Step-by-Step Setup Guide

## 📋 **Prerequisites Checklist**

- [x] Heroku CLI installed
- [x] Heroku account logged in
- [ ] Heroku AppLink plugin installed
- [ ] Salesforce org with API access
- [ ] Node.js 18+ installed

---

## 🚀 **Setup Steps**

### **Step 1: Install Heroku AppLink Plugin**

```bash
heroku plugins:install @heroku-cli/plugin-applink
```

Expected output:
```
Installing plugin @heroku-cli/plugin-applink... installed v1.x.x
```

Verify installation:
```bash
heroku applink --help
```

---

### **Step 2: Check Node.js Version**

```bash
node --version
```

Should be v18 or higher. If not, install from: https://nodejs.org/

---

### **Step 3: Create Heroku App**

```bash
# Create app (Heroku will assign a unique name)
heroku create

# OR create with specific name
heroku create datacloud-sync-[YOUR-INITIALS]
```

Expected output:
```
Creating app... done, ⬢ datacloud-sync-adr
https://datacloud-sync-adr.herokuapp.com/ | https://git.heroku.com/datacloud-sync-adr.git
```

**Note your app name!** You'll need it for all subsequent commands.

---

### **Step 4: Provision Heroku AppLink Add-on**

```bash
# Replace YOUR-APP-NAME with your app name from Step 3
heroku addons:create applink -a YOUR-APP-NAME
```

Expected output:
```
Creating applink on ⬢ YOUR-APP-NAME... free
Created applink-xxxxx as APPLINK_ADDON_ID
Use heroku addons:docs applink to view documentation
```

**Save the add-on ID** (applink-xxxxx)

Check add-on status:
```bash
heroku addons:info applink -a YOUR-APP-NAME
```

---

### **Step 5: Install Dependencies Locally**

```bash
cd /Users/alberto.diazraya/Documents/Projects/caixa/DataCloudAppLink
npm install
```

This installs all required packages including the AppLink SDK.

---

### **Step 6: Set Node.js Version in Heroku**

Already configured in `package.json`. Heroku will use Node.js 20.x automatically.

---

### **Step 7: Deploy to Heroku**

```bash
# Add all files to git
git add .
git commit -m "Initial commit: Heroku AppLink Data Cloud Sync"

# Add Heroku remote (if not already added from 'heroku create')
heroku git:remote -a YOUR-APP-NAME

# Push to Heroku (this deploys the app)
git push heroku main
```

Expected output:
```
remote: -----> Building dependencies
remote: -----> Build succeeded!
remote: -----> Launching...
remote:        https://YOUR-APP-NAME.herokuapp.com/ deployed to Heroku
```

Check app is running:
```bash
heroku logs --tail -a YOUR-APP-NAME
```

You should see:
```
Server running on port 12345
AppLink service mesh initialized
```

---

### **Step 8: Connect to Salesforce Org**

```bash
# This will open a browser window for Salesforce login
heroku applink:connection:create \
  --addon applink-xxxxx \
  --org production

# OR for sandbox:
heroku applink:connection:create \
  --addon applink-xxxxx \
  --org sandbox
```

Steps in browser:
1. Log into your Salesforce org
2. Grant permissions to Heroku AppLink
3. Return to terminal

Expected output:
```
Connection created successfully
Connection ID: conn-yyyyy
Org: your-org-name
Status: active
```

**Save the connection ID** (conn-yyyyy)

List connections:
```bash
heroku applink:connection:list --addon applink-xxxxx
```

---

### **Step 9: Publish App to Salesforce**

```bash
heroku applink:publish \
  --addon applink-xxxxx \
  --connection conn-yyyyy \
  --openapi openapi.yaml
```

Expected output:
```
Publishing app to Salesforce...
External Service created: DataCloudSync
Actions registered:
  - loadOpportunities
  - getStatus
Published successfully!
```

Verify in Salesforce:
1. Go to Setup → Named Credentials
2. Look for "DataCloudSync_xxx"
3. Go to Setup → External Services
4. You should see "DataCloudSync"

---

### **Step 10: Test the Endpoint (Optional)**

Test locally first:
```bash
# In one terminal, start local server
npm start

# In another terminal, test endpoint
curl -X POST http://localhost:3000/api/load-opportunities \
  -H "Content-Type: application/json" \
  -d '{"stageName": "Test", "batchSize": 10}'
```

Test on Heroku:
```bash
curl -X POST https://YOUR-APP-NAME.herokuapp.com/api/load-opportunities \
  -H "Content-Type: application/json" \
  -d '{"stageName": "Test", "batchSize": 10}'
```

---

### **Step 11: Deploy Apex Invoker to Salesforce**

1. Open Salesforce org
2. Go to Developer Console
3. File → New → Apex Class
4. Name: `MassiveUploadInvoker`
5. Copy code from `salesforce/MassiveUploadInvoker.cls`
6. Save

---

### **Step 12: Invoke from Salesforce**

Execute Anonymous Apex:
```apex
MassiveUploadInvoker.startMassiveUpload('Test7');
```

Check Heroku logs:
```bash
heroku logs --tail -a YOUR-APP-NAME
```

You should see processing logs.

---

## 🔍 **Troubleshooting**

### AppLink Plugin Installation Fails
```bash
# Try updating Heroku CLI first
heroku update
heroku plugins:install @heroku-cli/plugin-applink
```

### Connection Creation Fails
- Check your IP is allowed in Salesforce (Setup → Network Access)
- Verify your Salesforce edition has API access

### Publish Fails
```bash
# Check openapi.yaml syntax
cat openapi.yaml

# Verify connection is active
heroku applink:connection:list --addon applink-xxxxx
```

### App Crashes
```bash
# View logs
heroku logs --tail -a YOUR-APP-NAME

# Restart app
heroku restart -a YOUR-APP-NAME

# Check dyno status
heroku ps -a YOUR-APP-NAME
```

---

## 📊 **Monitoring Commands**

```bash
# Real-time logs
heroku logs --tail -a YOUR-APP-NAME

# Last 500 lines
heroku logs -n 500 -a YOUR-APP-NAME

# App metrics
heroku metrics -a YOUR-APP-NAME

# Dyno status
heroku ps -a YOUR-APP-NAME

# App info
heroku info -a YOUR-APP-NAME
```

---

## 🎯 **Next Steps After Setup**

1. Test with small dataset (100 records)
2. Monitor performance and logs
3. Increase to 10K records
4. Test error handling
5. Scale to 2M records

---

## 📝 **Important IDs to Save**

Fill these in as you go:

```
Heroku App Name: _______________________________
AppLink Add-on ID: applink-_____________________
Connection ID: conn-____________________________
Salesforce Org: ________________________________
```

---

## ✅ **Success Checklist**

- [ ] AppLink plugin installed
- [ ] Heroku app created
- [ ] AppLink add-on provisioned
- [ ] Dependencies installed
- [ ] App deployed to Heroku
- [ ] Connected to Salesforce org
- [ ] App published to Salesforce
- [ ] Apex invoker deployed
- [ ] Test execution successful
- [ ] Logs showing data processing

---

**Ready to start?** Run these commands in order!

